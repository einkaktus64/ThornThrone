import { ALL_CARDS } from '../../data/cards';
import {
  CHEST_LIST,
  MYTHIC_VAULT_PITY_THRESHOLD,
  getUnlockedCount,
  openChest,
  type ChestTierId,
} from '../../data/chests';
import { recordChestOpenedInMeta } from '../../data/meta';
import { getChestSvg, getCoinSvg } from '../cardArt';
import { launchChestOpening } from '../chestOpening';
import {
  appRoot,
  appState,
  bindLobbyNav,
  renderLobbyBottomNav,
  renderLobbyTopBar,
  saveMeta,
  sound,
} from '../state';
import { saveProgression } from '../storage';

export function renderShopScreen(): void {
  const pityRemaining = Math.max(1, MYTHIC_VAULT_PITY_THRESHOLD - appState.progression.vaultOpensWithoutMythic);
  const unlockedTotal = getUnlockedCount(appState.progression);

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
              Win matches (+40 to +90 Coins), claim daily quests, and unlock rare Mythic cards.
            </div>
          </div>
          <div class="coin-readout mono-num" style="font-size:1.15rem;color:#92400e;">
            ${getCoinSvg()}
            <span>${appState.progression.coins}</span>
          </div>
        </section>

        ${CHEST_LIST.map((chest) => {
          const canAfford = appState.progression.coins >= chest.coinCost;
          const missing = Math.max(0, chest.coinCost - appState.progression.coins);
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
    </main>
  `;

  bindLobbyNav();

  appRoot.querySelectorAll<HTMLButtonElement>('[data-buy-chest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (appState.activeChestOverlay) return;
      const tier = btn.dataset.buyChest as ChestTierId;
      const res = openChest(appState.progression, tier);
      if (!res) return;
      appState.progression = res.nextState;
      saveProgression(appState.progression);
      appState.meta = recordChestOpenedInMeta(appState.meta);
      saveMeta();
      // Update shop balance / pity counter once in the background; overlay runs independently
      renderShopScreen();
      appState.activeChestOverlay = launchChestOpening(res, sound, () => {
        appState.activeChestOverlay = null;
      });
    });
  });
}
