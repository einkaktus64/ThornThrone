import {
  ALL_CARDS,
  CARDS,
  DEFAULT_DECK,
  MAX_CARD_LEVEL,
  RARITY_META,
  RARITY_ORDER,
  getDeckAverageCost,
  getLevelStatMultiplier,
  getUpgradeRequirements,
  type CardDefinition,
  type CardId,
  type CardRarity,
} from '../../data/cards';
import { canUpgradeCard, upgradeCard } from '../../data/chests';
import { getCardMasteryInfo, recordCardUpgradeInMeta } from '../../data/meta';
import { getCardArtSvg } from '../cardArt';
import {
  appRoot,
  appState,
  bindLobbyNav,
  escapeHtml,
  renderLobbyBottomNav,
  renderLobbyTopBar,
  saveMeta,
  sound,
  type DeckFilter,
} from '../state';
import { saveDeck, saveProgression } from '../storage';

function formatTargetMode(card: CardDefinition): string {
  switch (card.targetMode) {
    case 'ground':
      return 'Ground';
    case 'ground_air':
      return 'Ground & Air';
    case 'buildings':
      return 'Buildings';
    default:
      return 'Support';
  }
}

function getCardTraits(card: CardDefinition): string[] {
  const traits: string[] = [];
  if (card.isFlying) traits.push('Flying');
  if (card.canJumpRiver) traits.push('Leaps River');
  if (card.canDeployAnywhere) traits.push('Deploy Anywhere');
  if (card.burrowSeconds) traits.push(`Burrows ${card.burrowSeconds}s`);
  if (card.chargeMultiplier) traits.push(`${card.chargeMultiplier}× Charge`);
  if (card.splashRadius > 0) traits.push(`Splash ${card.splashRadius}`);
  if (card.stunSeconds) traits.push(`Stun ${card.stunSeconds}s`);
  if (card.slowRatio) traits.push(`Slow ${Math.round(card.slowRatio * 100)}%`);
  if (card.hasteRatio) traits.push(`Haste +${Math.round(card.hasteRatio * 100)}%`);
  if (card.reflectDamage) traits.push(`Spines Reflect`);
  if (card.eggReviveHp) traits.push('Revive Egg');
  if (card.deathSpawnCardId && card.deathSpawnCount) {
    traits.push(`Drops ${card.deathSpawnCount} ${CARDS[card.deathSpawnCardId].name}`);
  }
  return traits;
}

function renderStatRows(card: CardDefinition, level: number, nextLevel: number | null): string {
  const curMult = getLevelStatMultiplier(level);
  const nxtMult = nextLevel ? getLevelStatMultiplier(nextLevel) : null;

  const row = (label: string, curVal: number, nxtVal: number | null, suffix = '') => {
    const delta = nxtVal !== null ? nxtVal - curVal : 0;
    return `
      <div class="cd-stat-row">
        <span class="cd-stat-label">${label}</span>
        <span class="cd-stat-val mono-num">
          ${curVal}${suffix}${
            nxtVal !== null && delta > 0
              ? ` <span class="cd-stat-arrow">→</span> <strong>${nxtVal}${suffix}</strong> <span class="cd-stat-delta">(+${delta}${suffix})</span>`
              : ''
          }
        </span>
      </div>
    `;
  };

  const staticRow = (label: string, val: string) => `
    <div class="cd-stat-row">
      <span class="cd-stat-label">${label}</span>
      <span class="cd-stat-val mono-num">${val}</span>
    </div>
  `;

  const rows: string[] = [];
  if (card.hp > 0) {
    rows.push(
      row(
        card.count > 1 ? `HP (×${card.count})` : 'HP',
        Math.round(card.hp * curMult),
        nxtMult ? Math.round(card.hp * nxtMult) : null,
      ),
    );
  }
  if (card.damage > 0) {
    rows.push(row('Damage', Math.round(card.damage * curMult), nxtMult ? Math.round(card.damage * nxtMult) : null));
  }
  if (card.damage > 0 && card.attackInterval > 0) {
    const curDps = Math.round((card.damage * curMult) / card.attackInterval);
    const nxtDps = nxtMult ? Math.round((card.damage * nxtMult) / card.attackInterval) : null;
    rows.push(row('DPS', curDps, nxtDps));
  }
  if (card.healAmount) {
    rows.push(
      row('Heal', Math.round(card.healAmount * curMult), nxtMult ? Math.round(card.healAmount * nxtMult) : null),
    );
  }
  if (card.range > 0) rows.push(staticRow('Range', `${card.range} tiles`));
  if (card.attackInterval > 0) rows.push(staticRow('Attack Speed', `${card.attackInterval}s`));
  if (card.speed > 0) rows.push(staticRow('Move Speed', String(card.speed)));
  if (card.lifetime > 0) rows.push(staticRow('Lifetime', `${card.lifetime}s`));
  rows.push(staticRow('Target', formatTargetMode(card)));
  if (card.spellRadius) rows.push(staticRow('Radius', `${card.spellRadius} tiles`));
  return rows.join('');
}

function renderCardDetailModal(card: CardDefinition): string {
  const entry = appState.progression.collection[card.id];
  const rarityMeta = RARITY_META[card.rarity];
  const upgradeReq = getUpgradeRequirements(card.rarity, entry.level);
  const nextLevel = entry.unlocked && upgradeReq ? entry.level + 1 : null;
  const canUp = canUpgradeCard(appState.progression, card.id);
  const traits = getCardTraits(card);
  const copyPct = upgradeReq ? Math.min(1, entry.copies / upgradeReq.copiesNeeded) : 1;
  const mastery = getCardMasteryInfo(appState.meta.cardMastery[card.id] ?? 0);
  const masteryPct = mastery.progress;
  const masteryPerk =
    mastery.level >= 4
      ? 'Cosmetic: Gold Border + Sunburst Spawn'
      : mastery.level >= 3
        ? 'Cosmetic: Gold Border + Spawn Sparks'
        : mastery.level >= 2
          ? 'Cosmetic: Golden Rim at Lv.3'
          : 'Play in battle to level mastery (cosmetic only)';

  return `
    <div class="modal-backdrop modal-fade-in" id="card-detail-backdrop">
      <div class="modal-card card-detail-modal ${mastery.hasGoldBorder ? 'mastery-gold-frame' : ''}" style="border-color:${mastery.hasGoldBorder ? '#eab308' : rarityMeta.color};" role="dialog" aria-modal="true" aria-label="${escapeHtml(card.name)} details">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;text-align:left;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="cd-art-box ${mastery.hasGoldBorder ? 'mastery-gold' : ''}" style="background:${rarityMeta.bgTint};border-color:${mastery.hasGoldBorder ? '#eab308' : rarityMeta.borderTint};">
              ${getCardArtSvg(card.id)}
            </div>
            <div>
              <h3 style="margin:0;font-size:1.15rem;">${escapeHtml(card.name)}</h3>
              <div style="font-size:0.78rem;font-weight:700;color:${rarityMeta.color};">
                ${rarityMeta.label} · ${card.kind.toUpperCase()} · ${card.cost} Sap
              </div>
              <div class="mono-num" style="font-size:0.74rem;font-weight:700;color:var(--muted-ink);margin-top:2px;">
                ${entry.unlocked ? `Level ${entry.level} / ${MAX_CARD_LEVEL}${nextLevel ? ` → Preview Lv.${nextLevel}` : ' · MAX'}` : 'Locked · Open Chests to unlock'}
              </div>
            </div>
          </div>
          <button type="button" id="btn-close-card-detail" class="btn btn-secondary btn-sm" style="min-height:36px;">Close</button>
        </div>

        <p style="margin:0;font-size:0.84rem;color:var(--muted-ink);text-align:left;">${escapeHtml(card.description)}</p>

        ${
          traits.length > 0
            ? `<div class="cd-traits-row">${traits.map((t) => `<span class="cd-trait-tag">${escapeHtml(t)}</span>`).join('')}</div>`
            : ''
        }

        <div class="cd-stats-panel">
          ${renderStatRows(card, entry.unlocked ? entry.level : 1, nextLevel)}
        </div>

        ${
          entry.unlocked
            ? `
              <div class="cd-mastery-box">
                <div style="display:flex;justify-content:space-between;font-size:0.78rem;font-weight:700;" class="mono-num">
                  <span style="color:#92400e;">★ Mastery Lv.${mastery.level}${mastery.hasGoldBorder ? ' · Gold' : ''}</span>
                  <span style="color:var(--muted-ink);">${mastery.plays}${mastery.nextTarget !== null ? ` / ${mastery.nextTarget} plays` : ' plays · MAX'}</span>
                </div>
                <span class="copy-bar-track" style="height:7px;"><span class="copy-bar-fill" style="display:block;transform:scaleX(${masteryPct.toFixed(2)});background:#eab308;"></span></span>
                <span style="font-size:0.72rem;color:var(--muted-ink);text-align:left;">${masteryPerk}</span>
              </div>
            `
            : ''
        }

        ${
          entry.unlocked && upgradeReq
            ? `
              <div style="display:flex;flex-direction:column;gap:6px;">
                <div style="display:flex;justify-content:space-between;font-size:0.78rem;font-weight:700;color:var(--muted-ink);" class="mono-num">
                  <span>Copies Progress</span>
                  <span>${entry.copies} / ${upgradeReq.copiesNeeded}</span>
                </div>
                <span class="copy-bar-track" style="height:8px;"><span class="copy-bar-fill" style="display:block;transform:scaleX(${copyPct.toFixed(2)});background:${canUp ? '#2563eb' : '#16a34a'};"></span></span>
                <button type="button" id="btn-modal-upgrade-card" class="btn btn-battle" ${canUp ? '' : 'disabled'}>
                  Upgrade to Lv.${entry.level + 1} · ${upgradeReq.coinsNeeded} Coins
                </button>
              </div>
            `
            : ''
        }
      </div>
    </div>
  `;
}

export function renderDeckScreen(): void {
  const avg = getDeckAverageCost(appState.activeDeck);
  const deckSet = new Set(appState.activeDeck);
  const rarityIdx = (r: CardRarity) => RARITY_ORDER.indexOf(r);

  const reserveCards = ALL_CARDS.filter((c) => {
    if (deckSet.has(c.id)) return false;
    const owned = appState.progression.collection[c.id]?.unlocked;
    if (appState.deckFilter === 'unlocked') return owned;
    if (appState.deckFilter === 'locked') return !owned;
    if (appState.deckFilter === 'troop' || appState.deckFilter === 'building' || appState.deckFilter === 'spell') {
      return c.kind === appState.deckFilter;
    }
    return true;
  }).sort((a, b) => {
    const aOwned = appState.progression.collection[a.id]?.unlocked ? 0 : 1;
    const bOwned = appState.progression.collection[b.id]?.unlocked ? 0 : 1;
    if (aOwned !== bOwned) return aOwned - bOwned;
    const rDiff = rarityIdx(b.rarity) - rarityIdx(a.rarity);
    if (rDiff !== 0) return rDiff;
    return a.cost - b.cost;
  });

  const inspected = CARDS[appState.selectedInspectCard];
  const inspectedEntry = appState.progression.collection[appState.selectedInspectCard];
  const inspectedMult = getLevelStatMultiplier(inspectedEntry.level);
  const upgradeReq = getUpgradeRequirements(inspected.rarity, inspectedEntry.level);
  const canUp = canUpgradeCard(appState.progression, appState.selectedInspectCard);

  const renderCardTile = (id: CardId, opts: { slotIdx?: number; inDeck?: boolean }) => {
    const card = CARDS[id];
    const entry = appState.progression.collection[id];
    const req = getUpgradeRequirements(card.rarity, entry.level);
    const isSel =
      opts.slotIdx !== undefined
        ? appState.selectedDeckSwapSlot === opts.slotIdx
        : appState.selectedInspectCard === id && appState.selectedDeckSwapSlot === null;
    const copyPct = req ? Math.min(1, entry.copies / req.copiesNeeded) : 1;
    const mastery = getCardMasteryInfo(appState.meta.cardMastery[id] ?? 0);
    const classes = [
      'deck-card-btn',
      `rarity-${card.rarity}`,
      !entry.unlocked ? 'locked' : '',
      entry.unlocked && mastery.hasGoldBorder ? 'mastery-gold' : '',
      isSel ? 'selected' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `
      <button type="button" class="${classes}"
        ${opts.slotIdx !== undefined ? `data-deck-slot="${opts.slotIdx}"` : `data-reserve-id="${id}"`}>
        <span class="deck-cost-badge mono-num">${card.cost}</span>
        ${entry.unlocked && mastery.level >= 1 ? `<span class="deck-mastery-badge mono-num" title="Mastery Lv.${mastery.level}">★${mastery.level}</span>` : ''}
        ${getCardArtSvg(id)}
        <span class="deck-card-name">${card.name}</span>
        ${
          entry.unlocked
            ? `<span class="deck-lvl-tag mono-num">Lv.${entry.level}${req ? ` · ${entry.copies}/${req.copiesNeeded}` : ' · MAX'}</span>
               <span class="copy-bar-track"><span class="copy-bar-fill" style="display:block;transform:scaleX(${copyPct.toFixed(2)});background:${canUpgradeCard(appState.progression, id) ? '#2563EB' : '#16A34A'};"></span></span>`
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
            ${appState.activeDeck.map((id, idx) => renderCardTile(id, { slotIdx: idx, inDeck: true })).join('')}
          </div>
          <p style="margin:0;font-size:0.8rem;color:var(--muted-ink);">
            ${
              appState.selectedDeckSwapSlot !== null
                ? `Tap an unlocked reserve card below to swap in for ${CARDS[appState.activeDeck[appState.selectedDeckSwapSlot]].name}.`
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
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding-top:4px;border-top:1px solid #eadbc3;">
            <button type="button" id="btn-open-card-detail" class="btn btn-secondary btn-sm" style="min-height:38px;">
              Details & Upgrade Preview
            </button>
            ${
              inspectedEntry.unlocked && upgradeReq
                ? `<button type="button" id="btn-upgrade-card" class="btn btn-primary btn-sm" style="min-height:38px;" ${canUp ? '' : 'disabled'}>
                    Upgrade (+10%) · ${upgradeReq.coinsNeeded} Coins
                  </button>`
                : ''
            }
          </div>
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
                    `<button type="button" class="filter-tab-btn ${appState.deckFilter === key ? 'active' : ''}" data-filter="${key}">${label}</button>`,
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
      ${appState.cardDetailOpen ? renderCardDetailModal(inspected) : ''}
    </main>
  `;

  bindLobbyNav();

  const performUpgrade = () => {
    const next = upgradeCard(appState.progression, appState.selectedInspectCard);
    if (next) {
      appState.progression = next;
      saveProgression(appState.progression);
      appState.meta = recordCardUpgradeInMeta(appState.meta);
      saveMeta();
      sound.playUpgrade();
      renderDeckScreen();
    }
  };

  document.getElementById('btn-deck-reset')!.addEventListener('click', () => {
    sound.playUiClick();
    appState.activeDeck = [...DEFAULT_DECK];
    saveDeck(appState.activeDeck);
    appState.selectedDeckSwapSlot = null;
    renderDeckScreen();
  });

  document.getElementById('btn-upgrade-card')?.addEventListener('click', performUpgrade);
  document.getElementById('btn-modal-upgrade-card')?.addEventListener('click', performUpgrade);

  document.getElementById('btn-open-card-detail')?.addEventListener('click', () => {
    sound.playUiClick();
    appState.cardDetailOpen = true;
    renderDeckScreen();
  });

  document.getElementById('btn-close-card-detail')?.addEventListener('click', () => {
    sound.playUiClick();
    appState.cardDetailOpen = false;
    renderDeckScreen();
  });

  document.getElementById('card-detail-backdrop')?.addEventListener('click', (ev) => {
    if (ev.target === ev.currentTarget) {
      appState.cardDetailOpen = false;
      renderDeckScreen();
    }
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick();
      appState.deckFilter = btn.dataset.filter as DeckFilter;
      renderDeckScreen();
    });
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-deck-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick();
      const idx = Number(btn.dataset.deckSlot);
      appState.selectedInspectCard = appState.activeDeck[idx];
      appState.selectedDeckSwapSlot = appState.selectedDeckSwapSlot === idx ? null : idx;
      renderDeckScreen();
    });
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-reserve-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick();
      const reserveId = btn.dataset.reserveId as CardId;
      appState.selectedInspectCard = reserveId;
      if (appState.selectedDeckSwapSlot !== null && appState.progression.collection[reserveId]?.unlocked) {
        appState.activeDeck[appState.selectedDeckSwapSlot] = reserveId;
        saveDeck(appState.activeDeck);
        appState.selectedDeckSwapSlot = null;
      }
      renderDeckScreen();
    });
  });
}
