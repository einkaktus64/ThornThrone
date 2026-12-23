import { MultiplayerSession, type LobbySnapshot } from '../../net/multiplayer';
import { normalizeRoomCode } from '../../net/protocol';
import {
  appRoot,
  appState,
  bindLobbyNav,
  escapeHtml,
  renderLobbyBottomNav,
  renderLobbyTopBar,
  sound,
} from '../state';
import {
  pushGuestSnapshot,
  queueGuestCommand,
  startMpGuestMatch,
  startMpHostMatch,
  updateMatchNetworkOverlay,
} from './matchScreen';

export function ensureMpSession(): MultiplayerSession {
  if (appState.mpSession) return appState.mpSession;
  appState.mpSession = new MultiplayerSession({
    onLobbyChange: (snap) => {
      appState.lastLobbySnapshot = snap;
      if (appState.currentScreen === 'lobby') {
        renderLobbyScreen();
      } else if (appState.currentScreen === 'match') {
        updateMatchNetworkOverlay(snap);
      }
    },
    onMatchStart: (initialGuestSnap) => {
      if (appState.mpSession?.getLocalRole() === 'host') {
        startMpHostMatch();
      } else if (initialGuestSnap) {
        startMpGuestMatch(initialGuestSnap);
      }
    },
    onGuestCommand: (cmd) => {
      queueGuestCommand(cmd);
    },
    onGuestSnapshot: (snap) => {
      pushGuestSnapshot(snap);
    },
    onRematchStart: () => {
      if (appState.mpSession?.getLocalRole() === 'host') {
        startMpHostMatch();
      }
    },
  });
  return appState.mpSession;
}

function describeLobbyStatus(snap: LobbySnapshot): string {
  switch (snap.status) {
    case 'creating':
      return 'Creating room...';
    case 'waiting':
      return 'Waiting for opponent';
    case 'connecting':
      return 'Connecting to host...';
    case 'lobby':
      return 'Both players connected';
    case 'countdown':
      return 'Match starting';
    case 'reconnecting':
      return `Reconnecting (${snap.reconnectRemainingSec ?? 0}s)`;
    case 'error':
      return 'Connection issue';
    default:
      return 'Ready';
  }
}

export function renderLobbyScreen(): void {
  const snap = appState.lastLobbySnapshot;
  const inviteUrl =
    snap && snap.roomCode
      ? `${window.location.origin}${window.location.pathname}?room=${snap.roomCode}`
      : '';

  const showRoomPanel = appState.lobbySubMode !== 'choice' && snap && snap.status !== 'idle';

  appRoot.innerHTML = `
    <main class="shell-frame">
      ${renderLobbyTopBar()}
      <div class="lobby-body">
        <h2 style="margin:0;font-size:1.35rem;">1v1 Online Arena</h2>

        ${
          !showRoomPanel
            ? `
          <section class="panel-card" style="display:flex;flex-direction:column;gap:10px;">
            <h3 style="margin:0;font-size:1.05rem;">Host a Private Duel</h3>
            <p style="margin:0;font-size:0.86rem;color:var(--muted-ink);">
              Create a 5-character room code and share the invite link with your opponent.
            </p>
            <button type="button" id="btn-create-room" class="btn btn-primary">Create Room</button>
          </section>

          <section class="panel-card" style="display:flex;flex-direction:column;gap:10px;">
            <h3 style="margin:0;font-size:1.05rem;">Join with Code</h3>
            <div>
              <label class="field-label" for="room-code-input">5-Character Room Code</label>
              <input id="room-code-input" class="text-input mono-num" type="text" maxlength="5"
                value="${escapeHtml(appState.joinCodeDraft)}" placeholder="e.g. K7M2P" style="text-transform:uppercase;letter-spacing:0.15em;" />
            </div>
            <button type="button" id="btn-join-room" class="btn btn-accent">Join Room</button>
          </section>
        `
            : `
          <section class="panel-card" style="display:flex;flex-direction:column;gap:12px;">
            ${
              snap.roomCode
                ? `
              <div>
                <span class="field-label">Room Code</span>
                <div class="code-display mono-num">${escapeHtml(snap.roomCode)}</div>
              </div>
              <button type="button" id="btn-copy-invite" class="btn btn-secondary btn-sm">
                ${appState.copyFeedback || 'Copy Invite Link'}
              </button>
            `
                : ''
            }

            ${
              snap.errorMessage
                ? `<div class="error-banner" role="alert">${escapeHtml(snap.errorMessage)}</div>`
                : ''
            }

            <div style="display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;background:#f5dfb8;border-radius:10px;">
                <span><strong>Host:</strong> ${escapeHtml(snap.hostName || 'Waiting...')}</span>
                <span style="font-weight:700;color:${snap.hostReady ? '#15803d' : '#9a3412'};">
                  ${snap.hostReady ? 'Ready' : 'Not Ready'}
                </span>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;background:#f5dfb8;border-radius:10px;">
                <span><strong>Guest:</strong> ${escapeHtml(snap.guestName || 'Waiting for opponent...')}</span>
                <span style="font-weight:700;color:${snap.guestReady ? '#15803d' : '#9a3412'};">
                  ${snap.guestName ? (snap.guestReady ? 'Ready' : 'Not Ready') : 'Open'}
                </span>
              </div>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.85rem;font-weight:600;color:var(--muted-ink);">
              <span>Status: ${escapeHtml(describeLobbyStatus(snap))}</span>
              ${snap.pingMs !== null ? `<span class="mono-num">Ping: ${snap.pingMs} ms</span>` : ''}
            </div>

            ${
              snap.status === 'countdown' && snap.countdownSec !== null
                ? `<div class="code-display mono-num" style="background:#dbeafe;border-color:#2563eb;color:#1e3a8a;">Starting in ${snap.countdownSec}...</div>`
                : ''
            }

            ${
              snap.status === 'lobby' || snap.status === 'waiting' || snap.status === 'countdown'
                ? (() => {
                    const myReady = snap.role === 'host' ? snap.hostReady : snap.guestReady;
                    const canReady = snap.status === 'lobby' || snap.status === 'countdown';
                    return `
                      <button type="button" id="btn-toggle-ready" class="btn ${myReady ? 'btn-secondary' : 'btn-primary'}" ${canReady ? '' : 'disabled'}>
                        ${myReady ? 'Cancel Ready' : 'Ready Up'}
                      </button>
                    `;
                  })()
                : ''
            }

            <button type="button" id="btn-lobby-leave-room" class="btn btn-secondary btn-sm">Leave Room</button>
          </section>
        `
        }
      </div>
      ${renderLobbyBottomNav('lobby')}
    </main>
  `;

  bindLobbyNav();

  const createBtn = document.getElementById('btn-create-room');
  if (createBtn) {
    createBtn.addEventListener('click', () => {
      sound.playUiClick();
      appState.lobbySubMode = 'host';
      ensureMpSession().createRoom(appState.playerName, appState.activeDeck);
    });
  }

  const codeInput = document.getElementById('room-code-input') as HTMLInputElement | null;
  if (codeInput) {
    codeInput.addEventListener('input', () => {
      appState.joinCodeDraft = normalizeRoomCode(codeInput.value);
      codeInput.value = appState.joinCodeDraft;
    });
  }

  const joinBtn = document.getElementById('btn-join-room');
  if (joinBtn) {
    joinBtn.addEventListener('click', () => {
      sound.playUiClick();
      appState.lobbySubMode = 'join';
      ensureMpSession().joinRoom(appState.joinCodeDraft, appState.playerName, appState.activeDeck);
    });
  }

  const copyBtn = document.getElementById('btn-copy-invite');
  if (copyBtn && inviteUrl) {
    copyBtn.addEventListener('click', () => {
      sound.playUiClick();
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(inviteUrl).then(() => {
          appState.copyFeedback = 'Copied!';
          renderLobbyScreen();
          setTimeout(() => {
            appState.copyFeedback = '';
            if (appState.currentScreen === 'lobby') renderLobbyScreen();
          }, 1800);
        });
      }
    });
  }

  const readyBtn = document.getElementById('btn-toggle-ready');
  if (readyBtn && snap) {
    readyBtn.addEventListener('click', () => {
      sound.playUiClick();
      const myReady = snap.role === 'host' ? snap.hostReady : snap.guestReady;
      appState.mpSession?.setReady(!myReady, appState.playerName, appState.activeDeck);
    });
  }

  const leaveBtn = document.getElementById('btn-lobby-leave-room');
  if (leaveBtn) {
    leaveBtn.addEventListener('click', () => {
      sound.playUiClick();
      appState.mpSession?.destroy();
      appState.lastLobbySnapshot = null;
      appState.lobbySubMode = 'choice';
      renderLobbyScreen();
    });
  }
}
