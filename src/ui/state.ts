import type { BotDifficulty } from '../ai/bot';
import { ALL_CARDS, type CardId } from '../data/cards';
import { getUnlockedCount, type ProgressionState } from '../data/chests';
import { ensureDailyQuests, sanitizeMetaState, type MetaState } from '../data/meta';
import type { LobbySnapshot, MultiplayerSession } from '../net/multiplayer';
import { SoundEngine } from './audio';
import { getCoinSvg } from './cardArt';
import type { ChestOpeningHandle } from './chestOpening';
import { loadPrefs, readMetaStorage, writeMetaStorage } from './storage';

export type Screen = 'title' | 'deck' | 'shop' | 'lobby' | 'tutorial' | 'match';
export type MatchMode = 'bot' | 'mp_host' | 'mp_guest';
export type DeckFilter = 'all' | 'unlocked' | 'locked' | 'troop' | 'building' | 'spell';

const prefs = loadPrefs();
const initialMeta = ensureDailyQuests(sanitizeMetaState(readMetaStorage()));

export const appRoot = document.getElementById('app')!;
export const sound = new SoundEngine();
sound.setEnabled(prefs.soundEnabled);
sound.setMusicEnabled(prefs.musicEnabled);

export const appState = {
  currentScreen: 'title' as Screen,
  activeDeck: [...prefs.deck] as CardId[],
  progression: prefs.progression as ProgressionState,
  meta: initialMeta as MetaState,
  playerName: prefs.playerName,
  botDifficulty: prefs.botDifficulty as BotDifficulty,
  selectedDeckSwapSlot: null as number | null,
  selectedInspectCard: prefs.deck[0] as CardId,
  deckFilter: 'all' as DeckFilter,
  cardDetailOpen: false,
  activeChestOverlay: null as ChestOpeningHandle | null,
  mpSession: null as MultiplayerSession | null,
  lobbySubMode: 'choice' as 'choice' | 'host' | 'join',
  joinCodeDraft: '',
  lastLobbySnapshot: null as LobbySnapshot | null,
  copyFeedback: '',
};

let pendingScreenTransition = false;
let statsModalOpener: (() => void) | null = null;

export function registerStatsModalOpener(fn: () => void): void {
  statsModalOpener = fn;
}

export function saveMeta(): void {
  writeMetaStorage(appState.meta);
}

const screenRenderers: Partial<Record<Screen, () => void>> = {};

export function registerScreenRenderer(screen: Screen, fn: () => void): void {
  screenRenderers[screen] = fn;
}

export function setBodyState(state: 'title' | 'playing' | 'paused' | 'gameover'): void {
  document.body.dataset.state = state;
}

export function renderScreen(): void {
  if (appState.currentScreen !== 'match') {
    setBodyState('title');
  }
  screenRenderers[appState.currentScreen]?.();
  if (pendingScreenTransition) {
    pendingScreenTransition = false;
    const body = appRoot.querySelector('.lobby-body, .match-shell');
    if (body) {
      body.classList.add('screen-enter');
    }
  }
}

export function navigateTo(dest: Screen): void {
  if (dest === appState.currentScreen) return;
  if (appState.currentScreen === 'lobby' && dest !== 'lobby') {
    appState.mpSession?.destroy();
    appState.lastLobbySnapshot = null;
    appState.lobbySubMode = 'choice';
  }
  if (appState.activeChestOverlay) {
    appState.activeChestOverlay.destroy();
    appState.activeChestOverlay = null;
  }
  appState.cardDetailOpen = false;
  appState.currentScreen = dest;
  pendingScreenTransition = true;
  renderScreen();
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderCrownRowHtml(points: number, color: string): string {
  return [0, 1, 2]
    .map((idx) => {
      const lit = idx < points;
      return `
        <svg viewBox="0 0 20 20" class="crown-pip" aria-hidden="true">
          <path d="M2 15 L1 6 L6 10 L10 3 L14 10 L19 6 L18 15 Z"
            fill="${lit ? color : '#2b180a'}"
            stroke="${lit ? '#FFFBEB' : '#7c4e2a'}"
            stroke-width="1.5"
            stroke-linejoin="round" />
        </svg>
      `;
    })
    .join('');
}

export function renderLobbyTopBar(): string {
  const unlocked = getUnlockedCount(appState.progression);
  return `
    <header class="lobby-top-bar">
      <div class="coin-readout mono-num" id="lobby-coins-balance">
        ${getCoinSvg()}
        <span>${appState.progression.coins}</span>
      </div>
      <div style="display:flex;align-items:center;gap:7px;font-size:0.76rem;font-weight:700;color:#f5dfb8;" class="mono-num">
        <span style="color:#fde68a;">🏆${appState.meta.trophies}</span>
        <span aria-hidden="true">·</span>
        <span>${unlocked}/${ALL_CARDS.length}</span>
        <button type="button" id="btn-open-stats" class="top-stats-btn" aria-label="Open stats and match history">Stats</button>
      </div>
    </header>
  `;
}

export function renderLobbyBottomNav(active: 'title' | 'deck' | 'shop' | 'lobby' | 'tutorial'): string {
  return `
    <nav class="lobby-nav" aria-label="Main navigation">
      <button type="button" class="nav-tab-btn ${active === 'title' ? 'active' : ''}" data-nav="title">Battle</button>
      <button type="button" class="nav-tab-btn ${active === 'deck' ? 'active' : ''}" data-nav="deck">Deck</button>
      <button type="button" class="nav-tab-btn ${active === 'shop' ? 'active' : ''}" data-nav="shop">Shop</button>
      <button type="button" class="nav-tab-btn ${active === 'lobby' ? 'active' : ''}" data-nav="lobby">1v1 Online</button>
      <button type="button" class="nav-tab-btn ${active === 'tutorial' ? 'active' : ''}" data-nav="tutorial">Guide</button>
    </nav>
  `;
}

export function bindLobbyNav(): void {
  appRoot.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dest = btn.dataset.nav as Screen;
      if (dest === appState.currentScreen) return;
      sound.playUiClick();
      navigateTo(dest);
    });
  });

  document.getElementById('btn-open-stats')?.addEventListener('click', () => {
    sound.playUiClick();
    statsModalOpener?.();
  });
}
