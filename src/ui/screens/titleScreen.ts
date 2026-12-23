import type { BotDifficulty } from '../../ai/bot';
import { CARDS, getDeckAverageCost } from '../../data/cards';
import {
  ARENAS,
  claimDailyQuest,
  claimDailyReward,
  ensureDailyQuests,
  getActiveArena,
  getNextDailyRewardInfo,
  getNextLockedArena,
  type ArenaId,
} from '../../data/meta';
import { getCardArtSvg, getCoinSvg, getCrownEmblemSvg } from '../cardArt';
import {
  appRoot,
  appState,
  bindLobbyNav,
  escapeHtml,
  navigateTo,
  renderLobbyBottomNav,
  renderLobbyTopBar,
  saveMeta,
  sound,
} from '../state';
import { saveBotDifficulty, saveMusicEnabled, savePlayerName, saveProgression, saveSoundEnabled } from '../storage';
import { startBotMatch } from './matchScreen';

export function renderTitleScreen(): void {
  const refreshedMeta = ensureDailyQuests(appState.meta);
  if (refreshedMeta !== appState.meta) {
    appState.meta = refreshedMeta;
    saveMeta();
  }

  const activeArena = getActiveArena(appState.progression.wins, appState.meta.selectedArenaId);
  const nextArena = getNextLockedArena(appState.progression.wins);
  const dailyInfo = getNextDailyRewardInfo(appState.meta);
  const quests = appState.meta.dailyQuests.items;

  appRoot.innerHTML = `
    <main class="shell-frame">
      ${renderLobbyTopBar()}
      <div class="lobby-body">
        <section class="arena-banner-card" style="background:${activeArena.bannerGradient};">
          ${getCrownEmblemSvg()}
          <h1 class="hero-title">Thornthrone</h1>
          <p class="hero-subtitle">Arena ${activeArena.number} · ${escapeHtml(activeArena.name)}</p>
          <p style="margin:3px 0 0;font-size:0.74rem;font-weight:600;color:#4a2d15;opacity:0.9;">
            ${escapeHtml(activeArena.tagline)}${nextArena ? ` · Next arena at ${nextArena.winsRequired} wins` : ' · All arenas unlocked'}
          </p>
          <div class="arena-strip" role="group" aria-label="Select arena">
            ${ARENAS.map((arena) => {
              const unlocked = appState.progression.wins >= arena.winsRequired;
              const selected = activeArena.id === arena.id;
              return `
                <button type="button" class="arena-chip ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}"
                  data-arena-id="${arena.id}" ${unlocked ? '' : 'disabled'}
                  title="${escapeHtml(arena.name)}${unlocked ? '' : ` (${arena.winsRequired} wins)`}">
                  <span class="arena-swatch" style="background:linear-gradient(135deg, ${arena.theme.tileA} 0%, ${arena.theme.riverA} 100%);"></span>
                  <span class="arena-chip-num mono-num">A${arena.number}</span>
                  <span class="arena-chip-req mono-num">${unlocked ? (selected ? 'Active' : 'Ready') : `${arena.winsRequired}W`}</span>
                </button>
              `;
            }).join('')}
          </div>
        </section>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:grid;grid-template-columns:1fr auto auto;gap:6px;align-items:end;">
            <div>
              <label class="field-label" for="player-name-input">Commander Name</label>
              <input id="player-name-input" class="text-input" type="text" maxlength="18" value="${escapeHtml(appState.playerName)}" placeholder="Enter your name" />
            </div>
            <button type="button" id="btn-sound-toggle" class="btn btn-secondary btn-sm" style="min-height:44px;" aria-label="Toggle sound effects">
              SFX: ${sound.isEnabled() ? 'On' : 'Off'}
            </button>
            <button type="button" id="btn-music-toggle" class="btn btn-secondary btn-sm" style="min-height:44px;" aria-label="Toggle background music">
              BGM: ${sound.isMusicEnabled() ? 'On' : 'Off'}
            </button>
          </div>

          <div>
            <span class="field-label">Bot Difficulty</span>
            <div class="seg-group" role="group" aria-label="Bot difficulty">
              <button type="button" class="seg-btn ${appState.botDifficulty === 'easy' ? 'active' : ''}" data-diff="easy">Easy</button>
              <button type="button" class="seg-btn ${appState.botDifficulty === 'medium' ? 'active' : ''}" data-diff="medium">Medium</button>
              <button type="button" class="seg-btn ${appState.botDifficulty === 'hard' ? 'active' : ''}" data-diff="hard">Hard</button>
            </div>
          </div>

          <button type="button" id="btn-play-bot" class="btn btn-battle" data-start="true">
            Battle vs Bot
          </button>

          <button type="button" id="btn-multiplayer" class="btn btn-accent">
            1v1 Online Duel
          </button>
        </section>

        <section class="panel-card daily-reward-card ${dailyInfo.claimable ? 'claimable' : ''}">
          <div style="min-width:0;">
            <div style="font-size:0.9rem;font-weight:800;color:#432814;">
              Daily Reward · Day ${dailyInfo.nextStreakDay}/7
            </div>
            <div style="font-size:0.75rem;color:var(--muted-ink);font-weight:600;">
              ${dailyInfo.claimable ? `Claim +${dailyInfo.coins} Coins now to build your streak!` : 'Claimed today · Come back tomorrow for the next bonus'}
            </div>
          </div>
          <button type="button" id="btn-claim-daily" class="btn ${dailyInfo.claimable ? 'btn-battle' : 'btn-secondary'} btn-sm" ${dailyInfo.claimable ? '' : 'disabled'} style="min-height:40px;white-space:nowrap;">
            ${dailyInfo.claimable ? `+${dailyInfo.coins} Coins` : 'Claimed'}
          </button>
        </section>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:0.9rem;font-weight:800;">Daily Quests</span>
            <span class="mono-num" style="font-size:0.72rem;font-weight:700;color:var(--muted-ink);">
              ${quests.filter((q) => q.claimed).length}/${quests.length} Claimed
            </span>
          </div>
          <div class="quest-list">
            ${quests
              .map((q) => {
                const done = q.progress >= q.target;
                const pct = Math.min(1, q.progress / q.target);
                return `
                  <div class="quest-item ${done && !q.claimed ? 'ready' : ''} ${q.claimed ? 'claimed' : ''}">
                    <div style="min-width:0;display:flex;flex-direction:column;gap:4px;">
                      <div style="display:flex;justify-content:space-between;gap:6px;font-size:0.8rem;font-weight:700;">
                        <span>${escapeHtml(q.title)}</span>
                        <span class="mono-num" style="color:var(--muted-ink);">${q.progress}/${q.target}</span>
                      </div>
                      <span class="copy-bar-track"><span class="copy-bar-fill" style="display:block;transform:scaleX(${pct.toFixed(2)});background:${done ? '#2563eb' : '#16a34a'};"></span></span>
                    </div>
                    <button type="button" class="btn ${done && !q.claimed ? 'btn-primary' : 'btn-secondary'} btn-sm"
                      data-claim-quest="${escapeHtml(q.id)}" ${done && !q.claimed ? '' : 'disabled'} style="min-height:36px;min-width:78px;padding:4px 8px;font-size:0.76rem;">
                      ${q.claimed ? 'Done' : done ? `Claim +${q.rewardCoins}` : `${getCoinSvg().replace('coin-svg', 'coin-svg-sm')}${q.rewardCoins}`}
                    </button>
                  </div>
                `;
              })
              .join('')}
          </div>
        </section>

        <section class="panel-card" style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:0.86rem;font-weight:700;">Battle Deck</span>
            <span class="mono-num" style="font-size:0.82rem;font-weight:700;color:#065f46;">Avg ${getDeckAverageCost(appState.activeDeck).toFixed(1)} Sap</span>
          </div>
          <div class="deck-mini-strip">
            ${appState.activeDeck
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
    appState.playerName = nameInput.value.slice(0, 18);
    savePlayerName(appState.playerName);
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-arena-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.arenaId as ArenaId;
      if (id === appState.meta.selectedArenaId) return;
      sound.playUiClick();
      appState.meta = { ...appState.meta, selectedArenaId: id };
      saveMeta();
      renderTitleScreen();
    });
  });

  document.getElementById('btn-claim-daily')?.addEventListener('click', () => {
    const res = claimDailyReward(appState.meta);
    if (!res) return;
    appState.meta = res.nextMeta;
    saveMeta();
    appState.progression = {
      ...appState.progression,
      coins: appState.progression.coins + res.coinsAwarded,
    };
    saveProgression(appState.progression);
    sound.playUpgrade();
    renderTitleScreen();
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-claim-quest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qId = btn.dataset.claimQuest;
      if (!qId) return;
      const res = claimDailyQuest(appState.meta, qId);
      if (!res) return;
      appState.meta = res.nextMeta;
      saveMeta();
      appState.progression = {
        ...appState.progression,
        coins: appState.progression.coins + res.coinsAwarded,
      };
      saveProgression(appState.progression);
      sound.playUpgrade();
      renderTitleScreen();
    });
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick();
      appState.botDifficulty = btn.dataset.diff as BotDifficulty;
      saveBotDifficulty(appState.botDifficulty);
      renderTitleScreen();
    });
  });

  document.getElementById('btn-play-bot')!.addEventListener('click', () => {
    sound.playUiClick();
    startBotMatch();
  });

  document.getElementById('btn-multiplayer')!.addEventListener('click', () => {
    sound.playUiClick();
    appState.lobbySubMode = 'choice';
    navigateTo('lobby');
  });

  document.getElementById('btn-sound-toggle')!.addEventListener('click', () => {
    const next = !sound.isEnabled();
    sound.setEnabled(next);
    saveSoundEnabled(next);
    if (next) sound.playUiClick();
    renderTitleScreen();
  });

  document.getElementById('btn-music-toggle')!.addEventListener('click', () => {
    const next = !sound.isMusicEnabled();
    sound.setMusicEnabled(next);
    saveMusicEnabled(next);
    sound.playUiClick();
    renderTitleScreen();
  });
}
