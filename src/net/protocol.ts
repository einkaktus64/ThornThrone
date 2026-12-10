import { isValidDeck, type CardId } from '../data/cards';
import { mirrorY } from '../sim/arena';
import type {
  MatchPhase,
  ProjectileState,
  SimEvent,
  SimState,
  SpellZoneState,
  TeamId,
  TowerState,
  UnitState,
} from '../sim/types';

export const PROTOCOL_VERSION = 1;
export const PEER_ID_PREFIX = 'thornthrone-v1-';
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 5;
export const RECONNECT_WINDOW_SECONDS = 15;
export const SNAPSHOT_INTERVAL_TICKS = 2; // 20 ticks/s -> 10 snapshots/s
export const INTERPOLATION_DELAY_MS = 150;

export function generateRoomCode(random: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const idx = Math.floor(random() * ROOM_CODE_ALPHABET.length);
    out += ROOM_CODE_ALPHABET[idx];
  }
  return out;
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^2-9A-HJ-NP-Z]/g, '').slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LENGTH) return false;
  for (const ch of code) {
    if (!ROOM_CODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

export function roomCodeToPeerId(code: string): string {
  return `${PEER_ID_PREFIX}${code}`;
}

export interface GuestSnapshot {
  tick: number;
  elapsed: number;
  phase: MatchPhase;
  winner: TeamId | 'draw' | null;
  endReason: SimState['endReason'];
  guest: {
    sap: number;
    hand: CardId[];
    nextCard: CardId;
    points: number;
  };
  opponentPoints: number;
  towers: TowerState[];
  units: UnitState[];
  projectiles: ProjectileState[];
  spellZones: SpellZoneState[];
  events: SimEvent[];
}

export function buildGuestSnapshot(state: SimState): GuestSnapshot {
  // Strictly exclude host hand, nextCard, queue, and Sap so opponent secrets are never transmitted.
  const guest = state.players[1];
  const host = state.players[0];
  return {
    tick: state.tick,
    elapsed: state.elapsed,
    phase: state.phase,
    winner: state.winner,
    endReason: state.endReason,
    guest: {
      sap: guest.sap,
      hand: [...guest.hand],
      nextCard: guest.nextCard,
      points: guest.points,
    },
    opponentPoints: host.points,
    towers: state.towers.map((t) => ({ ...t })),
    units: state.units.map((u) => ({ ...u })),
    projectiles: state.projectiles.map((p) => ({ ...p })),
    spellZones: state.spellZones.map((z) => ({ ...z })),
    events: state.events.map((e) => ({ ...e })),
  };
}

export function guestDisplayCommandToHostSim(x: number, y: number): { x: number; y: number } {
  return { x, y: mirrorY(y) };
}

export function snapshotToSimStateForGuest(snap: GuestSnapshot): SimState {
  // Build a local renderable SimState for guest without opponent hand/sap info
  return {
    tick: snap.tick,
    elapsed: snap.elapsed,
    phase: snap.phase,
    winner: snap.winner,
    endReason: snap.endReason,
    nextEntityId: 0,
    rngState: 0,
    players: [
      {
        team: 0,
        sap: 0,
        hand: [],
        nextCard: 'thorn_squire',
        queue: [],
        cardLevels: {},
        points: snap.opponentPoints,
        cardsPlayed: 0,
      },
      {
        team: 1,
        sap: snap.guest.sap,
        hand: [...snap.guest.hand],
        nextCard: snap.guest.nextCard,
        queue: [],
        cardLevels: {},
        points: snap.guest.points,
        cardsPlayed: 0,
      },
    ],
    towers: snap.towers,
    units: snap.units,
    projectiles: snap.projectiles,
    spellZones: snap.spellZones,
    events: snap.events,
  };
}

export type NetErrorCode = 'PROTOCOL_MISMATCH' | 'ROOM_FULL' | 'INVALID_DECK';

export type NetMessage =
  | {
      type: 'hello';
      protocolVersion: number;
      name: string;
      deck: CardId[];
      sessionToken: string;
    }
  | {
      type: 'welcome';
      protocolVersion: number;
      hostName: string;
      guestName: string;
      hostReady: boolean;
      guestReady: boolean;
      matchActive: boolean;
    }
  | {
      type: 'lobby_state';
      hostName: string;
      guestName: string;
      hostReady: boolean;
      guestReady: boolean;
    }
  | {
      type: 'ready';
      ready: boolean;
      name: string;
      deck: CardId[];
    }
  | {
      type: 'countdown';
      seconds: number;
    }
  | {
      type: 'match_start';
      snapshot: GuestSnapshot;
    }
  | {
      type: 'play_card';
      handIndex: number;
      x: number;
      y: number;
      seq: number;
    }
  | {
      type: 'snapshot';
      snapshot: GuestSnapshot;
    }
  | {
      type: 'rematch';
      ready: boolean;
    }
  | {
      type: 'ping';
      t: number;
    }
  | {
      type: 'pong';
      t: number;
    }
  | {
      type: 'error';
      code: NetErrorCode;
      message: string;
    };

export function sanitizePlayerName(name: string): string {
  const trimmed = name.trim().slice(0, 18);
  return trimmed.length > 0 ? trimmed : 'Cactus Scout';
}

export function validateIncomingDeck(deck: unknown): CardId[] | null {
  if (!Array.isArray(deck)) return null;
  if (!isValidDeck(deck as CardId[])) return null;
  return [...(deck as CardId[])];
}
