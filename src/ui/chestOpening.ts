import { CARDS, RARITY_META, type CardRarity } from '../data/cards';
import type { ChestCardPull, ChestTierId, OpenChestResult } from '../data/chests';
import type { SoundEngine } from './audio';
import { getCardArtSvg, getCardBackSvg, getChestBaseSvg, getChestCracksSvg, getChestLidSvg } from './cardArt';

type ParticleKind = 'dust' | 'spark' | 'coin' | 'spine' | 'confetti';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  color: string;
  secondary?: string;
  kind: ParticleKind;
}

const MAX_PARTICLES = 140;

const TIER_INTENSITY: Record<ChestTierId, {
  dropShake: number;
  openShake: number;
  rayCount: number;
  rayOpacity: number;
  fountainCount: number;
  coinCount: number;
  spineCount: number;
  silenceMs: number;
  backdropAlpha: number;
  accent: string;
  glow: string;
}> = {
  wooden: {
    dropShake: 6,
    openShake: 9,
    rayCount: 8,
    rayOpacity: 0.42,
    fountainCount: 28,
    coinCount: 8,
    spineCount: 8,
    silenceMs: 260,
    backdropAlpha: 0.78,
    accent: '#F59E0B',
    glow: '#FDE047',
  },
  gold: {
    dropShake: 10,
    openShake: 15,
    rayCount: 12,
    rayOpacity: 0.65,
    fountainCount: 44,
    coinCount: 16,
    spineCount: 12,
    silenceMs: 360,
    backdropAlpha: 0.86,
    accent: '#FBBF24',
    glow: '#7DD3FC',
  },
  mythic: {
    dropShake: 15,
    openShake: 24,
    rayCount: 18,
    rayOpacity: 0.9,
    fountainCount: 68,
    coinCount: 22,
    spineCount: 18,
    silenceMs: 560,
    backdropAlpha: 0.95,
    accent: '#F43F5E',
    glow: '#FDE047',
  },
};

function getRarityVisuals(rarity: CardRarity): {
  primary: string;
  secondary: string;
  rayColor: string;
  durationMs: number;
} {
  switch (rarity) {
    case 'rare':
      return {
        primary: '#38BDF8',
        secondary: '#2563EB',
        rayColor: 'rgba(56, 189, 248, 0.58)',
        durationMs: 2500,
      };
    case 'epic':
      return {
        primary: '#A855F7',
        secondary: '#6D28D9',
        rayColor: 'rgba(168, 85, 247, 0.68)',
        durationMs: 4000,
      };
    case 'mythic':
      return {
        primary: '#F43F5E',
        secondary: '#FDE047',
        rayColor: 'rgba(251, 113, 133, 0.82)',
        durationMs: 7000,
      };
    default:
      return {
        primary: '#E2E8F0',
        secondary: '#94A3B8',
        rayColor: 'rgba(248, 250, 252, 0.25)',
        durationMs: 1500,
      };
  }
}

function buildRayBurstSvg(count: number, colorA: string, colorB: string): string {
  const rays: string[] = [];
  const cx = 200;
  const cy = 200;
  const radius = 210;
  const step = (Math.PI * 2) / count;
  const half = step * 0.24;
  for (let i = 0; i < count; i++) {
    const a = i * step;
    const x1 = cx + Math.cos(a - half) * radius;
    const y1 = cy + Math.sin(a - half) * radius;
    const x2 = cx + Math.cos(a + half) * radius;
    const y2 = cy + Math.sin(a + half) * radius;
    const fill = i % 2 === 0 ? colorA : colorB;
    rays.push(`<polygon points="${cx},${cy} ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}" fill="${fill}" />`);
  }
  return `<svg viewBox="0 0 400 400" class="chest-rays-svg" aria-hidden="true">${rays.join('')}</svg>`;
}

function buildLightningSvg(): string {
  return `
    <svg viewBox="0 0 360 640" class="chest-lightning-svg" preserveAspectRatio="none" aria-hidden="true">
      <path d="M58 0 L78 96 L48 164 L92 252 L62 318 L108 424" fill="none" stroke="#E9D5FF" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M58 0 L78 96 L48 164 L92 252 L62 318 L108 424" fill="none" stroke="#A855F7" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" opacity="0.55" />
      <path d="M304 0 L282 110 L312 184 L268 278 L296 346 L252 456" fill="none" stroke="#E9D5FF" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M304 0 L282 110 L312 184 L268 278 L296 346 L252 456" fill="none" stroke="#9333EA" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity="0.5" />
      <path d="M180 0 L166 78 L194 148 L174 226" fill="none" stroke="#F3E8FF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  `;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface ChestOpeningHandle {
  destroy: () => void;
}

export function launchChestOpening(
  result: OpenChestResult,
  sound: SoundEngine,
  onClose: () => void,
): ChestOpeningHandle {
  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const tier = result.chest.id;
  const tierCfg = TIER_INTENSITY[tier];

  let destroyed = false;
  let phase: 'intro' | 'charge' | 'exploding' | 'cards' | 'summary' = 'intro';
  let tapCount = 0;
  let cardIndex = 0;
  let canAdvanceCard = false;
  let activeCardFlipDone = false;
  let shakeAmp = 0;
  let shakeDecay = 0;
  let lastFrame = 0;
  let rafId: number | null = null;
  let width = 360;
  let height = 640;
  let cardTimers: number[] = [];
  const allTimers = new Set<number>();
  const particles: Particle[] = [];

  const root = document.createElement('div');
  root.id = 'chest-opening-overlay';
  root.className = `co-overlay co-tier-${tier}${prefersReduced ? ' co-reduced' : ''}`;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', `${result.chest.name} öffnen`);

  root.innerHTML = `
    <div class="co-backdrop" style="background: rgba(12, 6, 3, ${tierCfg.backdropAlpha});"></div>
    <div class="co-blackout" id="co-blackout"></div>
    <div class="co-aura" id="co-aura"></div>
    <div class="co-rays" id="co-rays">${buildRayBurstSvg(tierCfg.rayCount, tierCfg.accent, tierCfg.glow)}</div>
    <div class="co-lightning" id="co-lightning">${buildLightningSvg()}</div>
    <canvas class="co-canvas" id="co-canvas"></canvas>

    <div class="co-shake-stage" id="co-shake-stage">
      <div class="co-topbar">
        <div class="co-meta">
          <span class="co-chest-name">${escapeHtml(result.chest.name)}</span>
          <span class="co-progress mono-num" id="co-progress"></span>
        </div>
        <button type="button" class="co-skip-btn" id="co-skip-btn">Überspringen</button>
      </div>

      <div class="co-center">
        <!-- Chest stage (intro / charge / explosion) -->
        <div class="co-chest-stage" id="co-chest-stage">
          <div class="co-chest-glow" id="co-chest-glow" style="--glow-color: ${tierCfg.glow}; --accent-color: ${tierCfg.accent};"></div>
          <button type="button" class="co-chest-btn" id="co-chest-btn" aria-label="Auf die Truhe tippen">
            <span class="co-chest-inner" id="co-chest-inner">
              <span class="co-chest-base" id="co-chest-base">${getChestBaseSvg(tier, false, 'co-chest-svg')}</span>
              <span class="co-chest-cracks" id="co-chest-cracks"></span>
              <span class="co-chest-lid" id="co-chest-lid">${getChestLidSvg(tier, 'co-chest-svg')}</span>
            </span>
          </button>
          <div class="co-tap-prompt" id="co-tap-prompt"></div>
          <div class="co-tap-dots" id="co-tap-dots" aria-hidden="true">
            <span class="co-dot"></span>
            <span class="co-dot"></span>
            <span class="co-dot"></span>
          </div>
        </div>

        <!-- Single card reveal stage -->
        <div class="co-card-stage hidden" id="co-card-stage">
          <div class="co-mythic-banner" id="co-mythic-banner">MYTHIC!</div>
          <div class="co-card-orbit" id="co-card-orbit">
            <div class="co-card-3d" id="co-card-3d">
              <div class="co-card-face co-card-back" id="co-card-back">
                ${getCardBackSvg()}
              </div>
              <div class="co-card-face co-card-front" id="co-card-front"></div>
            </div>
          </div>
          <div class="co-card-info" id="co-card-info"></div>
          <div class="co-card-hint" id="co-card-hint">Tippen für nächste Karte</div>
        </div>

        <!-- Finale summary stage -->
        <div class="co-summary-stage hidden" id="co-summary-stage">
          <div class="co-summary-chest">${getChestBaseSvg(tier, true, 'co-summary-chest-svg')}</div>
          <h2 class="co-summary-title">${escapeHtml(result.chest.name)} geöffnet!</h2>
          <div class="co-summary-grid" id="co-summary-grid"></div>
          <button type="button" class="btn btn-battle co-collect-btn" id="co-collect-btn">
            Sammeln & Weiter
          </button>
        </div>
      </div>
    </div>

    <div class="co-flash" id="co-flash"></div>
  `;

  document.body.appendChild(root);

  const canvas = root.querySelector('#co-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  const shakeStage = root.querySelector('#co-shake-stage') as HTMLElement;
  const blackoutEl = root.querySelector('#co-blackout') as HTMLElement;
  const auraEl = root.querySelector('#co-aura') as HTMLElement;
  const raysEl = root.querySelector('#co-rays') as HTMLElement;
  const lightningEl = root.querySelector('#co-lightning') as HTMLElement;
  const flashEl = root.querySelector('#co-flash') as HTMLElement;
  const progressEl = root.querySelector('#co-progress') as HTMLElement;
  const skipBtn = root.querySelector('#co-skip-btn') as HTMLButtonElement;

  const chestStage = root.querySelector('#co-chest-stage') as HTMLElement;
  const chestGlow = root.querySelector('#co-chest-glow') as HTMLElement;
  const chestBtn = root.querySelector('#co-chest-btn') as HTMLButtonElement;
  const chestInner = root.querySelector('#co-chest-inner') as HTMLElement;
  const chestBase = root.querySelector('#co-chest-base') as HTMLElement;
  const chestCracks = root.querySelector('#co-chest-cracks') as HTMLElement;
  const chestLid = root.querySelector('#co-chest-lid') as HTMLElement;
  const tapPrompt = root.querySelector('#co-tap-prompt') as HTMLElement;
  const tapDots = root.querySelectorAll<HTMLElement>('.co-dot');

  const cardStage = root.querySelector('#co-card-stage') as HTMLElement;
  const mythicBanner = root.querySelector('#co-mythic-banner') as HTMLElement;
  const cardOrbit = root.querySelector('#co-card-orbit') as HTMLElement;
  const card3d = root.querySelector('#co-card-3d') as HTMLElement;
  const cardBack = root.querySelector('#co-card-back') as HTMLElement;
  const cardFront = root.querySelector('#co-card-front') as HTMLElement;
  const cardInfo = root.querySelector('#co-card-info') as HTMLElement;
  const cardHint = root.querySelector('#co-card-hint') as HTMLElement;

  const summaryStage = root.querySelector('#co-summary-stage') as HTMLElement;
  const summaryGrid = root.querySelector('#co-summary-grid') as HTMLElement;
  const collectBtn = root.querySelector('#co-collect-btn') as HTMLButtonElement;

  function schedule(fn: () => void, ms: number, trackAsCard = false): number {
    const id = window.setTimeout(() => {
      allTimers.delete(id);
      if (destroyed) return;
      fn();
    }, ms);
    allTimers.add(id);
    if (trackAsCard) cardTimers.push(id);
    return id;
  }

  function clearCardTimers(): void {
    for (const id of cardTimers) {
      window.clearTimeout(id);
      allTimers.delete(id);
    }
    cardTimers = [];
  }

  function resizeCanvas(): void {
    const rect = root.getBoundingClientRect();
    width = Math.max(200, rect.width || window.innerWidth);
    height = Math.max(300, rect.height || window.innerHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function triggerShake(amplitude: number, durationMs = 360): void {
    if (prefersReduced) return;
    shakeAmp = Math.max(shakeAmp, amplitude);
    shakeDecay = amplitude / Math.max(0.08, durationMs / 1000);
  }

  function triggerSingleFlash(opacity = 0.85, color = '#FFFFFF', durationMs = 380): void {
    if (prefersReduced) return;
    flashEl.style.background = color;
    flashEl.style.transition = 'none';
    flashEl.style.opacity = String(opacity);
    // Force layout once for smooth fade-out without any rapid blinking
    void flashEl.offsetWidth;
    flashEl.style.transition = `opacity ${durationMs}ms ease-out`;
    flashEl.style.opacity = '0';
  }

  function pushParticle(p: Particle): void {
    if (particles.length >= MAX_PARTICLES) {
      particles.shift();
    }
    particles.push(p);
  }

  function getChestCenter(): { x: number; y: number } {
    return { x: width * 0.5, y: height * 0.5 };
  }

  function spawnDust(count: number): void {
    if (prefersReduced) return;
    const { x, y } = getChestCenter();
    for (let i = 0; i < count; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      pushParticle({
        x: x + dir * (18 + Math.random() * 44),
        y: y + 52 + (Math.random() - 0.5) * 14,
        vx: dir * (70 + Math.random() * 140),
        vy: -25 - Math.random() * 65,
        size: 10 + Math.random() * 16,
        rotation: 0,
        vRot: 0,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
        gravity: 30,
        drag: 0.94,
        color: tier === 'mythic' ? 'rgba(251, 113, 133, 0.55)' : 'rgba(235, 200, 140, 0.65)',
        kind: 'dust',
      });
    }
  }

  function spawnSparks(count: number, colorA: string, colorB: string, speed = 260, originYOffset = 0): void {
    if (prefersReduced) return;
    const { x, y } = getChestCenter();
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.85);
      pushParticle({
        x,
        y: y + originYOffset,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 60,
        size: 3 + Math.random() * 4.5,
        rotation: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 8,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.55,
        gravity: 220,
        drag: 0.96,
        color: i % 2 === 0 ? colorA : colorB,
        kind: 'spark',
      });
    }
  }

  function spawnExplosionFountain(): void {
    if (prefersReduced) return;
    const { x, y } = getChestCenter();
    spawnSparks(tierCfg.fountainCount, tierCfg.accent, tierCfg.glow, tier === 'mythic' ? 420 : 320, -10);

    // Coins fountain
    for (let i = 0; i < tierCfg.coinCount; i++) {
      const spread = (Math.random() - 0.5) * 2.1;
      const spd = 220 + Math.random() * 260;
      pushParticle({
        x,
        y: y - 10,
        vx: Math.sin(spread) * spd,
        vy: -Math.cos(spread) * spd - 90,
        size: 8 + Math.random() * 4,
        rotation: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 14,
        life: 0,
        maxLife: 1.0 + Math.random() * 0.5,
        gravity: 640,
        drag: 0.99,
        color: '#F59E0B',
        secondary: '#FEF08A',
        kind: 'coin',
      });
    }

    // Cactus spines fountain
    for (let i = 0; i < tierCfg.spineCount; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const spd = 240 + Math.random() * 280;
      pushParticle({
        x,
        y: y - 12,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 40,
        size: 10 + Math.random() * 7,
        rotation: angle,
        vRot: (Math.random() - 0.5) * 11,
        life: 0,
        maxLife: 0.85 + Math.random() * 0.45,
        gravity: 520,
        drag: 0.985,
        color: i % 3 === 0 ? '#84CC16' : '#22C55E',
        secondary: '#14532D',
        kind: 'spine',
      });
    }
  }

  function spawnConfetti(count: number): void {
    if (prefersReduced) return;
    const palette = ['#F59E0B', '#F43F5E', '#38BDF8', '#A855F7', '#22C55E', '#FDE047'];
    for (let i = 0; i < count; i++) {
      pushParticle({
        x: Math.random() * width,
        y: -14 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 130,
        vy: 110 + Math.random() * 180,
        size: 6 + Math.random() * 6,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
        life: 0,
        maxLife: 2.2 + Math.random() * 1.4,
        gravity: 120,
        drag: 0.992,
        color: palette[i % palette.length],
        kind: 'confetti',
      });
    }
  }

  function tickParticles(dt: number): void {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;

      const t = p.life / p.maxLife;
      const alpha = t < 0.7 ? 1 : (1 - t) / 0.3;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      if (p.kind === 'dust') {
        const s = p.size * (0.7 + t * 1.2);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, s, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'spark') {
        const s = p.size * (1 - t * 0.45);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.6);
        ctx.lineTo(s * 0.45, -s * 0.45);
        ctx.lineTo(s * 1.6, 0);
        ctx.lineTo(s * 0.45, s * 0.45);
        ctx.lineTo(0, s * 1.6);
        ctx.lineTo(-s * 0.45, s * 0.45);
        ctx.lineTo(-s * 1.6, 0);
        ctx.lineTo(-s * 0.45, -s * 0.45);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'coin') {
        const rx = Math.max(1.5, Math.abs(Math.cos(p.rotation * 1.8)) * p.size);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, p.size, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (rx > p.size * 0.45) {
          ctx.fillStyle = p.secondary ?? '#FEF08A';
          ctx.beginPath();
          ctx.ellipse(-rx * 0.2, -p.size * 0.15, rx * 0.4, p.size * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'spine') {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.secondary ?? '#14532D';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.size, 0);
        ctx.lineTo(-p.size * 0.55, -p.size * 0.28);
        ctx.lineTo(-p.size * 0.35, 0);
        ctx.lineTo(-p.size * 0.55, p.size * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'confetti') {
        const h = p.size * (0.45 + 0.55 * Math.abs(Math.cos(p.rotation)));
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.55, -h * 0.5, p.size * 1.1, h);
      }

      ctx.restore();
    }
  }

  function frame(now: number): void {
    if (destroyed) return;
    const rawDt = (now - lastFrame) / 1000;
    lastFrame = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (shakeAmp > 0.2 && !prefersReduced) {
      const ox = (Math.random() - 0.5) * 2 * shakeAmp;
      const oy = (Math.random() - 0.5) * 2 * shakeAmp;
      shakeStage.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0)`;
      shakeAmp = Math.max(0, shakeAmp - shakeDecay * dt);
    } else if (shakeStage.style.transform) {
      shakeStage.style.transform = '';
      shakeAmp = 0;
    }

    tickParticles(dt);
    rafId = requestAnimationFrame(frame);
  }

  function updateTapUi(): void {
    const rem = Math.max(0, 3 - tapCount);
    if (tapCount === 0) {
      tapPrompt.textContent = 'Tippe 3× auf die Truhe!';
    } else if (rem === 2) {
      tapPrompt.textContent = 'Noch 2×!';
    } else if (rem === 1) {
      tapPrompt.textContent = 'Letzter Tipp!';
    } else {
      tapPrompt.textContent = '';
    }
    tapDots.forEach((dot, i) => {
      dot.classList.toggle('active', i < tapCount);
    });
  }

  // Phase 1: Drop-in entrance
  function startIntro(): void {
    phase = 'intro';
    progressEl.textContent = `${result.pulls.length} Karten`;
    chestBtn.disabled = true;
    tapPrompt.textContent = '';
    if (prefersReduced) {
      chestInner.classList.add('co-drop-reduced');
      schedule(() => {
        phase = 'charge';
        chestBtn.disabled = false;
        updateTapUi();
      }, 240);
      return;
    }
    chestInner.classList.add('co-drop-in');
    schedule(() => {
      sound.playChestDrop(tier);
      spawnDust(tier === 'mythic' ? 22 : tier === 'gold' ? 16 : 12);
      triggerShake(tierCfg.dropShake, 320);
      phase = 'charge';
      chestBtn.disabled = false;
      updateTapUi();
    }, 460);
  }

  // Phase 2: 3-tap charge
  function handleChestTap(): void {
    if (phase !== 'charge' || destroyed) return;
    tapCount += 1;
    sound.playChestTap(tapCount, tier);
    updateTapUi();

    const clampedLevel = Math.min(3, Math.max(1, tapCount)) as 1 | 2 | 3;
    chestCracks.innerHTML = getChestCracksSvg(tier, clampedLevel, 'co-cracks-svg');
    chestGlow.style.opacity = String(0.28 + tapCount * 0.24);
    chestGlow.style.transform = `scale(${0.8 + tapCount * 0.28})`;

    // Re-trigger tap wobble CSS animation
    chestInner.classList.remove('co-drop-in', 'co-wobble-1', 'co-wobble-2', 'co-wobble-3');
    void chestInner.offsetWidth;
    chestInner.classList.add(`co-wobble-${clampedLevel}`);

    if (!prefersReduced) {
      triggerShake(2.5 + tapCount * (tier === 'mythic' ? 4.2 : 2.6), 240);
      spawnSparks(6 + tapCount * 5, tierCfg.accent, tierCfg.glow, 170 + tapCount * 45, 0);
    }

    if (tapCount >= 3) {
      chestBtn.disabled = true;
      startExplosion();
    }
  }

  // Phase 3: Silence/slow-mo anticipation -> explosion + lid launch
  function startExplosion(): void {
    phase = 'exploding';
    tapPrompt.textContent = '';

    if (prefersReduced) {
      chestBase.innerHTML = getChestBaseSvg(tier, true, 'co-chest-svg');
      chestLid.classList.add('co-lid-fade');
      chestCracks.innerHTML = '';
      sound.playChestOpen(tier);
      schedule(() => {
        chestStage.classList.add('hidden');
        startCardsPhase();
      }, 420);
      return;
    }

    // Brief dramatic silence & squash anticipation
    chestInner.classList.remove('co-wobble-1', 'co-wobble-2', 'co-wobble-3');
    chestInner.classList.add('co-anticipate');
    sound.playChestChargeHum(tier, tierCfg.silenceMs / 1000);

    schedule(() => {
      // Explosion!
      chestInner.classList.remove('co-anticipate');
      chestBase.innerHTML = getChestBaseSvg(tier, true, 'co-chest-svg');
      chestCracks.innerHTML = '';
      chestLid.classList.add(tier === 'mythic' ? 'co-lid-fly-mythic' : 'co-lid-fly');
      raysEl.style.opacity = String(tierCfg.rayOpacity);
      raysEl.classList.add('co-rays-spin');
      chestGlow.style.opacity = '1';
      chestGlow.style.transform = `scale(${tier === 'mythic' ? 2.6 : tier === 'gold' ? 2.0 : 1.5})`;

      // Play tier-specific open sound WITHOUT firing first card reveal sound yet
      sound.playChestOpen(tier);
      triggerSingleFlash(tier === 'mythic' ? 0.92 : tier === 'gold' ? 0.72 : 0.45, '#FFFFFF', tier === 'mythic' ? 520 : 340);
      triggerShake(tierCfg.openShake, tier === 'mythic' ? 620 : 420);
      spawnExplosionFountain();

      const afterExplosionMs = tier === 'mythic' ? 1150 : tier === 'gold' ? 900 : 760;
      schedule(() => {
        chestStage.classList.add('hidden');
        raysEl.style.opacity = '0';
        startCardsPhase();
      }, afterExplosionMs);
    }, tierCfg.silenceMs);
  }

  function renderCardFrontHtml(pull: ChestCardPull): string {
    const card = CARDS[pull.cardId];
    const meta = RARITY_META[pull.rarity];
    return `
      <div class="co-card-front-inner" style="border-color:${meta.color};background:${meta.bgTint};">
        <span class="co-card-rarity" style="color:${meta.color};">${meta.label.toUpperCase()}</span>
        <div class="co-card-art">${getCardArtSvg(pull.cardId)}</div>
        <strong class="co-card-name">${escapeHtml(card.name)}</strong>
        <span class="co-card-status" style="color:${pull.isNewUnlock ? '#15803d' : '#1d4ed8'};">
          ${pull.isNewUnlock ? 'NEUE KARTE!' : `+1 Kopie · Lv.${pull.levelAfter}`}
        </span>
      </div>
    `;
  }

  function resetCardVisuals(): void {
    clearCardTimers();
    canAdvanceCard = false;
    activeCardFlipDone = false;
    blackoutEl.classList.remove('active', 'co-heartbeat');
    auraEl.classList.remove('active');
    auraEl.style.opacity = '0';
    auraEl.style.background = '';
    raysEl.style.opacity = '0';
    raysEl.classList.remove('co-rays-spin', 'co-rays-fast');
    lightningEl.classList.remove('active');
    mythicBanner.classList.remove('active');
    cardOrbit.className = 'co-card-orbit';
    card3d.classList.remove('is-flipped', 'is-charging-rare', 'is-charging-epic', 'is-charging-mythic', 'is-revealed');
    cardInfo.innerHTML = '';
    cardInfo.classList.remove('visible');
    cardHint.classList.remove('visible');
    cardBack.style.boxShadow = '';
  }

  function revealCardFlip(pull: ChestCardPull, visual: ReturnType<typeof getRarityVisuals>): void {
    if (activeCardFlipDone) return;
    activeCardFlipDone = true;
    const card = CARDS[pull.cardId];
    const meta = RARITY_META[pull.rarity];

    sound.playCardFlip(pull.rarity);
    card3d.classList.remove('is-charging-rare', 'is-charging-epic', 'is-charging-mythic');
    card3d.classList.add('is-flipped', 'is-revealed');

    // Play the rarity reveal sound right as the card flips face-up
    schedule(() => {
      sound.playCardReveal(pull.rarity);
      if (pull.rarity === 'common') {
        spawnSparks(12, '#FFFFFF', '#CBD5E1', 180, -10);
      } else if (pull.rarity === 'rare') {
        spawnSparks(26, visual.primary, '#BAE6FD', 260, -10);
        triggerShake(5, 220);
      } else if (pull.rarity === 'epic') {
        spawnSparks(40, visual.primary, '#E9D5FF', 340, -10);
        triggerShake(12, 360);
      } else if (pull.rarity === 'mythic') {
        spawnSparks(58, '#FDE047', '#F43F5E', 400, -10);
        triggerShake(16, 480);
      }
      cardInfo.innerHTML = `
        <span class="co-info-badge" style="background:${meta.color};">${meta.label.toUpperCase()}</span>
        <span class="co-info-desc">${escapeHtml(card.description)}</span>
      `;
      cardInfo.classList.add('visible');
      cardHint.textContent = cardIndex + 1 < result.pulls.length ? 'Tippen für nächste Karte' : 'Tippen für Übersicht';
      cardHint.classList.add('visible');
      canAdvanceCard = true;
    }, prefersReduced ? 60 : 180, true);
  }

  function showCard(idx: number): void {
    if (idx >= result.pulls.length) {
      showSummary();
      return;
    }
    phase = 'cards';
    cardIndex = idx;
    resetCardVisuals();

    const pull = result.pulls[idx];
    const visual = getRarityVisuals(pull.rarity);
    progressEl.textContent = `Karte ${idx + 1} / ${result.pulls.length}`;
    cardStage.classList.remove('hidden');
    cardFront.innerHTML = renderCardFrontHtml(pull);

    // Update ray colors to match this card's rarity
    raysEl.innerHTML = buildRayBurstSvg(
      pull.rarity === 'mythic' ? 20 : pull.rarity === 'epic' ? 14 : pull.rarity === 'rare' ? 10 : 8,
      visual.primary,
      visual.secondary,
    );

    if (prefersReduced) {
      const reducedHold = pull.rarity === 'mythic' ? 1200 : pull.rarity === 'epic' ? 850 : pull.rarity === 'rare' ? 680 : 520;
      schedule(() => revealCardFlip(pull, visual), 180, true);
      schedule(() => {
        if (phase === 'cards' && cardIndex === idx) showCard(idx + 1);
      }, reducedHold + 400, true);
      return;
    }

    if (pull.rarity === 'common') {
      // ~1.5 s total
      cardOrbit.classList.add('co-orbit-common');
      schedule(() => {
        revealCardFlip(pull, visual);
      }, 600, true);
      schedule(() => {
        if (phase === 'cards' && cardIndex === idx) showCard(idx + 1);
      }, 1500, true);
    } else if (pull.rarity === 'rare') {
      // ~2.5 s total — blue rays
      cardOrbit.classList.add('co-orbit-rare');
      schedule(() => {
        card3d.classList.add('is-charging-rare');
        raysEl.style.opacity = '0.58';
        raysEl.classList.add('co-rays-spin');
        spawnSparks(14, '#38BDF8', '#2563EB', 200, 0);
      }, 620, true);
      schedule(() => {
        revealCardFlip(pull, visual);
      }, 950, true);
      schedule(() => {
        if (phase === 'cards' && cardIndex === idx) showCard(idx + 1);
      }, 2500, true);
    } else if (pull.rarity === 'epic') {
      // ~4.0 s total — purple lightning arcs & screenshake
      cardOrbit.classList.add('co-orbit-epic');
      schedule(() => {
        card3d.classList.add('is-charging-epic');
        raysEl.style.opacity = '0.7';
        raysEl.classList.add('co-rays-spin');
        lightningEl.classList.add('active');
        sound.playEpicBolt();
        triggerShake(11, 450);
        spawnSparks(22, '#A855F7', '#E9D5FF', 250, 0);
      }, 880, true);
      schedule(() => {
        sound.playEpicBolt();
        triggerShake(14, 420);
        spawnSparks(20, '#C084FC', '#FFFFFF', 270, 0);
      }, 1420, true);
      schedule(() => {
        lightningEl.classList.remove('active');
        revealCardFlip(pull, visual);
      }, 1850, true);
      schedule(() => {
        if (phase === 'cards' && cardIndex === idx) showCard(idx + 1);
      }, 4000, true);
    } else {
      // Mythic: ~7.0 s total — blackout, heartbeat, slow color reveal, giant explosion, rotating rays, big title, fanfare
      cardOrbit.classList.add('co-orbit-mythic');
      blackoutEl.classList.add('active');

      // 3 slow heartbeats in darkness
      schedule(() => {
        blackoutEl.classList.add('co-heartbeat');
        sound.playHeartbeat(0.9);
      }, 550, true);
      schedule(() => {
        sound.playHeartbeat(1.1);
      }, 1250, true);
      schedule(() => {
        sound.playHeartbeat(1.3);
      }, 1950, true);

      // Slow color reveal creeping in from dark
      schedule(() => {
        blackoutEl.classList.remove('co-heartbeat');
        sound.playMythicBuild(1.4);
        auraEl.style.background =
          'radial-gradient(circle at 50% 46%, rgba(244,63,94,0.85) 0%, rgba(251,191,36,0.38) 38%, rgba(15,2,10,0) 72%)';
        auraEl.classList.add('active');
        auraEl.style.opacity = '1';
        card3d.classList.add('is-charging-mythic');
        cardBack.style.boxShadow = '0 0 38px rgba(244,63,94,0.9), 0 0 70px rgba(253,224,71,0.55)';
      }, 2400, true);

      // Huge explosion, rotating rays, big MYTHIC! text, fanfare
      schedule(() => {
        triggerSingleFlash(0.95, '#FFFBEB', 620);
        triggerShake(24, 720);
        raysEl.style.opacity = '0.96';
        raysEl.classList.add('co-rays-fast');
        mythicBanner.classList.add('active');
        sound.playMythicFanfare();
        spawnExplosionFountain();
      }, 3800, true);

      // Majestic 3D flip (fires playCardReveal('mythic'))
      schedule(() => {
        revealCardFlip(pull, visual);
      }, 4450, true);

      // Extra golden shimmer hold until ~7s
      schedule(() => {
        spawnSparks(28, '#FDE047', '#FB7185', 260, -20);
      }, 5400, true);

      schedule(() => {
        if (phase === 'cards' && cardIndex === idx) showCard(idx + 1);
      }, 7000, true);
    }
  }

  function startCardsPhase(): void {
    showCard(0);
  }

  // Phase 5: Finale summary grid + confetti
  function showSummary(): void {
    if (phase === 'summary') return;
    resetCardVisuals();
    sound.stopChestAudio();
    phase = 'summary';

    chestStage.classList.add('hidden');
    cardStage.classList.add('hidden');
    summaryStage.classList.remove('hidden');
    progressEl.textContent = 'Fertig!';
    skipBtn.textContent = 'Schließen';

    summaryGrid.innerHTML = result.pulls
      .map((p, idx) => {
        const meta = RARITY_META[p.rarity];
        const delayMs = prefersReduced ? 0 : idx * 110;
        return `
          <div class="co-summary-card${prefersReduced ? ' shown' : ''}" style="border-color:${meta.color};animation-delay:${delayMs}ms;">
            ${getCardArtSvg(p.cardId)}
            <span class="co-summary-card-name">${escapeHtml(CARDS[p.cardId].name)}</span>
            <span class="co-summary-card-tag" style="color:${p.isNewUnlock ? '#15803d' : meta.color};">
              ${p.isNewUnlock ? 'NEW!' : '+1'}
            </span>
          </div>
        `;
      })
      .join('');

    if (!prefersReduced) {
      sound.playConfettiPop();
      spawnConfetti(tier === 'mythic' ? 75 : tier === 'gold' ? 52 : 34);
      schedule(() => spawnConfetti(tier === 'mythic' ? 40 : 22), 550);
    }
  }

  function handleSkip(): void {
    if (destroyed) return;
    sound.stopChestAudio();
    if (phase === 'summary') {
      destroy();
    } else {
      showSummary();
    }
  }

  function handleCardStageClick(): void {
    if (phase !== 'cards' || destroyed) return;
    if (canAdvanceCard) {
      sound.playUiClick();
      showCard(cardIndex + 1);
    } else if (!activeCardFlipDone) {
      // Allow impatient players to fast-forward the current card straight to flip
      const pull = result.pulls[cardIndex];
      const visual = getRarityVisuals(pull.rarity);
      clearCardTimers();
      sound.stopChestAudio();
      blackoutEl.classList.remove('co-heartbeat');
      lightningEl.classList.remove('active');
      if (pull.rarity === 'mythic' && !prefersReduced) {
        auraEl.style.background =
          'radial-gradient(circle at 50% 46%, rgba(244,63,94,0.85) 0%, rgba(251,191,36,0.38) 38%, rgba(15,2,10,0) 72%)';
        auraEl.classList.add('active');
        auraEl.style.opacity = '1';
        raysEl.style.opacity = '0.9';
        raysEl.classList.add('co-rays-fast');
        mythicBanner.classList.add('active');
      } else if (pull.rarity === 'epic' || pull.rarity === 'rare') {
        raysEl.style.opacity = pull.rarity === 'epic' ? '0.68' : '0.58';
        raysEl.classList.add('co-rays-spin');
      }
      revealCardFlip(pull, visual);
      schedule(() => {
        if (phase === 'cards' && cardIndex < result.pulls.length) showCard(cardIndex + 1);
      }, 1600, true);
    }
  }

  function handleKeyDown(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      handleSkip();
    }
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    for (const id of allTimers) {
      window.clearTimeout(id);
    }
    allTimers.clear();
    cardTimers = [];
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    sound.stopChestAudio();
    window.removeEventListener('resize', resizeCanvas);
    window.removeEventListener('keydown', handleKeyDown);
    root.remove();
    onClose();
  }

  chestBtn.addEventListener('click', handleChestTap);
  cardStage.addEventListener('click', handleCardStageClick);
  skipBtn.addEventListener('click', handleSkip);
  collectBtn.addEventListener('click', () => {
    sound.playUiClick();
    destroy();
  });
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('keydown', handleKeyDown);

  resizeCanvas();
  lastFrame = performance.now();
  rafId = requestAnimationFrame(frame);
  startIntro();

  return { destroy };
}
