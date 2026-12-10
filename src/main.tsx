import './index.css';
import { ArenaBot, type BotDifficulty } from './ai/bot';
import {
  ALL_CARDS,
  ARENA,
  CARDS,
  DEFAULT_DECK,
  MATCH_CONFIG,
  MAX_CARD_LEVEL,
  RARITY_META,
  RARITY_ORDER,
  getDeckAverageCost,
  getLevelStatMultiplier,
  getUpgradeRequirements,
  type CardId,
  type CardRarity,
} from './data/cards';
import {
  CHEST_LIST,
  MYTHIC_VAULT_PITY_THRESHOLD,
  calculateMatchCoinReward,
  canUpgradeCard,
  getCardLevelsMap,
  getUnlockedCount,
  openChest,
  upgradeCard,
  type ChestTierId,
  type OpenChestResult,
  type ProgressionState,
} from './data/chests';
import { SnapshotInterpolator } from './net/interpolator';
import { MultiplayerSession, type LobbySnapshot } from './net/multiplayer';
import {
  SNAPSHOT_INTERVAL_TICKS,
  buildGuestSnapshot,
  guestDisplayCommandToHostSim,
  normalizeRoomCode,
  type GuestSnapshot,
} from './net/protocol';
import { SimClock } from './net/simClock';
import { renderArena, toWorldY, type ArenaBanner, type DragPreviewState } from './render/arenaRenderer';
import { EffectsPool } from './render/particles';
import { isPlacementValid } from './sim/arena';
import { createInitialState, getRemainingSeconds, isDoubleSap, stepSimulation } from './sim/engine';
import type { SimCommand, SimState, TeamId } from './sim/types';
import { SoundEngine } from './ui/audio';
import { getCardArtSvg, getChestSvg, getCoinSvg, getCrownEmblemSvg, getSapDropSvg } from './ui/cardArt';
import {
  loadPrefs,
  saveBotDifficulty,
  saveDeck,
  savePlayerName,
  saveProgression,
  saveSoundEnabled,
} from './ui/storage';

type Screen = 'title' | 'deck' | 'shop' | 'lobby' | 'tutorial' | 'match';
type MatchMode = 'bot' | 'mp_host' | 'mp_guest';
type DeckFilter = 'all' | 'unlocked' | 'locked' | 'troop' | 'building' | 'spell';

const BOT_DECK_POOL: readonly CardId[][] = [
  [...DEFAULT_DECK],
  ['shell_snail', 'gale_vulture', 'dash_lizard', 'glow_beetles', 'scorpion_hunter', 'root_nest', 'needle_rain', 'oasis_spring'],
  ['boulder_cactus', 'fire_blossom', 'needle_archers', 'sand_fleas', 'dash_lizard', 'thorn_launcher', 'desert_bolt', 'meteor_cactus'],
  ['cactus_guard', 'dune_slingers', 'pebble_pups', 'camel_lancer', 'sun_totem', 'barrel_roller', 'quicksand_trap', 'vulture_flock'],
  ['pharaoh_saguaro', 'mirage_weaver', 'sandworm', 'sunbeam_prism', 'canyon_cannon', 'dune_slingers', 'sands_of_time', 'pebble_pups'],
  ['thorn_colossus', 'solar_phoenix', 'cactus_guard', 'pebble_pups', 'sunbeam_prism', 'barrel_roller', 'quicksand_trap', 'needle_archers'],
];

const appRoot = document.getElementById('app')!;
const sound = new SoundEngine();
const prefs = loadPrefs();
sound.setEnabled(prefs.soundEnabled);

let currentScreen: Screen = 'title';
let activeDeck: CardId[] = [...prefs.deck];
let progression: ProgressionState = prefs.progression;
let playerName = prefs.playerName;
let botDifficulty: BotDifficulty = prefs.botDifficulty;
let selectedDeckSwapSlot: number | null = null;
let selectedInspectCard: CardId = activeDeck[0];
let deckFilter: DeckFilter = 'all';
let activeChestReveal: { result: OpenChestResult; step: number } | null = null;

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
let pendingCommands: SimCommand[] = [];
let guestSeq = 1;
const interpolator = new SnapshotInterpolator();
const effects = new EffectsPool();

let bannerTimer = 0;
let activeBanner: ArenaBanner | null = null;
let doubleSapAnnounced = false;
let overtimeAnnounced = false;

// Card selection / drag state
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

// Multiplayer session
let mpSession: MultiplayerSession | null = null;
let lobbySubMode: 'choice' | 'host' | 'join' = 'choice';
let joinCodeDraft = '';
let lastLobbySnapshot: LobbySnapshot | null = null;
let copyFeedback = '';
let lastRenderedHandKey = '';

function setBodyState(state: 'title' | 'playing' | 'paused' | 'gameover'): void {
  document.body.dataset.state = state;
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderCrownRowHtml(points: number, color: string): string {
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

function showCenterBanner(text: string, color: string, subtext?: string, duration = 1.6): void {
  activeBanner = { text, subtext, color, alpha: 1 };
  bannerTimer = duration;
}

function renderScreen(): void {
  if (currentScreen === 'match') {
    renderMatchScreen();
    return;
  }
  setBodyState('title');
  if (currentScreen === 'title') renderTitleScreen();
  else if (currentScreen === 'deck') renderDeckScreen();
  else if (currentScreen === 'shop') renderShopScreen();
  else if (currentScreen === 'lobby') renderLobbyScreen();
  else renderTutorialScreen();
}

function renderLobbyTopBar(): string {
  const unlocked = getUnlockedCount(progression);
  return `
    <header class="lobby-top-bar">
      <div class="coin-readout mono-num" id="lobby-coins-balance">
        ${getCoinSvg()}
        <span>${progression.coins}</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;font-size:0.78rem;font-weight:700;color:#f5dfb8;" class="mono-num">
        <span>Cards ${unlocked}/${ALL_CARDS.length}</span>
        <span aria-hidden="true">·</span>
        <span>${progression.wins} Wins</span>
      </div>
    </header>
  `;
}

function renderLobbyBottomNav(active: 'title' | 'deck' | 'shop' | 'lobby' | 'tutorial'): string {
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

function bindLobbyNav(): void {
  appRoot.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dest = btn.dataset.nav as Screen;
      if (dest === currentScreen) return;
      sound.playUiClick();
      if (currentScreen === 'lobby' && dest !== 'lobby') {
        mpSession?.destroy();
        lastLobbySnapshot = null;
        lobbySubMode = 'choice';
      }
      currentScreen = dest;
      renderScreen();
    });
  });
}

function renderTitleScreen(): void {
  appRoot.innerHTML = `
    <main class="shell-frame">
      ${renderLobbyTopBar()}
      <div class="lobby-body">
        <section class="arena-banner-card">
          ${getCrownEmblemSvg()}
          <h1 class="hero-title">Thornthrone</h1>
          <p class="hero-subtitle">Arena 1 · Sunbaked Oasis</p>
        </section>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end;">
            <div>
              <label class="field-label" for="player-name-input">Commander Name</label>
              <input id="player-name-input" class="text-input" type="text" maxlength="18" value="${escapeHtml(playerName)}" placeholder="Enter your name" />
            </div>
            <button type="button" id="btn-sound-toggle" class="btn btn-secondary" aria-label="Toggle sound">
              SFX: ${sound.isEnabled() ? 'On' : 'Off'}
            </button>
          </div>

          <div>
            <span class="field-label">Bot Difficulty</span>
            <div class="seg-group" role="group" aria-label="Bot difficulty">
              <button type="button" class="seg-btn ${botDifficulty === 'easy' ? 'active' : ''}" data-diff="easy">Easy</button>
              <button type="button" class="seg-btn ${botDifficulty === 'medium' ? 'active' : ''}" data-diff="medium">Medium</button>
              <button type="button" class="seg-btn ${botDifficulty === 'hard' ? 'active' : ''}" data-diff="hard">Hard</button>
            </div>
          </div>

          <button type="button" id="btn-play-bot" class="btn btn-battle" data-start="true">
            Battle vs Bot
          </button>

          <button type="button" id="btn-multiplayer" class="btn btn-accent">
            1v1 Online Duel
          </button>
        </section>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:0.86rem;font-weight:700;">Battle Deck</span>
            <span class="mono-num" style="font-size:0.82rem;font-weight:700;color:#065f46;">Avg ${getDeckAverageCost(activeDeck).toFixed(1)} Sap</span>
          </div>
          <div class="deck-mini-strip">
            ${activeDeck
              .map(
                (id) => `
              <div class="deck-mini-item" title="${CARDS[id].name}">
                ${getCardArtSvg(id)}
              </div>
            `,
              )
              .join('')}
          </div>
        </section>
      </div>
      ${renderLobbyBottomNav('title')}
    </main>
  `;

  bindLobbyNav();

  const nameInput = document.getElementById('player-name-input') as HTMLInputElement;
  nameInput.addEventListener('input', () => {
    playerName = nameInput.value.slice(0, 18);
    savePlayerName(playerName);
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick();
      botDifficulty = btn.dataset.diff as BotDifficulty;
      saveBotDifficulty(botDifficulty);
      renderTitleScreen();
    });
  });

  document.getElementById('btn-play-bot')!.addEventListener('click', () => {
    sound.playUiClick();
    startBotMatch();
  });

  document.getElementById('btn-multiplayer')!.addEventListener('click', () => {
    sound.playUiClick();
    lobbySubMode = 'choice';
    currentScreen = 'lobby';
    renderScreen();
  });

  document.getElementById('btn-sound-toggle')!.addEventListener('click', () => {
    const next = !sound.isEnabled();
    sound.setEnabled(next);
    saveSoundEnabled(next);
    if (next) sound.playUiClick();
    renderTitleScreen();
  });
}

function renderDeckScreen(): void {
  const avg = getDeckAverageCost(activeDeck);
  const deckSet = new Set(activeDeck);
  const rarityIdx = (r: CardRarity) => RARITY_ORDER.indexOf(r);

  const reserveCards = ALL_CARDS.filter((c) => {
    if (deckSet.has(c.id)) return false;
    const owned = progression.collection[c.id]?.unlocked;
    if (deckFilter === 'unlocked') return owned;
    if (deckFilter === 'locked') return !owned;
    if (deckFilter === 'troop' || deckFilter === 'building' || deckFilter === 'spell') {
      return c.kind === deckFilter;
    }
    return true;
  }).sort((a, b) => {
    const aOwned = progression.collection[a.id]?.unlocked ? 0 : 1;
    const bOwned = progression.collection[b.id]?.unlocked ? 0 : 1;
    if (aOwned !== bOwned) return aOwned - bOwned;
    const rDiff = rarityIdx(b.rarity) - rarityIdx(a.rarity);
    if (rDiff !== 0) return rDiff;
    return a.cost - b.cost;
  });

  const inspected = CARDS[selectedInspectCard];
  const inspectedEntry = progression.collection[selectedInspectCard];
  const inspectedMult = getLevelStatMultiplier(inspectedEntry.level);
  const upgradeReq = getUpgradeRequirements(inspected.rarity, inspectedEntry.level);
  const canUp = canUpgradeCard(progression, selectedInspectCard);

  const renderCardTile = (id: CardId, opts: { slotIdx?: number; inDeck?: boolean }) => {
    const card = CARDS[id];
    const entry = progression.collection[id];
    const req = getUpgradeRequirements(card.rarity, entry.level);
    const isSel =
      opts.slotIdx !== undefined ? selectedDeckSwapSlot === opts.slotIdx : selectedInspectCard === id && selectedDeckSwapSlot === null;
    const copyPct = req ? Math.min(1, entry.copies / req.copiesNeeded) : 1;
    const classes = [
      'deck-card-btn',
      `rarity-${card.rarity}`,
      !entry.unlocked ? 'locked' : '',
      isSel ? 'selected' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `
      <button type="button" class="${classes}"
        ${opts.slotIdx !== undefined ? `data-deck-slot="${opts.slotIdx}"` : `data-reserve-id="${id}"`}>
        <span class="deck-cost-badge mono-num">${card.cost}</span>
        ${getCardArtSvg(id)}
        <span class="deck-card-name">${card.name}</span>
        ${
          entry.unlocked
            ? `<span class="deck-lvl-tag mono-num">Lv.${entry.level}${req ? ` · ${entry.copies}/${req.copiesNeeded}` : ' · MAX'}</span>
               <span class="copy-bar-track"><span class="copy-bar-fill" style="display:block;transform:scaleX(${copyPct.toFixed(2)});background:${canUpgradeCard(progression, id) ? '#2563EB' : '#16A34A'};"></span></span>`
            : `<span class="deck-lvl-tag" style="color:${RARITY_META[card.rarity].color};">Locked · ${RARITY_META[card.rarity].label}</span>`
        }
      </button>
    `;
  };

  appRoot.innerHTML = `
    <main class="shell-frame">
      ${renderLobbyTopBar()}
      <div class="lobby-body">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <h2 style="margin:0;font-size:1.35rem;">Battle Deck & Cards</h2>
          <button type="button" id="btn-deck-reset" class="btn btn-secondary btn-sm">Reset Default</button>
        </div>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-weight:700;font-size:0.95rem;">Active Deck (8 Cards)</span>
            <span class="mono-num" style="font-weight:700;color:#065f46;">Avg Cost: ${avg.toFixed(1)} Sap</span>
          </div>
          <div class="deck-grid">
            ${activeDeck.map((id, idx) => renderCardTile(id, { slotIdx: idx, inDeck: true })).join('')}
          </div>
          <p style="margin:0;font-size:0.8rem;color:var(--muted-ink);">
            ${
              selectedDeckSwapSlot !== null
                ? `Tap an unlocked reserve card below to swap in for ${CARDS[activeDeck[selectedDeckSwapSlot]].name}.`
                : 'Tap any card to inspect or upgrade; tap a deck card then an unlocked reserve card to swap.'
            }
          </p>
        </section>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:8px;border-color:${RARITY_META[inspected.rarity].color};">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
            <strong style="font-size:1.02rem;">${inspected.name}</strong>
            <span style="font-size:0.8rem;font-weight:700;color:${RARITY_META[inspected.rarity].color};">
              ${RARITY_META[inspected.rarity].label} · ${inspected.kind.toUpperCase()} · ${inspected.cost} Sap
            </span>
          </div>
          <p style="margin:0;font-size:0.84rem;color:var(--muted-ink);">${inspected.description}</p>
          <div style="display:flex;flex-wrap:wrap;gap:10px;font-size:0.78rem;font-weight:700;" class="mono-num">
            ${inspectedEntry.unlocked ? `<span>Lv.${inspectedEntry.level}/${MAX_CARD_LEVEL}</span>` : `<span>Locked (Open Chests)</span>`}
            ${inspected.hp > 0 ? `<span>HP ${Math.round(inspected.hp * inspectedMult)}${inspected.count > 1 ? ` ×${inspected.count}` : ''}</span>` : ''}
            ${inspected.damage > 0 ? `<span>DMG ${Math.round(inspected.damage * inspectedMult)}</span>` : ''}
            ${inspected.range > 0 ? `<span>RNG ${inspected.range}</span>` : ''}
            ${inspected.speed > 0 ? `<span>SPD ${inspected.speed}</span>` : ''}
            ${inspected.healAmount ? `<span>HEAL ${Math.round(inspected.healAmount * inspectedMult)}</span>` : ''}
          </div>
          ${
            inspectedEntry.unlocked && upgradeReq
              ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:4px;border-top:1px solid #eadbc3;">
                  <span class="mono-num" style="font-size:0.8rem;font-weight:700;color:var(--muted-ink);">
                    Copies: ${inspectedEntry.copies} / ${upgradeReq.copiesNeeded}
                  </span>
                  <button type="button" id="btn-upgrade-card" class="btn btn-primary btn-sm" ${canUp ? '' : 'disabled'}>
                    Upgrade (+10%) · ${upgradeReq.coinsNeeded} Coins
                  </button>
                </div>`
              : ''
          }
        </section>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
            <span style="font-weight:700;font-size:0.95rem;">Card Collection (${ALL_CARDS.length} Total)</span>
            <div class="filter-tabs" role="tablist" aria-label="Filter cards">
              ${(
                [
                  ['all', 'All'],
                  ['unlocked', 'Owned'],
                  ['locked', 'Locked'],
                  ['troop', 'Troops'],
                  ['building', 'Buildings'],
                  ['spell', 'Spells'],
                ] as const
              )
                .map(
                  ([key, label]) =>
                    `<button type="button" class="filter-tab-btn ${deckFilter === key ? 'active' : ''}" data-filter="${key}">${label}</button>`,
                )
                .join('')}
            </div>
          </div>
          <div class="deck-grid">
            ${reserveCards.map((c) => renderCardTile(c.id, {})).join('')}
          </div>
        </section>
      </div>
      ${renderLobbyBottomNav('deck')}
    </main>
  `;

  bindLobbyNav();

  document.getElementById('btn-deck-reset')!.addEventListener('click', () => {
    sound.playUiClick();
    activeDeck = [...DEFAULT_DECK];
    saveDeck(activeDeck);
    selectedDeckSwapSlot = null;
    renderDeckScreen();
  });

  document.getElementById('btn-upgrade-card')?.addEventListener('click', () => {
    const next = upgradeCard(progression, selectedInspectCard);
    if (next) {
      progression = next;
      saveProgression(progression);
      sound.playUpgrade();
      renderDeckScreen();
    }
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick();
      deckFilter = btn.dataset.filter as DeckFilter;
      renderDeckScreen();
    });
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-deck-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick();
      const idx = Number(btn.dataset.deckSlot);
      selectedInspectCard = activeDeck[idx];
      selectedDeckSwapSlot = selectedDeckSwapSlot === idx ? null : idx;
      renderDeckScreen();
    });
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-reserve-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick();
      const reserveId = btn.dataset.reserveId as CardId;
      selectedInspectCard = reserveId;
      if (selectedDeckSwapSlot !== null && progression.collection[reserveId]?.unlocked) {
        activeDeck[selectedDeckSwapSlot] = reserveId;
        saveDeck(activeDeck);
        selectedDeckSwapSlot = null;
      }
      renderDeckScreen();
    });
  });
}

function renderShopScreen(): void {
  const pityRemaining = Math.max(1, MYTHIC_VAULT_PITY_THRESHOLD - progression.vaultOpensWithoutMythic);
  const unlockedTotal = getUnlockedCount(progression);

  const renderRevealModal = () => {
    if (!activeChestReveal) return '';
    const { result, step } = activeChestReveal;
    const finished = step >= result.pulls.length;

    if (!finished) {
      const pull = result.pulls[step];
      const card = CARDS[pull.cardId];
      const rMeta = RARITY_META[pull.rarity];
      return `
        <div class="modal-backdrop" id="chest-reveal-modal">
          <div class="modal-card">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;font-weight:700;color:var(--muted-ink);">
              <span>${result.chest.name}</span>
              <span class="mono-num">Card ${step + 1} / ${result.pulls.length}</span>
            </div>
            <div class="reveal-card-stage" style="border-color:${rMeta.color};background:${rMeta.bgTint};">
              <span style="font-size:0.78rem;font-weight:800;color:${rMeta.color};letter-spacing:0.06em;">
                ${rMeta.label.toUpperCase()}
              </span>
              ${getCardArtSvg(pull.cardId)}
              <strong style="font-size:1.25rem;">${card.name}</strong>
              <span style="font-size:0.82rem;font-weight:700;color:${pull.isNewUnlock ? '#15803d' : '#1d4ed8'};">
                ${
                  pull.isNewUnlock
                    ? 'NEW CARD UNLOCKED!'
                    : `+1 Copy (Total: ${pull.copiesAfter} · Lv.${pull.levelAfter})`
                }
              </span>
              <p style="margin:0;font-size:0.8rem;color:var(--muted-ink);">${card.description}</p>
            </div>
            <button type="button" id="btn-reveal-next" class="btn btn-battle">
              ${step + 1 < result.pulls.length ? 'Next Card' : 'View Summary'}
            </button>
            ${
              step + 1 < result.pulls.length
                ? `<button type="button" id="btn-reveal-all" class="btn btn-secondary btn-sm">Reveal All</button>`
                : ''
            }
          </div>
        </div>
      `;
    }

    return `
      <div class="modal-backdrop" id="chest-reveal-modal">
        <div class="modal-card" style="max-width:410px;">
          ${getChestSvg(result.chest.id, true)}
          <h2 style="margin:0;font-size:1.4rem;">${result.chest.name} Opened!</h2>
          <div class="reveal-summary-grid">
            ${result.pulls
              .map(
                (p) => `
              <div class="reveal-mini-card" style="border-color:${RARITY_META[p.rarity].color};">
                ${getCardArtSvg(p.cardId)}
                <span style="font-size:0.65rem;font-weight:700;line-height:1.1;">${CARDS[p.cardId].name}</span>
                <span style="font-size:0.62rem;font-weight:700;color:${p.isNewUnlock ? '#15803d' : RARITY_META[p.rarity].color};">
                  ${p.isNewUnlock ? 'NEW!' : '+1'}
                </span>
              </div>
            `,
              )
              .join('')}
          </div>
          <button type="button" id="btn-reveal-done" class="btn btn-primary">Collect & Continue</button>
        </div>
      </div>
    `;
  };

  appRoot.innerHTML = `
    <main class="shell-frame">
      ${renderLobbyTopBar()}
      <div class="lobby-body">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <h2 style="margin:0;font-size:1.35rem;">Desert Chest Shop</h2>
          <span style="font-size:0.8rem;font-weight:700;color:var(--muted-ink);" class="mono-num">
            ${unlockedTotal}/${ALL_CARDS.length} Cards
          </span>
        </div>

        <section class="panel-card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;background:#fef3c7;">
          <div style="font-size:0.84rem;">
            <strong>Earn Coins from Battles</strong>
            <div style="color:var(--muted-ink);font-size:0.78rem;">
              Win matches (+40 to +90 Coins) and claim Crowns (+10 each) to unlock rare Mythic cards.
            </div>
          </div>
          <div class="coin-readout mono-num" style="font-size:1.15rem;color:#92400e;">
            ${getCoinSvg()}
            <span>${progression.coins}</span>
          </div>
        </section>

        ${CHEST_LIST.map((chest) => {
          const canAfford = progression.coins >= chest.coinCost;
          const missing = Math.max(0, chest.coinCost - progression.coins);
          return `
            <article class="chest-card" style="border-color:${chest.borderColor};">
              <div>${getChestSvg(chest.id, false)}</div>
              <div style="display:flex;flex-direction:column;gap:6px;">
                <div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px;">
                  <strong style="font-size:1.05rem;color:${chest.borderColor};">${chest.name}</strong>
                  <span class="mono-num" style="font-size:0.82rem;font-weight:700;">${chest.cardDrops} Cards</span>
                </div>
                <p style="margin:0;font-size:0.8rem;color:var(--muted-ink);">${chest.subtitle}</p>
                <div style="font-size:0.72rem;font-weight:700;color:var(--muted-ink);" class="mono-num">
                  Odds: ${chest.weights.common}% Common · ${chest.weights.rare}% Rare · ${chest.weights.epic}% Epic · ${chest.weights.mythic}% Mythic
                </div>
                ${
                  chest.id === 'mythic'
                    ? `<div style="font-size:0.74rem;font-weight:700;color:#be123c;">Guaranteed Mythic in ${pityRemaining} Vault${pityRemaining === 1 ? '' : 's'}</div>`
                    : ''
                }
                <button type="button" class="btn ${canAfford ? 'btn-battle' : 'btn-secondary'} btn-sm"
                  data-buy-chest="${chest.id}" ${canAfford ? '' : 'disabled'} style="min-height:40px;font-size:0.9rem;">
                  ${canAfford ? `Buy Chest · ${chest.coinCost} Coins` : `Need ${missing} more Coins (${chest.coinCost})`}
                </button>
              </div>
            </article>
          `;
        }).join('')}
      </div>
      ${renderLobbyBottomNav('shop')}
      ${renderRevealModal()}
    </main>
  `;

  bindLobbyNav();

  appRoot.querySelectorAll<HTMLButtonElement>('[data-buy-chest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tier = btn.dataset.buyChest as ChestTierId;
      const res = openChest(progression, tier);
      if (!res) return;
      progression = res.nextState;
      saveProgression(progression);
      activeChestReveal = { result: res, step: 0 };
      sound.playChestOpen();
      sound.playCardReveal(res.pulls[0].rarity);
      renderShopScreen();
    });
  });

  document.getElementById('btn-reveal-next')?.addEventListener('click', () => {
    if (!activeChestReveal) return;
    activeChestReveal.step += 1;
    if (activeChestReveal.step < activeChestReveal.result.pulls.length) {
      sound.playCardReveal(activeChestReveal.result.pulls[activeChestReveal.step].rarity);
    } else {
      sound.playUiClick();
    }
    renderShopScreen();
  });

  document.getElementById('btn-reveal-all')?.addEventListener('click', () => {
    if (!activeChestReveal) return;
    sound.playUiClick();
    activeChestReveal.step = activeChestReveal.result.pulls.length;
    renderShopScreen();
  });

  document.getElementById('btn-reveal-done')?.addEventListener('click', () => {
    sound.playUiClick();
    activeChestReveal = null;
    renderShopScreen();
  });
}

function renderTutorialScreen(): void {
  appRoot.innerHTML = `
    <main class="shell-frame">
      ${renderLobbyTopBar()}
      <div class="lobby-body">
        <h2 style="margin:0;font-size:1.35rem;">Arena Guide</h2>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:6px;">
          <h3 style="margin:0;font-size:1rem;">1. Destroy Towers for Crowns</h3>
          <p style="margin:0;font-size:0.88rem;color:var(--muted-ink);">
            Each Guard Tower awards 1 Crown. Toppling the Throne Tower awards all 3 Crowns and wins immediately. Ties at 3:00 enter a 2:00 sudden-death Overtime.
          </p>
        </section>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:6px;">
          <h3 style="margin:0;font-size:1rem;">2. Manage Your Sap</h3>
          <p style="margin:0;font-size:0.88rem;color:var(--muted-ink);">
            Start at 5 Sap (max 10). Sap charges +1 every 2.8 s, then switches to 2× speed in the final 60 s and Overtime.
          </p>
        </section>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:6px;">
          <h3 style="margin:0;font-size:1rem;">3. Win Coins & Unlock 32 Cards</h3>
          <p style="margin:0;font-size:0.88rem;color:var(--muted-ink);">
            Earn Coins from victories and Crowns, then buy Wooden, Oasis Gold, or Mythic Vault chests in the Shop. Duplicate pulls level up your cards (+10% stats per level).
          </p>
        </section>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:6px;">
          <h3 style="margin:0;font-size:1rem;">4. Spells, Flyers & Mythic Powers</h3>
          <p style="margin:0;font-size:0.88rem;color:var(--muted-ink);">
            Spells cast anywhere (35% tower damage). Sandworms tunnel anywhere underground, Solar Phoenix revives from an egg, and Camel Lancer charges for 2× lance hits.
          </p>
        </section>

        <button type="button" id="btn-tut-play" class="btn btn-battle">Play Practice Battle</button>
      </div>
      ${renderLobbyBottomNav('tutorial')}
    </main>
  `;

  bindLobbyNav();

  document.getElementById('btn-tut-play')!.addEventListener('click', () => {
    sound.playUiClick();
    startBotMatch();
  });
}

function ensureMpSession(): MultiplayerSession {
  if (mpSession) return mpSession;
  mpSession = new MultiplayerSession({
    onLobbyChange: (snap) => {
      lastLobbySnapshot = snap;
      if (currentScreen === 'lobby') {
        renderLobbyScreen();
      } else if (currentScreen === 'match') {
        updateMatchNetworkOverlay(snap);
      }
    },
    onMatchStart: (initialGuestSnap) => {
      if (mpSession?.getLocalRole() === 'host') {
        startMpHostMatch();
      } else if (initialGuestSnap) {
        startMpGuestMatch(initialGuestSnap);
      }
    },
    onGuestCommand: (cmd) => {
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
    },
    onGuestSnapshot: (snap) => {
      if (matchMode === 'mp_guest') {
        interpolator.push(snap, performance.now());
      }
    },
    onRematchStart: () => {
      if (mpSession?.getLocalRole() === 'host') {
        startMpHostMatch();
      }
    },
  });
  return mpSession;
}

function renderLobbyScreen(): void {
  const snap = lastLobbySnapshot;
  const inviteUrl =
    snap && snap.roomCode
      ? `${window.location.origin}${window.location.pathname}?room=${snap.roomCode}`
      : '';

  const showRoomPanel = lobbySubMode !== 'choice' && snap && snap.status !== 'idle';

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
                value="${escapeHtml(joinCodeDraft)}" placeholder="e.g. K7M2P" style="text-transform:uppercase;letter-spacing:0.15em;" />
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
                ${copyFeedback || 'Copy Invite Link'}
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
      lobbySubMode = 'host';
      ensureMpSession().createRoom(playerName, activeDeck);
    });
  }

  const codeInput = document.getElementById('room-code-input') as HTMLInputElement | null;
  if (codeInput) {
    codeInput.addEventListener('input', () => {
      joinCodeDraft = normalizeRoomCode(codeInput.value);
      codeInput.value = joinCodeDraft;
    });
  }

  const joinBtn = document.getElementById('btn-join-room');
  if (joinBtn) {
    joinBtn.addEventListener('click', () => {
      sound.playUiClick();
      lobbySubMode = 'join';
      ensureMpSession().joinRoom(joinCodeDraft, playerName, activeDeck);
    });
  }

  const copyBtn = document.getElementById('btn-copy-invite');
  if (copyBtn && inviteUrl) {
    copyBtn.addEventListener('click', () => {
      sound.playUiClick();
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(inviteUrl).then(() => {
          copyFeedback = 'Copied!';
          renderLobbyScreen();
          setTimeout(() => {
            copyFeedback = '';
            if (currentScreen === 'lobby') renderLobbyScreen();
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
      mpSession?.setReady(!myReady, playerName, activeDeck);
    });
  }

  const leaveBtn = document.getElementById('btn-lobby-leave-room');
  if (leaveBtn) {
    leaveBtn.addEventListener('click', () => {
      sound.playUiClick();
      mpSession?.destroy();
      lastLobbySnapshot = null;
      lobbySubMode = 'choice';
      renderLobbyScreen();
    });
  }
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

function stopMatchLoops(): void {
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

let matchRewardClaimed = false;

function buildBotDeckLevels(botDeck: readonly CardId[], playerDeck: readonly CardId[]): Partial<Record<CardId, number>> {
  if (botDifficulty === 'easy') return {};
  const avgLvl =
    playerDeck.reduce((sum, id) => sum + (progression.collection[id]?.level ?? 1), 0) / playerDeck.length;
  const targetLvl =
    botDifficulty === 'medium'
      ? Math.max(1, Math.min(3, Math.round(avgLvl - 0.5)))
      : Math.max(1, Math.min(4, Math.round(avgLvl)));
  if (targetLvl <= 1) return {};
  const out: Partial<Record<CardId, number>> = {};
  for (const id of botDeck) out[id] = targetLvl;
  return out;
}

function startBotMatch(): void {
  stopMatchLoops();
  matchMode = 'bot';
  viewerTeam = 0;
  paused = false;
  matchEndShown = false;
  matchRewardClaimed = false;
  bot = new ArenaBot(botDifficulty, 1);
  const botDeck = BOT_DECK_POOL[Math.floor(Math.random() * BOT_DECK_POOL.length)];
  const myLevels = getCardLevelsMap(progression);
  const botLevels = buildBotDeckLevels(botDeck, activeDeck);
  simState = createInitialState({
    seed: Math.floor(Math.random() * 0xffffffff),
    decks: [activeDeck, botDeck],
    deckLevels: [myLevels, botLevels],
  });
  currentScreen = 'match';
  setBodyState('playing');
  showCenterBanner('BATTLE!', '#FACC15', 'Claim the Thorn Throne', 1.5);
  renderMatchScreen();
  startMatchClockAndLoop();
}

function startMpHostMatch(): void {
  stopMatchLoops();
  matchMode = 'mp_host';
  viewerTeam = 0;
  paused = false;
  matchEndShown = false;
  matchRewardClaimed = false;
  bot = null;
  const guestDeck = mpSession?.getGuestDeck() ?? DEFAULT_DECK;
  // Fair Tournament Standard (Level 1) for 1v1 Online rooms
  simState = createInitialState({
    seed: Math.floor(Math.random() * 0xffffffff),
    decks: [activeDeck, guestDeck],
    deckLevels: [{}, {}],
  });
  mpSession?.sendMatchStartSnapshot(buildGuestSnapshot(simState));
  currentScreen = 'match';
  setBodyState('playing');
  showCenterBanner('BATTLE!', '#FACC15', '1v1 Online · Tournament Lv.1', 1.5);
  renderMatchScreen();
  startMatchClockAndLoop();
}

function startMpGuestMatch(initialSnap: GuestSnapshot): void {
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
  currentScreen = 'match';
  setBodyState('playing');
  showCenterBanner('BATTLE!', '#FACC15', '1v1 Online · Tournament Lv.1', 1.5);
  renderMatchScreen();
  startMatchClockAndLoop();
}

function startMatchClockAndLoop(): void {
  if (matchMode !== 'mp_guest') {
    simClock = new SimClock(MATCH_CONFIG.dt * 1000, () => {
      if (paused || !simState) return;
      if (lastLobbySnapshot?.status === 'reconnecting') return;

      if (matchMode === 'bot' && bot) {
        const botCmd = bot.decide(simState, MATCH_CONFIG.dt);
        if (botCmd) pendingCommands.push(botCmd);
      }

      const cmds = pendingCommands;
      pendingCommands = [];
      stepSimulation(simState, cmds);
      processSimEvents(simState);

      if (matchMode === 'mp_host' && simState.tick % SNAPSHOT_INTERVAL_TICKS === 0) {
        mpSession?.sendSnapshot(buildGuestSnapshot(simState));
      }
      if (simState.phase === 'finished' && matchMode === 'mp_host') {
        mpSession?.sendSnapshot(buildGuestSnapshot(simState));
      }
    });
    simClock.start();
  }

  let lastFrame = performance.now();
  const loop = (now: number) => {
    const rawDt = (now - lastFrame) / 1000;
    lastFrame = now;
    const dt = Math.min(0.05, Math.max(0, rawDt));

    if (currentScreen !== 'match') return;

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
      effects.spawnBurst(ev.x, ev.y, 8, '#FEF3C7', 2.0, 0.14);
    } else if (ev.type === 'spell_cast') {
      sound.playSpell(ev.cardId);
      effects.addTrauma(ev.cardId === 'meteor_cactus' ? 0.55 : 0.3);
      effects.spawnBurst(ev.x, ev.y, 18, CARDS[ev.cardId].accentColor, 3.2, 0.18);
    } else if (ev.type === 'hit') {
      sound.playHit(ev.heavy);
      effects.spawnBurst(ev.x, ev.y, ev.heavy ? 7 : 3, '#FDE047', 1.8, 0.11);
      if (ev.damage > 0) {
        effects.spawnFloatingText(ev.x, ev.y, `-${ev.damage}`, ev.heavy ? '#FDE047' : '#FFFFFF', ev.heavy ? 1.15 : 0.9);
      }
    } else if (ev.type === 'unit_died') {
      effects.spawnBurst(ev.x, ev.y, 10, '#D97706', 2.2, 0.15);
    } else if (ev.type === 'tower_destroyed') {
      sound.playTowerDown();
      effects.addTrauma(0.75);
      effects.spawnBurst(ev.x, ev.y, 26, '#F59E0B', 3.6, 0.22);
      if (ev.lane !== 'throne') {
        const isAllyPoint = ev.team !== viewerTeam;
        showCenterBanner(
          isAllyPoint ? '+1 CROWN!' : 'TOWER LOST!',
          isAllyPoint ? '#60A5FA' : '#FB923C',
          isAllyPoint ? 'Forward drop strip unlocked' : undefined,
          1.4,
        );
      }
    } else if (ev.type === 'overtime_start') {
      sound.playOvertime();
    } else if (ev.type === 'match_end') {
      sound.playMatchEnd(ev.winner === viewerTeam);
    }
  }
}

function renderMatchScreen(): void {
  const diffShort = botDifficulty === 'easy' ? 'Easy' : botDifficulty === 'medium' ? 'Med' : 'Hard';
  const oppLabel =
    matchMode === 'bot'
      ? `Bot · ${diffShort}`
      : viewerTeam === 0
        ? lastLobbySnapshot?.guestName || 'Opponent'
        : lastLobbySnapshot?.hostName || 'Opponent';

  const myLabel = playerName || 'You';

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
          <button type="button" id="btn-match-mute" class="btn btn-secondary btn-sm" style="min-height:30px;padding:3px 7px;font-size:0.72rem;" aria-label="Toggle sound">
            ${sound.isEnabled() ? 'SFX' : 'Mute'}
          </button>
          <button type="button" id="btn-match-pause" class="btn btn-secondary btn-sm" style="min-height:30px;padding:3px 7px;font-size:0.72rem;" aria-label="Menu or Pause">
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

function resizeArenaCanvas(): void {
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
    mpSession?.sendGuestPlayCard(handIndex, worldX, dy, guestSeq++);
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
    btn.textContent = next ? 'SFX' : 'Mute';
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

function togglePauseModal(open: boolean): void {
  const modal = document.getElementById('pause-modal');
  if (!modal) return;
  if (matchMode === 'bot') {
    paused = open;
    setBodyState(open ? 'paused' : 'playing');
  }
  modal.classList.toggle('hidden', !open);
}

function updateMatchNetworkOverlay(snap: LobbySnapshot): void {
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

function leaveMatchToMenu(): void {
  window.removeEventListener('pointermove', onGlobalPointerMove);
  window.removeEventListener('pointerup', onGlobalPointerUp);
  window.removeEventListener('pointercancel', onGlobalPointerUp);
  stopMatchLoops();
  mpSession?.destroy();
  lastLobbySnapshot = null;
  paused = false;
  currentScreen = 'title';
  renderScreen();
}

function drawMatchCanvas(state: SimState, timeSec: number): void {
  const canvas = document.getElementById('arena-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const activeCardId =
    selectedHandIndex !== null ? state.players[viewerTeam].hand[selectedHandIndex] ?? null : null;

  renderArena(ctx, canvas.width, canvas.height, state, {
    viewerTeam,
    timeSec,
    effects,
    dragPreview,
    showPlacementZones: activeCardId,
    banner: activeBanner,
  });
}

let lastPointsKey = '';
let lastSapScale = '';
const lastCdScales = ['', '', '', ''];
let lastSelectedCardIdx = -2;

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
    const pingStr = matchMode !== 'bot' && lastLobbySnapshot?.pingMs != null ? `${lastLobbySnapshot.pingMs}ms` : '';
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
    difficulty: botDifficulty,
    won,
    draw: isDraw,
    crowns: me.points,
  });

  if (!matchRewardClaimed) {
    matchRewardClaimed = true;
    progression = {
      ...progression,
      coins: progression.coins + reward.total,
      wins: progression.wins + (won ? 1 : 0),
    };
    saveProgression(progression);
  }

  const headline = isDraw ? 'Exact Draw!' : won ? 'Victory!' : 'Defeat';

  const reasonLabel: Record<NonNullable<SimState['endReason']>, string> = {
    throne: 'Thorn Throne Destroyed',
    points: 'Most Crowns Claimed',
    overtime_tower: 'Overtime Sudden Death',
    tiebreak_hp: 'Lowest Tower HP% Tiebreaker',
    draw: 'Equal Tower HP% After Overtime',
  };

  const canBuyWooden = progression.coins >= 100;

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
    <button type="button" id="btn-result-again" class="btn btn-battle" data-start="true">
      ${isMp ? 'Request Rematch' : 'Play Again'}
    </button>
    ${
      !isMp && canBuyWooden
        ? `<button type="button" id="btn-result-shop" class="btn btn-primary">Open Shop (${progression.coins} Coins)</button>`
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
      mpSession?.requestRematch();
    } else {
      startBotMatch();
    }
  });

  document.getElementById('btn-result-shop')?.addEventListener('click', () => {
    sound.playUiClick();
    stopMatchLoops();
    currentScreen = 'shop';
    renderScreen();
  });

  document.getElementById('btn-result-menu')!.addEventListener('click', () => {
    sound.playUiClick();
    leaveMatchToMenu();
  });
}

window.addEventListener('resize', () => {
  if (currentScreen === 'match') {
    resizeArenaCanvas();
  }
});

window.addEventListener('keydown', (ev) => {
  if (currentScreen === 'title') {
    if (
      (ev.key === 'Enter' || ev.key === ' ') &&
      document.activeElement?.tagName !== 'INPUT'
    ) {
      ev.preventDefault();
      startBotMatch();
    }
    return;
  }

  if (currentScreen === 'match') {
    if (ev.key === 'Escape' || ev.key.toLowerCase() === 'p') {
      const pauseModal = document.getElementById('pause-modal');
      const isOpen = pauseModal ? !pauseModal.classList.contains('hidden') : false;
      togglePauseModal(!isOpen);
    } else if (ev.key >= '1' && ev.key <= '4') {
      const idx = Number(ev.key) - 1;
      selectedHandIndex = selectedHandIndex === idx ? null : idx;
    }
  }
});

const params = new URLSearchParams(window.location.search);
const roomParam = params.get('room');
if (roomParam) {
  joinCodeDraft = normalizeRoomCode(roomParam);
  lobbySubMode = 'join';
  currentScreen = 'lobby';
  renderScreen();
  if (joinCodeDraft.length === 5) {
    ensureMpSession().joinRoom(joinCodeDraft, playerName, activeDeck);
  }
} else if (params.get('autostart') === '1') {
  startBotMatch();
} else {
  renderScreen();
}
