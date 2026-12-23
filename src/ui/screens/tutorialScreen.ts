import {
  appRoot,
  bindLobbyNav,
  renderLobbyBottomNav,
  renderLobbyTopBar,
  sound,
} from '../state';
import { startBotMatch } from './matchScreen';

export function renderTutorialScreen(): void {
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
