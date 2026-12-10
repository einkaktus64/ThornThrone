import Peer, { type DataConnection } from 'peerjs';
import type { CardId } from '../data/cards';
import { getIceConfig } from './iceConfig';
import {
  generateRoomCode,
  isValidRoomCode,
  PROTOCOL_VERSION,
  RECONNECT_WINDOW_SECONDS,
  roomCodeToPeerId,
  sanitizePlayerName,
  validateIncomingDeck,
  type GuestSnapshot,
  type NetMessage,
} from './protocol';

export type NetRole = 'host' | 'guest';

export type ConnectionStatus =
  | 'idle'
  | 'creating'
  | 'waiting'
  | 'connecting'
  | 'lobby'
  | 'countdown'
  | 'in_match'
  | 'reconnecting'
  | 'error';

export interface LobbySnapshot {
  role: NetRole;
  roomCode: string;
  status: ConnectionStatus;
  hostName: string;
  guestName: string;
  hostReady: boolean;
  guestReady: boolean;
  countdownSec: number | null;
  pingMs: number | null;
  reconnectRemainingSec: number | null;
  errorMessage: string | null;
  rematchHost: boolean;
  rematchGuest: boolean;
}

export interface MultiplayerCallbacks {
  onLobbyChange: (lobby: LobbySnapshot) => void;
  onMatchStart: (initialGuestSnapshot?: GuestSnapshot) => void;
  onGuestCommand: (cmd: { handIndex: number; x: number; y: number; seq: number }) => void;
  onGuestSnapshot: (snapshot: GuestSnapshot) => void;
  onRematchStart: (initialGuestSnapshot?: GuestSnapshot) => void;
}

const MAX_CODE_RETRIES = 6;

export class MultiplayerSession {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private callbacks: MultiplayerCallbacks;
  private localName = 'Cactus Scout';
  private localDeck: CardId[] = [];
  private readonly sessionToken: string;
  private guestSessionToken: string | null = null;
  private lastGuestSeq = -1;

  private lobby: LobbySnapshot = {
    role: 'host',
    roomCode: '',
    status: 'idle',
    hostName: '',
    guestName: '',
    hostReady: false,
    guestReady: false,
    countdownSec: null,
    pingMs: null,
    reconnectRemainingSec: null,
    errorMessage: null,
    rematchHost: false,
    rematchGuest: false,
  };

  private pingTimer: number | null = null;
  private countdownTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private guestDeck: CardId[] | null = null;
  private inMatch = false;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
    this.sessionToken =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  getLobby(): LobbySnapshot {
    return { ...this.lobby };
  }

  getGuestDeck(): CardId[] | null {
    return this.guestDeck ? [...this.guestDeck] : null;
  }

  getLocalRole(): NetRole {
    return this.lobby.role;
  }

  private emit(): void {
    this.callbacks.onLobbyChange(this.getLobby());
  }

  private fail(message: string): void {
    this.lobby.status = 'error';
    this.lobby.errorMessage = message;
    this.emit();
  }

  createRoom(playerName: string, deck: CardId[]): void {
    this.destroy();
    this.localName = sanitizePlayerName(playerName);
    this.localDeck = [...deck];
    this.lobby = {
      role: 'host',
      roomCode: '',
      status: 'creating',
      hostName: this.localName,
      guestName: '',
      hostReady: false,
      guestReady: false,
      countdownSec: null,
      pingMs: null,
      reconnectRemainingSec: null,
      errorMessage: null,
      rematchHost: false,
      rematchGuest: false,
    };
    this.emit();
    this.attemptCreatePeer(0);
  }

  private attemptCreatePeer(attempt: number): void {
    const code = generateRoomCode();
    const peerId = roomCodeToPeerId(code);
    const peer = new Peer(peerId, { config: getIceConfig() });
    this.peer = peer;

    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.lobby.roomCode = code;
      this.lobby.status = 'waiting';
      this.emit();
    });

    peer.on('connection', (incoming) => {
      this.handleIncomingGuest(incoming);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      if (err.type === 'unavailable-id' && attempt < MAX_CODE_RETRIES) {
        peer.destroy();
        this.attemptCreatePeer(attempt + 1);
        return;
      }
      if (err.type === 'network' || err.type === 'socket-error' || err.type === 'server-error') {
        this.fail('Connection blocked or signaling server unreachable. Check network/firewall.');
        return;
      }
      this.fail(`Peer connection error (${err.type || 'unknown'}).`);
    });
  }

  private handleIncomingGuest(incoming: DataConnection): void {
    incoming.on('open', () => {
      // Wait for 'hello' before accepting
    });

    incoming.on('data', (raw) => {
      const msg = raw as NetMessage;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'hello') {
        if (msg.protocolVersion !== PROTOCOL_VERSION) {
          incoming.send({
            type: 'error',
            code: 'PROTOCOL_MISMATCH',
            message: 'Protocol version mismatch. Please refresh both browsers.',
          } satisfies NetMessage);
          setTimeout(() => incoming.close(), 150);
          return;
        }

        const isReconnect = this.guestSessionToken !== null && msg.sessionToken === this.guestSessionToken;
        if (this.conn && this.conn.open && !isReconnect) {
          incoming.send({
            type: 'error',
            code: 'ROOM_FULL',
            message: 'Room full. Two players are already in this match.',
          } satisfies NetMessage);
          setTimeout(() => incoming.close(), 150);
          return;
        }

        const deck = validateIncomingDeck(msg.deck);
        if (!deck) {
          incoming.send({
            type: 'error',
            code: 'INVALID_DECK',
            message: 'Guest deck is invalid.',
          } satisfies NetMessage);
          setTimeout(() => incoming.close(), 150);
          return;
        }

        this.conn = incoming;
        this.guestSessionToken = msg.sessionToken;
        this.guestDeck = deck;
        this.lobby.guestName = sanitizePlayerName(msg.name);

        if (isReconnect && this.inMatch) {
          this.clearReconnectWindow();
          this.lobby.status = 'in_match';
          this.lobby.reconnectRemainingSec = null;
        } else {
          this.lobby.status = 'lobby';
          this.lobby.guestReady = false;
        }

        this.send({
          type: 'welcome',
          protocolVersion: PROTOCOL_VERSION,
          hostName: this.lobby.hostName,
          guestName: this.lobby.guestName,
          hostReady: this.lobby.hostReady,
          guestReady: this.lobby.guestReady,
          matchActive: this.inMatch,
        });
        this.startPingLoop();
        this.emit();
        return;
      }

      if (incoming !== this.conn) return;
      this.handleMessageFromPeer(msg);
    });

    incoming.on('close', () => {
      if (incoming === this.conn) {
        this.handleDisconnect();
      }
    });

    incoming.on('error', () => {
      if (incoming === this.conn) {
        this.handleDisconnect();
      }
    });
  }

  joinRoom(codeRaw: string, playerName: string, deck: CardId[]): void {
    this.destroy();
    const code = codeRaw.trim().toUpperCase();
    if (!isValidRoomCode(code)) {
      this.lobby = {
        ...this.lobby,
        role: 'guest',
        roomCode: code,
        status: 'error',
        errorMessage: 'Invalid room code. Enter a 5-character code.',
      };
      this.emit();
      return;
    }

    this.localName = sanitizePlayerName(playerName);
    this.localDeck = [...deck];
    this.lobby = {
      role: 'guest',
      roomCode: code,
      status: 'connecting',
      hostName: '',
      guestName: this.localName,
      hostReady: false,
      guestReady: false,
      countdownSec: null,
      pingMs: null,
      reconnectRemainingSec: null,
      errorMessage: null,
      rematchHost: false,
      rematchGuest: false,
    };
    this.emit();

    const peer = new Peer({ config: getIceConfig() });
    this.peer = peer;

    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.connectGuestToHost(code);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      if (err.type === 'peer-unavailable') {
        this.fail('Room not found. Verify the 5-character code and ensure the host is waiting.');
        return;
      }
      if (err.type === 'network' || err.type === 'socket-error' || err.type === 'webrtc') {
        this.fail('Connection blocked or timed out. Strict NAT/firewalls may block P2P WebRTC.');
        return;
      }
      this.fail(`Unable to join room (${err.type || 'connection error'}).`);
    });
  }

  private connectGuestToHost(code: string): void {
    if (!this.peer) return;
    const conn = this.peer.connect(roomCodeToPeerId(code), { reliable: true });
    this.conn = conn;

    conn.on('open', () => {
      this.send({
        type: 'hello',
        protocolVersion: PROTOCOL_VERSION,
        name: this.localName,
        deck: this.localDeck,
        sessionToken: this.sessionToken,
      });
    });

    conn.on('data', (raw) => {
      const msg = raw as NetMessage;
      if (msg && typeof msg === 'object') {
        this.handleMessageFromPeer(msg);
      }
    });

    conn.on('close', () => {
      this.handleDisconnect();
    });

    conn.on('error', () => {
      this.fail('Connection blocked while opening data channel.');
    });
  }

  private handleMessageFromPeer(msg: NetMessage): void {
    switch (msg.type) {
      case 'error': {
        this.fail(msg.message);
        break;
      }
      case 'welcome': {
        if (msg.protocolVersion !== PROTOCOL_VERSION) {
          this.fail('Protocol version mismatch. Please refresh both browsers.');
          return;
        }
        this.lobby.hostName = msg.hostName;
        this.lobby.guestName = msg.guestName;
        this.lobby.hostReady = msg.hostReady;
        this.lobby.guestReady = msg.guestReady;
        this.lobby.status = msg.matchActive ? 'in_match' : 'lobby';
        this.clearReconnectWindow();
        this.startPingLoop();
        this.emit();
        break;
      }
      case 'lobby_state': {
        this.lobby.hostName = msg.hostName;
        this.lobby.guestName = msg.guestName;
        this.lobby.hostReady = msg.hostReady;
        this.lobby.guestReady = msg.guestReady;
        this.emit();
        break;
      }
      case 'ready': {
        if (this.lobby.role === 'host') {
          this.lobby.guestReady = msg.ready;
          this.lobby.guestName = sanitizePlayerName(msg.name);
          const valid = validateIncomingDeck(msg.deck);
          if (valid) this.guestDeck = valid;
          this.broadcastLobbyState();
          this.checkStartCountdown();
        }
        break;
      }
      case 'countdown': {
        this.lobby.status = 'countdown';
        this.lobby.countdownSec = msg.seconds;
        this.emit();
        break;
      }
      case 'match_start': {
        this.inMatch = true;
        this.lobby.status = 'in_match';
        this.lobby.countdownSec = null;
        this.lobby.rematchHost = false;
        this.lobby.rematchGuest = false;
        this.emit();
        this.callbacks.onMatchStart(msg.snapshot);
        break;
      }
      case 'play_card': {
        if (this.lobby.role === 'host' && msg.seq > this.lastGuestSeq) {
          this.lastGuestSeq = msg.seq;
          this.callbacks.onGuestCommand({
            handIndex: msg.handIndex,
            x: msg.x,
            y: msg.y,
            seq: msg.seq,
          });
        }
        break;
      }
      case 'snapshot': {
        if (this.lobby.role === 'guest') {
          this.callbacks.onGuestSnapshot(msg.snapshot);
        }
        break;
      }
      case 'rematch': {
        if (this.lobby.role === 'host') {
          this.lobby.rematchGuest = msg.ready;
          this.emit();
          this.checkRematchStart();
        } else {
          this.lobby.rematchHost = msg.ready;
          this.emit();
        }
        break;
      }
      case 'ping': {
        this.send({ type: 'pong', t: msg.t });
        break;
      }
      case 'pong': {
        const rtt = Math.max(1, Math.round(performance.now() - msg.t));
        this.lobby.pingMs = rtt;
        this.emit();
        break;
      }
    }
  }

  setReady(ready: boolean, name: string, deck: CardId[]): void {
    this.localName = sanitizePlayerName(name);
    this.localDeck = [...deck];
    if (this.lobby.role === 'host') {
      this.lobby.hostName = this.localName;
      this.lobby.hostReady = ready;
      this.broadcastLobbyState();
      this.checkStartCountdown();
    } else {
      this.lobby.guestName = this.localName;
      this.lobby.guestReady = ready;
      this.send({ type: 'ready', ready, name: this.localName, deck: this.localDeck });
      this.emit();
    }
  }

  requestRematch(): void {
    if (this.lobby.role === 'host') {
      this.lobby.rematchHost = true;
      this.send({ type: 'rematch', ready: true });
      this.emit();
      this.checkRematchStart();
    } else {
      this.lobby.rematchGuest = true;
      this.send({ type: 'rematch', ready: true });
      this.emit();
    }
  }

  private checkRematchStart(): void {
    if (this.lobby.role === 'host' && this.lobby.rematchHost && this.lobby.rematchGuest) {
      this.lobby.rematchHost = false;
      this.lobby.rematchGuest = false;
      this.lastGuestSeq = -1;
      this.callbacks.onRematchStart();
    }
  }

  private broadcastLobbyState(): void {
    this.send({
      type: 'lobby_state',
      hostName: this.lobby.hostName,
      guestName: this.lobby.guestName,
      hostReady: this.lobby.hostReady,
      guestReady: this.lobby.guestReady,
    });
    this.emit();
  }

  private checkStartCountdown(): void {
    if (this.lobby.role !== 'host') return;
    if (!(this.lobby.hostReady && this.lobby.guestReady && this.conn?.open)) {
      if (this.countdownTimer !== null) {
        clearInterval(this.countdownTimer);
        this.countdownTimer = null;
        this.lobby.countdownSec = null;
        this.lobby.status = 'lobby';
        this.emit();
      }
      return;
    }

    if (this.countdownTimer !== null) return;
    let remaining = 3;
    this.lobby.status = 'countdown';
    this.lobby.countdownSec = remaining;
    this.send({ type: 'countdown', seconds: remaining });
    this.emit();

    this.countdownTimer = window.setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        this.lobby.countdownSec = remaining;
        this.send({ type: 'countdown', seconds: remaining });
        this.emit();
      } else {
        if (this.countdownTimer !== null) {
          clearInterval(this.countdownTimer);
          this.countdownTimer = null;
        }
        this.inMatch = true;
        this.lobby.status = 'in_match';
        this.lobby.countdownSec = null;
        this.emit();
        this.callbacks.onMatchStart();
      }
    }, 1000);
  }

  sendMatchStartSnapshot(snapshot: GuestSnapshot): void {
    if (this.lobby.role !== 'host') return;
    this.send({ type: 'match_start', snapshot });
  }

  sendSnapshot(snapshot: GuestSnapshot): void {
    if (this.lobby.role !== 'host') return;
    this.send({ type: 'snapshot', snapshot });
  }

  sendGuestPlayCard(handIndex: number, x: number, y: number, seq: number): void {
    if (this.lobby.role !== 'guest') return;
    this.send({ type: 'play_card', handIndex, x, y, seq });
  }

  private handleDisconnect(): void {
    this.stopPingLoop();
    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }

    if (!this.inMatch) {
      if (this.lobby.role === 'host') {
        this.conn = null;
        this.lobby.guestName = '';
        this.lobby.guestReady = false;
        this.lobby.status = 'waiting';
        this.emit();
      } else {
        this.fail('Host disconnected from the lobby.');
      }
      return;
    }

    // 15 s reconnect window mid-match
    if (this.reconnectTimer !== null) return;
    let left = RECONNECT_WINDOW_SECONDS;
    this.lobby.status = 'reconnecting';
    this.lobby.reconnectRemainingSec = left;
    this.emit();

    if (this.lobby.role === 'guest' && this.lobby.roomCode) {
      // Guest periodically tries re-opening connection to host during 15s window
      this.connectGuestToHost(this.lobby.roomCode);
    }

    this.reconnectTimer = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        this.clearReconnectWindow();
        this.inMatch = false;
        this.fail('Opponent disconnected and did not reconnect within 15 seconds.');
        return;
      }
      this.lobby.reconnectRemainingSec = left;
      if (this.lobby.role === 'guest' && (!this.conn || !this.conn.open)) {
        this.connectGuestToHost(this.lobby.roomCode);
      }
      this.emit();
    }, 1000);
  }

  private clearReconnectWindow(): void {
    if (this.reconnectTimer !== null) {
      clearInterval(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.lobby.reconnectRemainingSec = null;
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.send({ type: 'ping', t: performance.now() });
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping', t: performance.now() });
    }, 2000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private send(msg: NetMessage): void {
    if (this.conn && this.conn.open) {
      this.conn.send(msg);
    }
  }

  destroy(): void {
    this.inMatch = false;
    this.lastGuestSeq = -1;
    this.guestSessionToken = null;
    this.stopPingLoop();
    this.clearReconnectWindow();
    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore close errors
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore destroy errors
      }
      this.peer = null;
    }
  }
}
