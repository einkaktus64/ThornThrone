import { getArenaById } from '../../data/meta';
import { getCoinSvg } from '../cardArt';
import { appRoot, appState, escapeHtml, formatTime, sound } from '../state';

function formatMatchAge(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function openStatsModal(): void {
  closeStatsModal();
  const shell = appRoot.querySelector('.shell-frame');
  if (!shell) return;

  const { stats, history } = appState.meta;
  const winRate = stats.totalMatches > 0 ? Math.round((stats.wins / stats.totalMatches) * 100) : 0;

  const backdrop = document.createElement('div');
  backdrop.id = 'stats-modal-backdrop';
  backdrop.className = 'modal-backdrop modal-fade-in';
  backdrop.innerHTML = `
    <div class="modal-card stats-modal-card" role="dialog" aria-modal="true" aria-label="Battle statistics and match history">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <h2 style="margin:0;font-size:1.25rem;">Stats & Match History</h2>
        <button type="button" id="btn-close-stats" class="btn btn-secondary btn-sm" style="min-height:36px;">Close</button>
      </div>

      <div class="stat-grid mono-num">
        <div class="stat-tile">
          <span class="stat-label">Trophies</span>
          <strong class="stat-val" style="color:#1d4ed8;">🏆 ${appState.meta.trophies} (${appState.meta.bestTrophies})</strong>
        </div>
        <div class="stat-tile">
          <span class="stat-label">Win Rate</span>
          <strong class="stat-val" style="color:#1d4ed8;">${winRate}%</strong>
        </div>
        <div class="stat-tile">
          <span class="stat-label">W / L / D</span>
          <strong class="stat-val">${stats.wins}/${stats.losses}/${stats.draws}</strong>
        </div>
        <div class="stat-tile">
          <span class="stat-label">Streak</span>
          <strong class="stat-val" style="color:#b45309;">${stats.currentStreak} (Best ${stats.bestStreak})</strong>
        </div>
        <div class="stat-tile">
          <span class="stat-label">Crowns</span>
          <strong class="stat-val">${stats.totalCrowns}</strong>
        </div>
        <div class="stat-tile">
          <span class="stat-label">Chests</span>
          <strong class="stat-val">${stats.chestsOpened}</strong>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.8rem;font-weight:700;color:var(--muted-ink);">
        <span>Recent Matches (${history.length})</span>
        <span class="coin-readout mono-num" style="font-size:0.82rem;color:#92400e;">
          ${getCoinSvg()}
          <span>${stats.totalCoinsEarned} earned</span>
        </span>
      </div>

      <div class="history-list">
        ${
          history.length === 0
            ? `<div class="history-empty">No battles recorded yet. Fight a match to start your record!</div>`
            : history
                .map((h) => {
                  const arena = getArenaById(h.arenaId);
                  const badgeText = h.outcome === 'win' ? 'WIN' : h.outcome === 'loss' ? 'LOSS' : 'DRAW';
                  const modeLabel = h.mode === 'mp' ? '1v1 Online' : `Bot${h.difficulty ? ` · ${h.difficulty}` : ''}`;
                  const tDelta = h.trophyDelta ?? 0;
                  const tDeltaStr = `${tDelta >= 0 ? '+' : ''}${tDelta}🏆`;
                  return `
                    <div class="history-row outcome-${h.outcome}">
                      <span class="history-badge">${badgeText}</span>
                      <div style="min-width:0;text-align:left;">
                        <div style="font-size:0.82rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                          vs ${escapeHtml(h.opponentName)}
                        </div>
                        <div style="font-size:0.7rem;color:var(--muted-ink);">
                          ${modeLabel} · ${arena.name} · ${formatMatchAge(h.timestamp)}
                        </div>
                      </div>
                      <div class="mono-num" style="text-align:right;font-size:0.78rem;font-weight:700;white-space:nowrap;">
                        <div>${h.crowns} - ${h.opponentCrowns} 👑</div>
                        <div style="font-size:0.68rem;color:#92400e;">+${h.coinsEarned} · <span style="color:${tDelta >= 0 ? '#1d4ed8' : '#b91c1c'};">${tDeltaStr}</span> · ${formatTime(h.durationSec)}</div>
                      </div>
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    </div>
  `;

  shell.appendChild(backdrop);

  const closeBtn = backdrop.querySelector<HTMLButtonElement>('#btn-close-stats');
  closeBtn?.addEventListener('click', () => {
    sound.playUiClick();
    closeStatsModal();
  });

  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) {
      closeStatsModal();
    }
  });
}

export function closeStatsModal(): void {
  document.getElementById('stats-modal-backdrop')?.remove();
}
