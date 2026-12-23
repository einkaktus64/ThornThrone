import type { BotDifficulty } from '../../ai/bot';
import { getPlayStyleLabel, pickBotProfileForTrophies } from '../../data/botProfiles';
import { CARDS, getDeckAverageCost } from '../../data/cards';
import { openFreeChest } from '../../data/chests';
import {
  ARENAS,
  WIN_CHEST_TARGET,
  claimDailyQuest,
  claimDailyReward,
  consumeWinChest,
  ensureDailyQuests,
  getActiveArena,
  getClaimableTrophyMilestones,
  getNextDailyRewardInfo,
  getNextLockedArena,
  getNextTrophyMilestone,
  getRankTitle,
  getWinStreakBonus,
  isArenaUnlocked,
  recordChestOpenedInMeta,
  type ArenaId,
} from '../../data/meta';
import { getCardArtSvg, getCoinSvg, getCrownEmblemSvg } from '../cardArt';
import { launchChestOpening } from '../chestOpening';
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
import { openTrophyRoadModal } from './trophyRoadModal';

export function renderTitleScreen(): void {
  const refreshedMeta = ensureDailyQuests(appState.meta);
  if (refreshedMeta !== appState.meta) {
    appState.meta = refreshedMeta;
    saveMeta();
  }

  const trophies = appState.meta.trophies;
  const peakTrophies = Math.max(trophies, appState.meta.bestTrophies);
  const rankTitle = getRankTitle(trophies);
  const activeArena = getActiveArena(appState.progression.wins, appState.meta.selectedArenaId, trophies);
  const nextArena = getNextLockedArena(appState.progression.wins, trophies);
  const nextMilestone = getNextTrophyMilestone(appState.meta);
  const claimableMilestones = getClaimableTrophyMilestones(appState.meta);
  const nextMilestonePct = nextMilestone ? Math.min(1, Math.max(0, peakTrophies / nextMilestone.trophies)) : 1;
  const nextMilestoneRemain = nextMilestone ? Math.max(0, nextMilestone.trophies - peakTrophies) : 0;

  const streak = appState.meta.stats.currentStreak;
  const streakBonus = getWinStreakBonus(streak);

  const winChestReady = appState.meta.winChestsReady;
  const winChestProgress = appState.meta.winChestProgress;
  const winChestPct = winChestReady > 0 ? 1 : winChestProgress / WIN_CHEST_TARGET;

  const nextRival = pickBotProfileForTrophies(trophies, appState.meta.stats.totalMatches);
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
          <div class="banner-meta-row">
            <span class="rank-pill mono-num">🏆 ${trophies} · ${escapeHtml(rankTitle)}</span>
            ${
              streak >= 2
                ? `<span class="streak-flame-badge mono-num" title="Win streak coin bonus">
                    <span class="streak-flame" aria-hidden="true">🔥</span>
                    <span>${streak} Streak · +${streakBonus}</span>
                  </span>`
                : ''
            }
          </div>
          <p style="margin:3px 0 0;font-size:0.74rem;font-weight:600;color:#4a2d15;opacity:0.9;">
            ${escapeHtml(activeArena.tagline)}${nextArena ? ` · Next at ${nextArena.winsRequired}W or ${nextArena.trophiesRequired}🏆` : ' · All arenas unlocked'}
          </p>
          <div class="arena-strip" role="group" aria-label="Select arena">
            ${ARENAS.map((arena) => {
              const unlocked = isArenaUnlocked(arena, appState.progression.wins, trophies);
              const selected = activeArena.id === arena.id;
              return `
                <button type="button" class="arena-chip ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}"
                  data-arena-id="${arena.id}" ${unlocked ? '' : 'disabled'}
                  title="${escapeHtml(arena.name)}${unlocked ? '' : ` (${arena.winsRequired}W or ${arena.trophiesRequired} trophies)`}">
                  <span class="arena-swatch" style="background:linear-gradient(135deg, ${arena.theme.tileA} 0%, ${arena.theme.riverA} 100%);"></span>
                  <span class="arena-chip-num mono-num">A${arena.number}</span>
                  <span class="arena-chip-req mono-num">${unlocked ? (selected ? 'Active' : 'Ready') : `${arena.trophiesRequired}🏆`}</span>
                </button>
              `;
            }).join('')}
          </div>
        </section>

        <section class="panel-card trophy-road-card ${claimableMilestones.length > 0 ? 'has-claim' : ''}">
          <div style="min-width:0;display:flex;flex-direction:column;gap:4px;">
            <div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px;">
              <span style="font-size:0.88rem;font-weight:800;color:#1e3a8a;">
                ${
                  claimableMilestones.length > 0
                    ? `${claimableMilestones.length} Trophy ${claimableMilestones.length === 1 ? 'Reward' : 'Rewards'} Ready!`
                    : nextMilestone
                      ? `Next: ${escapeHtml(nextMilestone.reward.label)}`
                      : 'Trophy Road Complete!'
                }
              </span>
              <span class="mono-num" style="font-size:0.72rem;font-weight:700;color:var(--muted-ink);flex-shrink:0;">
                ${nextMilestone ? `${peakTrophies}/${nextMilestone.trophies}` : 'MAX'}
              </span>
            </div>
            <div class="rw-bar-track" style="height:8px;"><div class="rw-bar-fill blue" style="transform:scaleX(${nextMilestonePct.toFixed(3)});"></div></div>
            <div style="font-size:0.72rem;font-weight:600;color:var(--muted-ink);">
              ${
                claimableMilestones.length > 0
                  ? 'Tap Claim to unlock cards, skins, emotes & more!'
                  : nextMilestone
                    ? `${nextMilestoneRemain} trophies away · View skins & emotes`
                    : 'Customize your unlocked Tower Skins & Emotes'
              }
            </div>
          </div>
          <button type="button" id="btn-open-trophy-road" class="btn ${claimableMilestones.length > 0 ? 'btn-battle' : 'btn-primary'} btn-sm" style="min-height:42px;white-space:nowrap;">
            ${claimableMilestones.length > 0 ? `Claim (${claimableMilestones.length})` : 'Road'}
          </button>
        </section>

        <section class="panel-card win-chest-card ${winChestReady > 0 ? 'ready' : ''}">
          <div style="min-width:0;display:flex;flex-direction:column;gap:4px;">
            <div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px;">
              <span style="font-size:0.88rem;font-weight:800;color:#78350f;">
                ${winChestReady > 0 ? `Free Win Chest Ready! (${winChestReady})` : '3-Win Free Chest'}
              </span>
              <span class="mono-num" style="font-size:0.72rem;font-weight:700;color:#92400e;">
                ${winChestReady > 0 ? '3/3' : `${winChestProgress}/${WIN_CHEST_TARGET}`}
              </span>
            </div>
            <div class="rw-bar-track" style="height:8px;"><div class="rw-bar-fill gold" style="transform:scaleX(${winChestPct.toFixed(3)});"></div></div>
            <div style="font-size:0.72rem;font-weight:600;color:var(--muted-ink);">
              ${winChestReady > 0 ? 'Earned with victories · Honest Wooden Chest odds' : `${WIN_CHEST_TARGET - winChestProgress} more ${WIN_CHEST_TARGET - winChestProgress === 1 ? 'win' : 'wins'} for a free chest`}
            </div>
          </div>
          <button type="button" id="btn-open-win-chest" class="btn ${winChestReady > 0 ? 'btn-battle win-chest-pulse' : 'btn-secondary'} btn-sm" ${winChestReady > 0 ? '' : 'disabled'} style="min-height:42px;white-space:nowrap;">
            ${winChestReady > 0 ? 'Open Free' : `${winChestProgress}/${WIN_CHEST_TARGET}`}
          </button>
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

          <div class="rival-preview-row">
            <span style="font-size:0.74rem;font-weight:700;color:var(--muted-ink);">Next Rival:</span>
            <strong style="font-size:0.8rem;color:var(--ink);">${escapeHtml(nextRival.name)}</strong>
            <span class="rival-style-tag">${escapeHtml(getPlayStyleLabel(nextRival.playStyle))}</span>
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
              ${dailyInfo.claimable ? `Claim +${dailyInfo.coins} Coins · Missing a day loses nothing!` : 'Claimed today · Missing a day loses nothing!'}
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

  document.getElementById('btn-open-trophy-road')?.addEventListener('click', () => {
    sound.playUiClick();
    openTrophyRoadModal('road');
  });

  document.getElementById('btn-open-win-chest')?.addEventListener('click', () => {
    if (appState.activeChestOverlay) return;
    const nextMeta = consumeWinChest(appState.meta);
    if (!nextMeta) return;
    appState.meta = recordChestOpenedInMeta(nextMeta);
    saveMeta();
    const res = openFreeChest(appState.progression, 'wooden');
    appState.progression = res.nextState;
    saveProgression(appState.progression);
    appState.activeChestOverlay = launchChestOpening(res, sound, () => {
      appState.activeChestOverlay = null;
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
