import { CARDS } from '../../data/cards';
import {
  EMOTES,
  TOWER_SKINS,
  TROPHY_ROAD,
  claimTrophyMilestone,
  getRankTitle,
  getUnlockedTowerSkins,
  getUnlockedEmotes,
  type EmoteId,
  type TowerSkinId,
  type TrophyMilestone,
} from '../../data/meta';
import { getCardArtSvg, getCoinSvg } from '../cardArt';
import { appRoot, appState, escapeHtml, renderScreen, saveMeta, sound } from '../state';
import { saveProgression } from '../storage';

type TrophyTab = 'road' | 'cosmetics';
let activeTab: TrophyTab = 'road';

function getRewardBadgeHtml(m: TrophyMilestone): string {
  const r = m.reward;
  if (r.kind === 'card') {
    return `<div class="tr-reward-icon">${getCardArtSvg(r.cardId)}</div>`;
  }
  if (r.kind === 'coins') {
    return `<div class="tr-reward-icon tr-icon-box">${getCoinSvg()}</div>`;
  }
  if (r.kind === 'arena') {
    return `<div class="tr-reward-icon tr-icon-box" aria-hidden="true">🏜️</div>`;
  }
  if (r.kind === 'tower_skin') {
    const skin = TOWER_SKINS.find((s) => s.id === r.skinId);
    return `<div class="tr-reward-icon tr-icon-box"><span class="tr-skin-swatch" style="background:${skin?.baseColor ?? '#c99e67'};border-color:${skin?.baseStroke ?? '#593a1e'};"></span></div>`;
  }
  const em = EMOTES.find((e) => e.id === r.emoteId);
  return `<div class="tr-reward-icon tr-icon-box" style="font-size:1.35rem;">${em?.symbol ?? '🌵'}</div>`;
}

function getRewardTypeLabel(m: TrophyMilestone): string {
  switch (m.reward.kind) {
    case 'card':
      return 'Card Unlock';
    case 'arena':
      return 'Arena';
    case 'tower_skin':
      return 'Tower Skin';
    case 'emote':
      return 'Emote';
    case 'coins':
      return 'Coin Bonus';
  }
}

export function openTrophyRoadModal(initialTab?: TrophyTab): void {
  if (initialTab) activeTab = initialTab;
  closeTrophyRoadModal();
  const shell = appRoot.querySelector('.shell-frame');
  if (!shell) return;

  const peak = Math.max(appState.meta.trophies, appState.meta.bestTrophies);
  const claimedSet = new Set(appState.meta.claimedTrophyMilestones);
  const rank = getRankTitle(appState.meta.trophies);
  const unlockedSkins = new Set(getUnlockedTowerSkins(peak).map((s) => s.id));
  const unlockedEmotes = new Set(getUnlockedEmotes(peak).map((e) => e.id));

  const claimableCount = TROPHY_ROAD.filter((m) => peak >= m.trophies && !claimedSet.has(m.id)).length;

  const backdrop = document.createElement('div');
  backdrop.id = 'trophy-road-backdrop';
  backdrop.className = 'modal-backdrop modal-fade-in';
  backdrop.innerHTML = `
    <div class="modal-card tr-modal-card" role="dialog" aria-modal="true" aria-label="Trophy Road and cosmetics">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div style="text-align:left;">
          <h2 style="margin:0;font-size:1.2rem;">Trophy Road</h2>
          <div class="mono-num" style="font-size:0.74rem;font-weight:700;color:var(--muted-ink);">
            ${escapeHtml(rank)} · 🏆 ${appState.meta.trophies} (Peak ${peak})
          </div>
        </div>
        <button type="button" id="btn-close-tr" class="btn btn-secondary btn-sm" style="min-height:36px;">Close</button>
      </div>

      <div class="seg-group" role="tablist" aria-label="Trophy Road sections">
        <button type="button" class="seg-btn ${activeTab === 'road' ? 'active' : ''}" data-tr-tab="road">
          Road${claimableCount > 0 ? ` (${claimableCount})` : ''}
        </button>
        <button type="button" class="seg-btn ${activeTab === 'cosmetics' ? 'active' : ''}" data-tr-tab="cosmetics">
          Skins & Emotes
        </button>
      </div>

      ${
        activeTab === 'road'
          ? `
            <div class="tr-milestone-list">
              ${TROPHY_ROAD.map((m) => {
                const reached = peak >= m.trophies;
                const claimed = claimedSet.has(m.id);
                const pct = Math.min(1, peak / m.trophies);
                const stateCls = claimed ? 'claimed' : reached ? 'ready' : 'locked';
                const cardEntry = m.reward.kind === 'card' ? appState.progression.collection[m.reward.cardId] : null;
                const subNote =
                  m.reward.kind === 'card' && cardEntry?.unlocked && !claimed
                    ? `Owned · Grants +1 ${CARDS[m.reward.cardId].name} copy`
                    : getRewardTypeLabel(m);
                return `
                  <div class="tr-milestone-row ${stateCls}">
                    ${getRewardBadgeHtml(m)}
                    <div style="min-width:0;text-align:left;display:flex;flex-direction:column;gap:3px;">
                      <div style="display:flex;align-items:baseline;justify-content:space-between;gap:6px;">
                        <strong style="font-size:0.84rem;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(m.reward.label)}</strong>
                        <span class="mono-num" style="font-size:0.7rem;font-weight:800;color:#92400e;flex-shrink:0;">🏆 ${m.trophies}</span>
                      </div>
                      <div style="font-size:0.68rem;color:var(--muted-ink);font-weight:600;">${escapeHtml(subNote)}</div>
                      <div class="rw-bar-track" style="height:5px;"><div class="rw-bar-fill ${reached ? 'gold' : 'blue'}" style="transform:scaleX(${pct.toFixed(3)});"></div></div>
                    </div>
                    <button type="button" class="btn ${reached && !claimed ? 'btn-battle' : 'btn-secondary'} btn-sm"
                      data-claim-milestone="${escapeHtml(m.id)}" ${reached && !claimed ? '' : 'disabled'}
                      style="min-height:36px;min-width:68px;padding:4px 8px;font-size:0.74rem;">
                      ${claimed ? 'Done' : reached ? 'Claim' : `${m.trophies - peak}`}
                    </button>
                  </div>
                `;
              }).join('')}
            </div>
          `
          : `
            <div class="tr-cosmetics-wrap">
              <div style="text-align:left;">
                <div class="field-label" style="margin-bottom:6px;">Your Tower Skin</div>
                <div class="cosmetic-grid">
                  ${TOWER_SKINS.map((skin) => {
                    const unlocked = unlockedSkins.has(skin.id);
                    const selected = appState.meta.selectedTowerSkinId === skin.id;
                    return `
                      <button type="button" class="cosmetic-chip ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}"
                        data-skin-id="${skin.id}" ${unlocked ? '' : 'disabled'}>
                        <span class="cosmetic-swatch" style="background:linear-gradient(135deg, ${skin.baseColor} 0%, ${skin.crestColor} 100%);border-color:${skin.baseStroke};"></span>
                        <span class="cosmetic-name">${escapeHtml(skin.name)}</span>
                        <span class="cosmetic-req mono-num">${unlocked ? (selected ? 'Equipped' : 'Equip') : `🏆 ${skin.trophiesRequired}`}</span>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>

              <div style="text-align:left;">
                <div class="field-label" style="margin-bottom:6px;">Favorite Emote</div>
                <div class="cosmetic-grid">
                  ${EMOTES.map((em) => {
                    const unlocked = unlockedEmotes.has(em.id);
                    const selected = appState.meta.selectedEmoteId === em.id;
                    return `
                      <button type="button" class="cosmetic-chip ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}"
                        data-pick-emote="${em.id}" ${unlocked ? '' : 'disabled'}>
                        <span class="cosmetic-emote" style="background:${em.bg};border-color:${em.border};">${em.symbol}</span>
                        <span class="cosmetic-name">${escapeHtml(em.label)}</span>
                        <span class="cosmetic-req mono-num">${unlocked ? (selected ? 'Selected' : 'Use') : `🏆 ${em.trophiesRequired}`}</span>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          `
      }
    </div>
  `;

  shell.appendChild(backdrop);

  backdrop.querySelector('#btn-close-tr')?.addEventListener('click', () => {
    sound.playUiClick();
    closeTrophyRoadModal();
  });

  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) {
      closeTrophyRoadModal();
    }
  });

  backdrop.querySelectorAll<HTMLButtonElement>('[data-tr-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick();
      openTrophyRoadModal(btn.dataset.trTab as TrophyTab);
    });
  });

  backdrop.querySelectorAll<HTMLButtonElement>('[data-claim-milestone]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mId = btn.dataset.claimMilestone;
      if (!mId) return;
      const res = claimTrophyMilestone(appState.meta, mId);
      if (!res) return;
      appState.meta = res.nextMeta;
      saveMeta();

      const rw = res.milestone.reward;
      if (rw.kind === 'coins') {
        appState.progression = {
          ...appState.progression,
          coins: appState.progression.coins + rw.amount,
        };
        saveProgression(appState.progression);
      } else if (rw.kind === 'card') {
        const prevEntry = appState.progression.collection[rw.cardId] ?? { unlocked: false, level: 1, copies: 0 };
        appState.progression = {
          ...appState.progression,
          collection: {
            ...appState.progression.collection,
            [rw.cardId]: prevEntry.unlocked
              ? { ...prevEntry, copies: prevEntry.copies + 1 }
              : { ...prevEntry, unlocked: true, level: 1, copies: 0 },
          },
        };
        saveProgression(appState.progression);
      } else if (rw.kind === 'arena') {
        appState.meta = { ...appState.meta, selectedArenaId: rw.arenaId };
        saveMeta();
      } else if (rw.kind === 'tower_skin') {
        appState.meta = { ...appState.meta, selectedTowerSkinId: rw.skinId };
        saveMeta();
      } else if (rw.kind === 'emote') {
        appState.meta = { ...appState.meta, selectedEmoteId: rw.emoteId };
        saveMeta();
      }

      sound.playUpgrade();
      renderScreen();
      openTrophyRoadModal('road');
    });
  });

  backdrop.querySelectorAll<HTMLButtonElement>('[data-skin-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const skinId = btn.dataset.skinId as TowerSkinId;
      sound.playUiClick();
      appState.meta = { ...appState.meta, selectedTowerSkinId: skinId };
      saveMeta();
      openTrophyRoadModal('cosmetics');
    });
  });

  backdrop.querySelectorAll<HTMLButtonElement>('[data-pick-emote]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const emoteId = btn.dataset.pickEmote as EmoteId;
      sound.playUiClick();
      appState.meta = { ...appState.meta, selectedEmoteId: emoteId };
      saveMeta();
      openTrophyRoadModal('cosmetics');
    });
  });
}

export function closeTrophyRoadModal(): void {
  document.getElementById('trophy-road-backdrop')?.remove();
}
