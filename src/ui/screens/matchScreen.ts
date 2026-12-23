import { ArenaBot } from '../../ai/bot';
import { ARENA, CARDS, DEFAULT_DECK, MATCH_CONFIG, type CardId } from '../../data/cards';
import { CHESTS, calculateMatchCoinReward, getCardLevelsMap } from '../../data/chests';
import { getActiveArena, getUnlockedArenas, recordMatchInMeta } from '../../data/meta';
import { SnapshotInterpolator } from '../../net/interpolator';
import type { LobbySnapshot } from '../../net/multiplayer';
import {
  SNAPSHOT_INTERVAL_TICKS,
  buildGuestSnapshot,
  guestDisplayCommandToHostSim,
  type GuestSnapshot,
} from '../../net/protocol';
import { SimClock } from '../../net/simClock';
import { renderArena, toWorldY, type ArenaBanner, type DragPreviewState } from '../../render/arenaRenderer';
import { EffectsPool } from '../../render/particles';
import { isPlacementValid } from '../../sim/arena';
import { createInitialState, getRemainingSeconds, isDoubleSap, stepSimulation } from '../../sim/engine';
import type { SimCommand, SimState, TeamId } from '../../sim/types';
import { getCardArtSvg, getCoinSvg, getSapDropSvg } from '../cardArt';
import {
  appRoot,
  appState,
  escapeHtml,
  formatTime,
  renderCrownRowHtml,
  renderScreen,
  saveMeta,
  setBodyState,
  sound,
  type MatchMode,
} from '../state';
import { saveMusicEnabled, saveProgression, saveSoundEnabled } from '../storage';

const BOT_DECK_POOL: readonly CardId[][] = [
  [...DEFAULT_DECK],
  ['shell_snail', 'gale_vulture', 'dash_lizard', 'glow_beetles', 'scorpion_hunter', 'root_nest', 'needle_rain', 'oasis_spring'],
  ['boulder_cactus', 'fire_blossom', 'needle_archers', 'sand_fleas', 'dash_lizard', 'thorn_launcher', 'desert_bolt', 'meteor_cactus'],
  ['cactus_guard', 'dune_slingers', 'pebble_pups', 'camel_lancer', 'sun_totem', 'barrel_roller', 'quicksand_trap', 'vulture_flock'],
  ['pharaoh_saguaro', 'mirage_weaver', 'sandworm', 'sunbeam_prism', 'canyon_cannon', 'dune_slingers', 'sands_of_time', 'pebble_pups'],
  ['thorn_colossus', 'solar_phoenix', 'cactus_guard', 'pebble_pups', 'sunbeam_prism', 'barrel_roller', 'quicksand_trap', 'needle_archers'],
];

// Match state
let matchMode: MatchMode = 'bot';
let viewerTeam: TeamId = 0;
let simState: SimState | null = null;
let guestRenderState: SimState | null = null;
let bot: ArenaBot | null = null;
let simClock: SimClock | null = null;
let rafId: number | null = null;
let paused = false;
let matchEndShown = false;
let matchRewardClaimed = false;
let pendingCommands: SimCommand[] = [];
let guestSeq = 1;
const interpolator = new SnapshotInterpolator();
const effects = new EffectsPool();

let bannerTimer = 0;
let activeBanner: ArenaBanner | null = null;
let doubleSapAnnounced = false;
let overtimeAnnounced = false;

let selectedHandIndex: number | null = null;
let dragState: {
  active: boolean;
  handIndex: number;
  cardId: CardId;
  pointerId: number;
  clientX: number;
  clientY: number;
  moved: boolean;
} | null = null;
let dragPreview: DragPreviewState | null = null;
let pointerWorldHover: { x: number; y: number } | null = null;

let lastRenderedHandKey = '';
let lastPointsKey = '';
let lastSapScale = '';
const lastCdScales = ['', '', '', ''];
let lastSelectedCardIdx = -2;

export function queueGuestCommand(cmd: { handIndex: number; x: number; y: number; seq: number }): void {
  if (matchMode === 'mp_host' && simState) {
    const hostPos = guestDisplayCommandToHostSim(cmd.x, cmd.y);
    pendingCommands.push({
      team: 1,
      handIndex: cmd.handIndex,
      x: hostPos.x,
      y: hostPos.y,
      seq: cmd.seq,
    });
  }
}

export function pushGuestSnapshot(snap: GuestSnapshot): void {
  if (matchMode === 'mp_guest') {
    interpolator.push(snap, performance.now());
  }
}

export function selectMatchCardSlot(idx: number): void {
  selectedHandIndex = selectedHandIndex === idx ? null : idx;
}

function showCenterBanner(text: string, color: string, subtext?: string, duration = 1.6): void {
  activeBanner = { text, subtext, color, alpha: 1 };
  bannerTimer = duration;
}

export function stopMatchLoops(): void {
  sound.stopMusic();
  if (simClock) {
    simClock.stop();
    simClock = null;
  }
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  effects.clear();
  pendingCommands = [];
  selectedHandIndex = null;
  dragState = null;
  dragPreview = null;
  activeBanner = null;
  bannerTimer = 0;
  doubleSapAnnounced = false;
  overtimeAnnounced = false;
  lastRenderedHandKey = '';
  lastPointsKey = '';
  lastSapScale = '';
  lastCdScales.fill('');
  lastSelectedCardIdx = -2;
  removeDragGhost();
}

function buildBotDeckLevels(botDeck: readonly CardId[], playerDeck: readonly CardId[]): Partial<Record<CardId, number>> {
  if (appState.botDifficulty === 'easy') return {};
  const avgLvl =
    playerDeck.reduce((sum, id) => sum + (appState.progression.collection[id]?.level ?? 1), 0) / playerDeck.length;
  const targetLvl =
    appState.botDifficulty === 'medium'
      ? Math.max(1, Math.min(3, Math.round(avgLvl - 0.5)))
      : Math.max(1, Math.min(4, Math.round(avgLvl)));
  if (targetLvl <= 1) return {};
  const out: Partial<Record<CardId, number>> = {};
  for (const id of botDeck) out[id] = targetLvl;
  return out;
}

export function startBotMatch(): void {
  stopMatchLoops();
  matchMode = 'bot';
  viewerTeam = 0;
  paused = false;
  matchEndShown = false;
  matchRewardClaimed = false;
  bot = new ArenaBot(appState.botDifficulty, 1);
  const botDeck = BOT_DECK_POOL[Math.floor(Math.random() * BOT_DECK_POOL.length)];
  const myLevels = getCardLevelsMap(appState.progression);
  const botLevels = buildBotDeckLevels(botDeck, appState.activeDeck);
  simState = createInitialState({
    seed: Math.floor(Math.random() * 0xffffffff),
    decks: [appState.activeDeck, botDeck],
    deckLevels: [myLevels, botLevels],
  });
  appState.currentScreen = 'match';
  setBodyState('playing');
  showCenterBanner('BATTLE!', '#FACC15', 'Claim the Thorn Throne', 1.5);
  renderMatchScreen();
  startMatchClockAndLoop();
}

export function startMpHostMatch(): void {
  stopMatchLoops();
  matchMode = 'mp_host';
  viewerTeam = 0;
  paused = false;
  matchEndShown = false;
  matchRewardClaimed = false;
  bot = null;
  const guestDeck = appState.mpSession?.getGuestDeck() ?? DEFAULT_DECK;
  // Fair Tournament Standard (Level 1) for 1v1 Online rooms
  simState = createInitialState({
    seed: Math.floor(Math.random() * 0xffffffff),
    decks: [appState.activeDeck, guestDeck],
    deckLevels: [{}, {}],
  });
  appState.mpSession?.sendMatchStartSnapshot(buildGuestSnapshot(simState));
  appState.currentScreen = 'match';
  setBodyState('playing');
  showCenterBanner('BATTLE!', '#FACC15', '1v1 Online · Tournament Lv.1', 1.5);
  renderMatchScreen();
  startMatchClockAndLoop();
}

export function startMpGuestMatch(initialSnap: GuestSnapshot): void {
  stopMatchLoops();
  matchMode = 'mp_guest';
  viewerTeam = 1;
  paused = false;
  matchEndShown = false;
  matchRewardClaimed = false;
  bot = null;
  simState = null;
  interpolator.reset();
  interpolator.push(initialSnap, performance.now());
  appState.currentScreen = 'match';
  setBodyState('playing');
  showCenterBanner('BATTLE!', '#FACC15', '1v1 Online · Tournament Lv.1', 1.5);
  renderMatchScreen();
  startMatchClockAndLoop();
}

function startMatchClockAndLoop(): void {
  effects.reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  sound.startMusic(false);

  if (matchMode !== 'mp_guest') {
    simClock = new SimClock(MATCH_CONFIG.dt * 1000, () => {
      if (paused || !simState) return;
      if (appState.lastLobbySnapshot?.status === 'reconnecting') return;

      if (matchMode === 'bot' && bot) {
        const botCmd = bot.decide(simState, MATCH_CONFIG.dt);
        if (botCmd) pendingCommands.push(botCmd);
      }

      const cmds = pendingCommands;
      pendingCommands = [];
      stepSimulation(simState, cmds);
      processSimEvents(simState);

      if (matchMode === 'mp_host' && simState.tick % SNAPSHOT_INTERVAL_TICKS === 0) {
        appState.mpSession?.sendSnapshot(buildGuestSnapshot(simState));
      }
      if (simState.phase === 'finished' && matchMode === 'mp_host') {
        appState.mpSession?.sendSnapshot(buildGuestSnapshot(simState));
      }
    });
    simClock.start();
  }

  let lastFrame = performance.now();
  const loop = (now: number) => {
    const rawDt = (now - lastFrame) / 1000;
    lastFrame = now;
    const dt = Math.min(0.05, Math.max(0, rawDt));

    if (appState.currentScreen !== 'match') return;

    let activeState: SimState | null = null;
    if (matchMode === 'mp_guest') {
      activeState = interpolator.sample(now);
      if (activeState && (!guestRenderState || activeState.tick !== guestRenderState.tick)) {
        processSimEvents(activeState);
      }
      guestRenderState = activeState;
    } else {
      activeState = simState;
    }

    if (activeState) {
      if (!doubleSapAnnounced && isDoubleSap(activeState.elapsed)) {
        doubleSapAnnounced = true;
        showCenterBanner('2× SAP!', '#34D399', 'Final 60 seconds · Double Charge', 1.8);
      }
      if (!overtimeAnnounced && activeState.phase === 'overtime') {
        overtimeAnnounced = true;
        sound.setMusicIntensity(true);
        showCenterBanner('OVERTIME!', '#FB923C', 'Next Tower Wins', 2.0);
      }

      if (bannerTimer > 0 && activeBanner) {
        bannerTimer = Math.max(0, bannerTimer - dt);
        activeBanner.alpha = bannerTimer < 0.35 ? bannerTimer / 0.35 : 1;
        if (bannerTimer <= 0) activeBanner = null;
      }

      effects.update(dt);
      drawMatchCanvas(activeState, now / 1000);
      syncMatchHud(activeState);
      if (activeState.phase === 'finished' && !matchEndShown) {
        matchEndShown = true;
        showResultModal(activeState);
      }
    }

    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
}

function processSimEvents(state: SimState): void {
  for (const ev of state.events) {
    if (ev.type === 'card_deployed') {
      sound.playDeploy();
      effects.spawnRing(ev.x, ev.y, 1.35, ev.team === viewerTeam ? '#60A5FA' : '#FB923C', 0.34, 0.25);
      effects.spawnBurst(ev.x, ev.y, 8, '#FEF3C7', 2.2, 0.13);
    } else if (ev.type === 'spell_cast') {
      sound.playSpell(ev.cardId);
      const isMeteor = ev.cardId === 'meteor_cactus';
      effects.addTrauma(isMeteor ? 0.62 : 0.32);
      effects.spawnRing(ev.x, ev.y, ev.radius, CARDS[ev.cardId].accentColor, 0.48, 0.3);
      effects.spawnBurst(ev.x, ev.y, isMeteor ? 26 : 16, CARDS[ev.cardId].accentColor, isMeteor ? 3.8 : 3.0, 0.17);
      if (isMeteor) {
        effects.spawnDebris(ev.x, ev.y, 14, '#7C2D12', '#F97316', 3.4);
      }
    } else if (ev.type === 'hit') {
      sound.playHit(ev.heavy);
      effects.spawnBurst(ev.x, ev.y, ev.heavy ? 8 : 3, '#FDE047', ev.heavy ? 2.4 : 1.7, 0.11);
      if (ev.heavy) {
        effects.spawnRing(ev.x, ev.y, 0.9, '#FEF08A', 0.22, 0.15);
      }
      if (ev.damage > 0) {
        effects.spawnFloatingText(ev.x, ev.y, `-${ev.damage}`, ev.heavy ? '#FDE047' : '#FFFFFF', ev.heavy ? 1.2 : 0.92);
      }
    } else if (ev.type === 'unit_died') {
      const teamColor = ev.team === viewerTeam ? '#60A5FA' : '#FB923C';
      effects.spawnDeathGhost(ev.x, ev.y, Math.max(0.35, CARDS[ev.cardId].radius), ev.team, ev.cardId, teamColor);
      effects.spawnBurst(ev.x, ev.y, 10, '#D97706', 2.4, 0.14);
    } else if (ev.type === 'tower_destroyed') {
      sound.playTowerDown();
      effects.addTrauma(ev.lane === 'throne' ? 0.95 : 0.78);
      effects.spawnRing(ev.x, ev.y, ev.lane === 'throne' ? 4.4 : 3.4, '#FDE047', 0.62, 0.4);
      effects.spawnDebris(ev.x, ev.y, ev.lane === 'throne' ? 32 : 22, '#B4834D', '#6E4C2B', 4.4);
      effects.spawnBurst(ev.x, ev.y, 26, '#F59E0B', 3.8, 0.22);
      const isAllyPoint = ev.team !== viewerTeam;
      if (ev.lane === 'throne') {
        effects.spawnCrownFly(ev.x - 0.8, ev.y, isAllyPoint);
        effects.spawnCrownFly(ev.x, ev.y - 0.5, isAllyPoint);
        effects.spawnCrownFly(ev.x + 0.8, ev.y, isAllyPoint);
      } else {
        effects.spawnCrownFly(ev.x, ev.y, isAllyPoint);
        showCenterBanner(
          isAllyPoint ? '+1 CROWN!' : 'TOWER LOST!',
          isAllyPoint ? '#60A5FA' : '#FB923C',
          isAllyPoint ? 'Forward drop strip unlocked' : undefined,
          1.4,
        );
      }
    } else if (ev.type === 'overtime_start') {
      sound.playOvertime();
      sound.setMusicIntensity(true);
    } else if (ev.type === 'match_end') {
      sound.stopMusic();
      sound.playMatchEnd(ev.winner === viewerTeam);
    }
  }
}

export function renderMatchScreen(): void {
  const diffShort = appState.botDifficulty === 'easy' ? 'Easy' : appState.botDifficulty === 'medium' ? 'Med' : 'Hard';
  const oppLabel =
    matchMode === 'bot'
      ? `Bot · ${diffShort}`
      : viewerTeam === 0
        ? appState.lastLobbySnapshot?.guestName || 'Opponent'
        : appState.lastLobbySnapshot?.hostName || 'Opponent';

  const myLabel = appState.playerName || 'You';

  appRoot.innerHTML = `
    <main class="shell-frame match-shell">
      <header class="match-topbar">
        <div class="team-hud-side">
          <div class="crowns-row" id="hud-opp-crowns">${renderCrownRowHtml(0, '#FB923C')}</div>
          <span style="font-size:0.8rem;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(oppLabel)}</span>
        </div>

        <div class="timer-box">
          <span class="timer-text mono-num" id="hud-timer">3:00</span>
          <span class="timer-sub" id="hud-phase-badge"></span>
        </div>

        <div class="team-hud-side right">
          <span id="hud-ping" class="mono-num" style="font-size:0.72rem;color:#cbd5e1;"></span>
          <div class="crowns-row" id="hud-my-crowns">${renderCrownRowHtml(0, '#60A5FA')}</div>
          <span style="font-size:0.8rem;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(myLabel)}</span>
          <button type="button" id="btn-match-mute" class="btn btn-secondary btn-sm" style="min-height:30px;padding:3px 6px;font-size:0.7rem;" aria-label="Toggle sound effects">
            ${sound.isEnabled() ? 'SFX' : 'NoSFX'}
          </button>
          <button type="button" id="btn-match-music" class="btn btn-secondary btn-sm" style="min-height:30px;padding:3px 6px;font-size:0.7rem;" aria-label="Toggle background music">
            ${sound.isMusicEnabled() ? 'BGM' : 'NoBGM'}
          </button>
          <button type="button" id="btn-match-pause" class="btn btn-secondary btn-sm" style="min-height:30px;padding:3px 6px;font-size:0.7rem;" aria-label="Menu or Pause">
            Menu
          </button>
        </div>
      </header>

      <div class="arena-stage" id="arena-stage">
        <canvas id="arena-canvas" data-testid="arena-canvas"></canvas>
      </div>

      <section class="hand-dock" aria-label="Card hand and Sap">
        <div class="sap-row">
          <div class="sap-pill-val mono-num">
            ${getSapDropSvg()}
            <span id="hud-sap-val">5</span>
            <span style="font-size:0.72rem;opacity:0.75;">/10</span>
          </div>
          <div class="sap-track">
            <div class="sap-fill" id="hud-sap-fill"></div>
            <div class="sap-ticks">${'<span></span>'.repeat(10)}</div>
          </div>
          <span id="hud-double-sap" class="mono-num" style="font-size:0.78rem;font-weight:700;color:#fbbf24;min-width:24px;text-align:right;"></span>
        </div>

        <div class="cards-row" id="hand-cards-row">
          <div class="next-slot" id="hud-next-slot">
            <span>Next</span>
            <div id="hud-next-art"></div>
          </div>
          ${[0, 1, 2, 3]
            .map(
              (idx) => `
            <button type="button" class="hand-card-btn" data-hand-idx="${idx}" id="hand-card-${idx}">
              <div class="hand-card-cooldown" id="hand-cd-${idx}"></div>
              <span class="deck-cost-badge mono-num" id="hand-cost-${idx}">3</span>
              <div id="hand-art-${idx}"></div>
              <span class="hand-card-name" id="hand-name-${idx}">Card</span>
            </button>
          `,
            )
            .join('')}
        </div>
      </section>

      <div class="modal-backdrop hidden" id="pause-modal">
        <div class="modal-card">
          <h2 style="margin:0;">Match Paused</h2>
          ${
            matchMode === 'bot'
              ? `<button type="button" id="btn-resume-match" class="btn btn-primary">Resume</button>
                 <button type="button" id="btn-restart-bot" class="btn btn-secondary">Restart Match</button>`
              : `<p style="margin:0;font-size:0.88rem;color:var(--muted-ink);">Online matches continue running in real time.</p>
                 <button type="button" id="btn-resume-match" class="btn btn-primary">Close Menu</button>`
          }
          <button type="button" id="btn-quit-match" class="btn btn-accent">Leave Match</button>
        </div>
      </div>

      <div class="modal-backdrop hidden" id="reconnect-modal">
        <div class="modal-card">
          <h2 style="margin:0;">Connection Interrupted</h2>
          <p id="reconnect-msg" style="margin:0;font-size:0.92rem;color:var(--muted-ink);">Waiting for opponent to reconnect...</p>
          <button type="button" id="btn-abort-reconnect" class="btn btn-accent">Leave Room</button>
        </div>
      </div>

      <div class="modal-backdrop hidden" id="result-modal">
        <div class="modal-card" id="result-modal-card"></div>
      </div>
    </main>
  `;

  setupMatchControls();
  resizeArenaCanvas();
}

export function resizeArenaCanvas(): void {
  const stage = document.getElementById('arena-stage');
  const canvas = document.getElementById('arena-canvas') as HTMLCanvasElement | null;
  if (!stage || !canvas) return;

  const rect = stage.getBoundingClientRect();
  const targetRatio = ARENA.width / ARENA.height;
  let cssW = rect.width;
  let cssH = cssW / targetRatio;
  if (cssH > rect.height) {
    cssH = rect.height;
    cssW = cssH * targetRatio;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.style.width = `${Math.floor(cssW)}px`;
  canvas.style.height = `${Math.floor(cssH)}px`;
  canvas.width = Math.max(180, Math.floor(cssW * dpr));
  canvas.height = Math.max(320, Math.floor(cssH * dpr));
}

function clientToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
  const canvas = document.getElementById('arena-canvas') as HTMLCanvasElement | null;
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  const nx = (clientX - rect.left) / rect.width;
  const ny = (clientY - rect.top) / rect.height;
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;

  const wx = nx * ARENA.width;
  const dy = ny * ARENA.height;
  const wy = toWorldY(dy, viewerTeam);
  return { x: wx, y: wy };
}

function submitPlay(handIndex: number, worldX: number, worldY: number): void {
  const current = matchMode === 'mp_guest' ? guestRenderState : simState;
  if (!current) return;
  const me = current.players[viewerTeam];
  const cardId = me.hand[handIndex];
  if (!cardId) return;
  const card = CARDS[cardId];
  if (me.sap < card.cost) return;
  if (!isPlacementValid(current, viewerTeam, cardId, worldX, worldY)) return;

  if (matchMode === 'mp_guest') {
    const dy = viewerTeam === 1 ? ARENA.height - worldY : worldY;
    appState.mpSession?.sendGuestPlayCard(handIndex, worldX, dy, guestSeq++);
  } else {
    pendingCommands.push({
      team: viewerTeam,
      handIndex,
      x: worldX,
      y: worldY,
    });
  }

  selectedHandIndex = null;
  dragPreview = null;
}

function createDragGhost(cardId: CardId, x: number, y: number): void {
  removeDragGhost();
  const ghost = document.createElement('div');
  ghost.id = 'card-drag-ghost';
  ghost.className = 'drag-ghost';
  ghost.style.left = `${x}px`;
  ghost.style.top = `${y}px`;
  ghost.innerHTML = `${getCardArtSvg(cardId)}<span style="font-size:0.65rem;font-weight:700;">${CARDS[cardId].name}</span>`;
  document.body.appendChild(ghost);
}

function updateDragGhost(x: number, y: number): void {
  const ghost = document.getElementById('card-drag-ghost');
  if (ghost) {
    ghost.style.left = `${x}px`;
    ghost.style.top = `${y}px`;
  }
}

function removeDragGhost(): void {
  document.getElementById('card-drag-ghost')?.remove();
}

function setupMatchControls(): void {
  const canvas = document.getElementById('arena-canvas') as HTMLCanvasElement;

  document.getElementById('btn-match-mute')!.addEventListener('click', (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    const next = !sound.isEnabled();
    sound.setEnabled(next);
    saveSoundEnabled(next);
    btn.textContent = next ? 'SFX' : 'NoSFX';
    btn.blur();
  });

  document.getElementById('btn-match-music')!.addEventListener('click', (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    const next = !sound.isMusicEnabled();
    sound.setMusicEnabled(next);
    saveMusicEnabled(next);
    btn.textContent = next ? 'BGM' : 'NoBGM';
    btn.blur();
  });

  document.getElementById('btn-match-pause')!.addEventListener('click', (e) => {
    (e.currentTarget as HTMLButtonElement).blur();
    togglePauseModal(true);
  });

  document.getElementById('btn-resume-match')!.addEventListener('click', () => {
    togglePauseModal(false);
  });

  document.getElementById('btn-restart-bot')?.addEventListener('click', () => {
    startBotMatch();
  });

  document.getElementById('btn-quit-match')!.addEventListener('click', () => {
    leaveMatchToMenu();
  });

  document.getElementById('btn-abort-reconnect')!.addEventListener('click', () => {
    leaveMatchToMenu();
  });

  for (let i = 0; i < 4; i++) {
    const btn = document.getElementById(`hand-card-${i}`)!;
    btn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      const current = matchMode === 'mp_guest' ? guestRenderState : simState;
      if (!current || current.phase === 'finished') return;
      const cardId = current.players[viewerTeam].hand[i];
      if (!cardId) return;

      dragState = {
        active: true,
        handIndex: i,
        cardId,
        pointerId: ev.pointerId,
        clientX: ev.clientX,
        clientY: ev.clientY,
        moved: false,
      };
    });
  }

  window.addEventListener('pointermove', onGlobalPointerMove);
  window.addEventListener('pointerup', onGlobalPointerUp);
  window.addEventListener('pointercancel', onGlobalPointerUp);

  canvas.addEventListener('pointermove', (ev) => {
    const pos = clientToWorld(ev.clientX, ev.clientY);
    pointerWorldHover = pos;
    if (selectedHandIndex !== null && pos) {
      const current = matchMode === 'mp_guest' ? guestRenderState : simState;
      const cardId = current?.players[viewerTeam].hand[selectedHandIndex];
      if (current && cardId) {
        dragPreview = {
          cardId,
          worldX: pos.x,
          worldY: pos.y,
          valid: isPlacementValid(current, viewerTeam, cardId, pos.x, pos.y),
        };
      }
    } else if (!dragState?.moved) {
      dragPreview = null;
    }
  });

  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.button === 2) {
      selectedHandIndex = null;
      dragPreview = null;
      return;
    }
    if (selectedHandIndex === null) return;
    const pos = clientToWorld(ev.clientX, ev.clientY);
    if (pos) {
      submitPlay(selectedHandIndex, pos.x, pos.y);
    }
  });

  canvas.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    selectedHandIndex = null;
    dragPreview = null;
  });
}

function onGlobalPointerMove(ev: PointerEvent): void {
  if (!dragState || ev.pointerId !== dragState.pointerId) return;
  const dist = Math.hypot(ev.clientX - dragState.clientX, ev.clientY - dragState.clientY);
  if (!dragState.moved && dist > 10) {
    dragState.moved = true;
    selectedHandIndex = dragState.handIndex;
    createDragGhost(dragState.cardId, ev.clientX, ev.clientY);
  }
  if (dragState.moved) {
    updateDragGhost(ev.clientX, ev.clientY);
    const pos = clientToWorld(ev.clientX, ev.clientY);
    const current = matchMode === 'mp_guest' ? guestRenderState : simState;
    if (pos && current) {
      dragPreview = {
        cardId: dragState.cardId,
        worldX: pos.x,
        worldY: pos.y,
        valid: isPlacementValid(current, viewerTeam, dragState.cardId, pos.x, pos.y),
      };
    } else {
      dragPreview = null;
    }
  }
}

function onGlobalPointerUp(ev: PointerEvent): void {
  if (!dragState || ev.pointerId !== dragState.pointerId) return;
  const ds = dragState;
  dragState = null;
  removeDragGhost();

  if (ds.moved) {
    const pos = clientToWorld(ev.clientX, ev.clientY);
    if (pos) {
      submitPlay(ds.handIndex, pos.x, pos.y);
    } else {
      dragPreview = null;
    }
    return;
  }

  sound.playUiClick();
  selectedHandIndex = selectedHandIndex === ds.handIndex ? null : ds.handIndex;
  if (selectedHandIndex === null) {
    dragPreview = null;
  } else if (pointerWorldHover) {
    const current = matchMode === 'mp_guest' ? guestRenderState : simState;
    const cardId = current?.players[viewerTeam].hand[selectedHandIndex];
    if (current && cardId) {
      dragPreview = {
        cardId,
        worldX: pointerWorldHover.x,
        worldY: pointerWorldHover.y,
        valid: isPlacementValid(current, viewerTeam, cardId, pointerWorldHover.x, pointerWorldHover.y),
      };
    }
  }
}

export function togglePauseModal(open: boolean): void {
  const modal = document.getElementById('pause-modal');
  if (!modal) return;
  if (matchMode === 'bot') {
    paused = open;
    setBodyState(open ? 'paused' : 'playing');
  }
  modal.classList.toggle('hidden', !open);
}

export function updateMatchNetworkOverlay(snap: LobbySnapshot): void {
  const modal = document.getElementById('reconnect-modal');
  const msg = document.getElementById('reconnect-msg');
  if (!modal || !msg) return;

  if (snap.status === 'reconnecting') {
    modal.classList.remove('hidden');
    msg.textContent = `Opponent disconnected. Holding match for ${snap.reconnectRemainingSec ?? 15}s...`;
  } else if (snap.status === 'error' && snap.errorMessage) {
    modal.classList.remove('hidden');
    msg.textContent = snap.errorMessage;
  } else {
    modal.classList.add('hidden');
  }
}

export function leaveMatchToMenu(): void {
  window.removeEventListener('pointermove', onGlobalPointerMove);
  window.removeEventListener('pointerup', onGlobalPointerUp);
  window.removeEventListener('pointercancel', onGlobalPointerUp);
  stopMatchLoops();
  appState.mpSession?.destroy();
  appState.lastLobbySnapshot = null;
  paused = false;
  appState.currentScreen = 'title';
  renderScreen();
}

function drawMatchCanvas(state: SimState, timeSec: number): void {
  const canvas = document.getElementById('arena-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const activeCardId =
    selectedHandIndex !== null ? state.players[viewerTeam].hand[selectedHandIndex] ?? null : null;

  const activeArena = getActiveArena(appState.progression.wins, appState.meta.selectedArenaId);
  renderArena(ctx, canvas.width, canvas.height, state, {
    viewerTeam,
    timeSec,
    effects,
    dragPreview,
    showPlacementZones: activeCardId,
    banner: activeBanner,
    arenaTheme: activeArena.theme,
  });
}

function syncMatchHud(state: SimState): void {
  const me = state.players[viewerTeam];
  const opp = state.players[viewerTeam === 0 ? 1 : 0];

  const ptsKey = `${me.points}|${opp.points}`;
  if (ptsKey !== lastPointsKey) {
    lastPointsKey = ptsKey;
    const myCrowns = document.getElementById('hud-my-crowns');
    const oppCrowns = document.getElementById('hud-opp-crowns');
    if (myCrowns) myCrowns.innerHTML = renderCrownRowHtml(me.points, '#60A5FA');
    if (oppCrowns) oppCrowns.innerHTML = renderCrownRowHtml(opp.points, '#FB923C');
  }

  const timerEl = document.getElementById('hud-timer');
  const phaseEl = document.getElementById('hud-phase-badge');
  const timeStr = formatTime(getRemainingSeconds(state));
  if (timerEl && timerEl.textContent !== timeStr) timerEl.textContent = timeStr;
  const phaseStr = state.phase === 'overtime' ? 'OVERTIME' : isDoubleSap(state.elapsed) ? '2× SAP' : '';
  if (phaseEl && phaseEl.textContent !== phaseStr) phaseEl.textContent = phaseStr;

  const pingEl = document.getElementById('hud-ping');
  if (pingEl) {
    const pingStr = matchMode !== 'bot' && appState.lastLobbySnapshot?.pingMs != null ? `${appState.lastLobbySnapshot.pingMs}ms` : '';
    if (pingEl.textContent !== pingStr) pingEl.textContent = pingStr;
  }

  const sapValEl = document.getElementById('hud-sap-val');
  const sapFillEl = document.getElementById('hud-sap-fill');
  const doubleSapEl = document.getElementById('hud-double-sap');
  const sapFloor = String(Math.floor(me.sap));
  if (sapValEl && sapValEl.textContent !== sapFloor) sapValEl.textContent = sapFloor;
  const sapScaleStr = Math.min(1, me.sap / MATCH_CONFIG.sapMax).toFixed(3);
  if (sapFillEl && sapScaleStr !== lastSapScale) {
    lastSapScale = sapScaleStr;
    sapFillEl.style.transform = `scaleX(${sapScaleStr})`;
  }
  const dblTxt = isDoubleSap(state.elapsed) ? '2×' : '';
  if (doubleSapEl && doubleSapEl.textContent !== dblTxt) doubleSapEl.textContent = dblTxt;

  const handKey = `${me.hand.join(',')}|${me.nextCard}`;
  if (handKey !== lastRenderedHandKey) {
    lastRenderedHandKey = handKey;
    const nextArt = document.getElementById('hud-next-art');
    if (nextArt) nextArt.innerHTML = getCardArtSvg(me.nextCard);

    for (let i = 0; i < 4; i++) {
      const cardId = me.hand[i];
      if (!cardId) continue;
      const card = CARDS[cardId];
      const costEl = document.getElementById(`hand-cost-${i}`);
      const artEl = document.getElementById(`hand-art-${i}`);
      const nameEl = document.getElementById(`hand-name-${i}`);
      if (costEl) costEl.textContent = String(card.cost);
      if (artEl) artEl.innerHTML = getCardArtSvg(cardId);
      if (nameEl) nameEl.textContent = card.name;
    }
  }

  const selTarget = selectedHandIndex ?? -1;
  const selChanged = lastSelectedCardIdx !== selTarget;
  if (selChanged) lastSelectedCardIdx = selTarget;

  for (let i = 0; i < 4; i++) {
    const btn = document.getElementById(`hand-card-${i}`);
    const cd = document.getElementById(`hand-cd-${i}`);
    const cardId = me.hand[i];
    if (!btn || !cardId) continue;
    const cost = CARDS[cardId].cost;
    const unaffordable = me.sap < cost;
    if (selChanged) {
      btn.classList.toggle('selected', selectedHandIndex === i);
    }
    if (cd) {
      const remainingRatio = unaffordable ? Math.max(0, 1 - me.sap / cost).toFixed(2) : '0';
      if (remainingRatio !== lastCdScales[i]) {
        lastCdScales[i] = remainingRatio;
        cd.style.transform = `scaleY(${remainingRatio})`;
      }
    }
  }
}

function showResultModal(state: SimState): void {
  setBodyState('gameover');
  const modal = document.getElementById('result-modal');
  const card = document.getElementById('result-modal-card');
  if (!modal || !card) return;

  const me = state.players[viewerTeam];
  const opp = state.players[viewerTeam === 0 ? 1 : 0];
  const won = state.winner === viewerTeam;
  const isDraw = state.winner === 'draw';
  const isMp = matchMode !== 'bot';

  const reward = calculateMatchCoinReward({
    mode: isMp ? 'mp' : 'bot',
    difficulty: appState.botDifficulty,
    won,
    draw: isDraw,
    crowns: me.points,
  });

  let newlyUnlockedArenaName: string | null = null;
  let completedQuestCount = 0;

  if (!matchRewardClaimed) {
    matchRewardClaimed = true;
    const prevUnlockedCount = getUnlockedArenas(appState.progression.wins).length;
    appState.progression = {
      ...appState.progression,
      coins: appState.progression.coins + reward.total,
      wins: appState.progression.wins + (won ? 1 : 0),
    };
    saveProgression(appState.progression);

    const nextUnlocked = getUnlockedArenas(appState.progression.wins);
    if (nextUnlocked.length > prevUnlockedCount) {
      newlyUnlockedArenaName = nextUnlocked[nextUnlocked.length - 1].name;
    }

    const activeArena = getActiveArena(appState.progression.wins, appState.meta.selectedArenaId);
    const oppName = isMp
      ? viewerTeam === 0
        ? appState.lastLobbySnapshot?.guestName || 'Opponent'
        : appState.lastLobbySnapshot?.hostName || 'Opponent'
      : `Desert Bot (${appState.botDifficulty})`;

    const rec = recordMatchInMeta(appState.meta, {
      mode: isMp ? 'mp' : 'bot',
      difficulty: isMp ? undefined : appState.botDifficulty,
      opponentName: oppName,
      outcome: isDraw ? 'draw' : won ? 'win' : 'loss',
      crowns: me.points,
      opponentCrowns: opp.points,
      durationSec: state.elapsed,
      coinsEarned: reward.total,
      arenaId: activeArena.id,
    });
    appState.meta = rec.nextMeta;
    completedQuestCount = rec.newlyCompletedQuests.length;
    saveMeta();
  }

  const headline = isDraw ? 'Exact Draw!' : won ? 'Victory!' : 'Defeat';

  const reasonLabel: Record<NonNullable<SimState['endReason']>, string> = {
    throne: 'Thorn Throne Destroyed',
    points: 'Most Crowns Claimed',
    overtime_tower: 'Overtime Sudden Death',
    tiebreak_hp: 'Lowest Tower HP% Tiebreaker',
    draw: 'Equal Tower HP% After Overtime',
  };

  const canBuyWooden = appState.progression.coins >= CHESTS.wooden.coinCost;

  card.innerHTML = `
    <h2 style="margin:0;font-size:1.75rem;color:${won ? '#1d4ed8' : isDraw ? '#b45309' : '#b91c1c'};">${headline}</h2>
    <p style="margin:0;font-size:0.9rem;color:var(--muted-ink);font-weight:600;">
      ${state.endReason ? reasonLabel[state.endReason] : ''}
    </p>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div style="background:#eff6ff;border:2px solid #2563eb;border-radius:12px;padding:10px;">
        <div style="font-size:0.75rem;font-weight:700;color:#1d4ed8;">Your Kingdom</div>
        <div style="display:flex;justify-content:center;gap:4px;margin:6px 0;">${renderCrownRowHtml(me.points, '#F59E0B')}</div>
        <div class="mono-num" style="font-size:1.3rem;font-weight:700;">${me.points} / 3</div>
      </div>
      <div style="background:#fff7ed;border:2px solid #d95d24;border-radius:12px;padding:10px;">
        <div style="font-size:0.75rem;font-weight:700;color:#9a3412;">Opponent</div>
        <div style="display:flex;justify-content:center;gap:4px;margin:6px 0;">${renderCrownRowHtml(opp.points, '#F59E0B')}</div>
        <div class="mono-num" style="font-size:1.3rem;font-weight:700;">${opp.points} / 3</div>
      </div>
    </div>
    <div style="background:#fef3c7;border:2px solid #d97706;border-radius:12px;padding:10px;display:flex;justify-content:space-between;align-items:center;">
      <div style="text-align:left;">
        <div style="font-size:0.78rem;font-weight:700;color:#92400e;">Coins Earned</div>
        <div style="font-size:0.72rem;color:#78350f;" class="mono-num">
          Match +${reward.baseCoins} · Crowns +${reward.crownCoins}
        </div>
      </div>
      <div class="coin-readout mono-num" style="font-size:1.2rem;color:#92400e;">
        ${getCoinSvg()}
        <span>+${reward.total}</span>
      </div>
    </div>
    ${
      newlyUnlockedArenaName
        ? `<div class="unlock-callout">New Arena Unlocked: <strong>${escapeHtml(newlyUnlockedArenaName)}</strong></div>`
        : ''
    }
    ${
      completedQuestCount > 0
        ? `<div class="unlock-callout quest">${completedQuestCount} Daily ${completedQuestCount === 1 ? 'Quest' : 'Quests'} ready to claim on the Battle tab!</div>`
        : ''
    }
    <button type="button" id="btn-result-again" class="btn btn-battle" data-start="true">
      ${isMp ? 'Request Rematch' : 'Play Again'}
    </button>
    ${
      !isMp && canBuyWooden
        ? `<button type="button" id="btn-result-shop" class="btn btn-primary">Open Shop (${appState.progression.coins} Coins)</button>`
        : ''
    }
    <button type="button" id="btn-result-menu" class="btn btn-secondary">Main Menu</button>
  `;

  modal.classList.remove('hidden');

  document.getElementById('btn-result-again')!.addEventListener('click', (e) => {
    sound.playUiClick();
    if (isMp) {
      const btn = e.currentTarget as HTMLButtonElement;
      btn.textContent = 'Waiting for Opponent...';
      btn.disabled = true;
      appState.mpSession?.requestRematch();
    } else {
      startBotMatch();
    }
  });

  document.getElementById('btn-result-shop')?.addEventListener('click', () => {
    sound.playUiClick();
    stopMatchLoops();
    appState.currentScreen = 'shop';
    renderScreen();
  });

  document.getElementById('btn-result-menu')!.addEventListener('click', () => {
    sound.playUiClick();
    leaveMatchToMenu();
  });
}
