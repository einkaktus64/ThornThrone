import type { CardId } from '../data/cards';
import type { TeamId } from '../sim/types';

export type EffectParticleKind = 'dot' | 'ring' | 'debris' | 'spine' | 'spark' | 'smoke';

export interface Particle {
  active: boolean;
  kind: EffectParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  endSize: number;
  rotation: number;
  vRot: number;
  color: string;
  secondary?: string;
  gravity: number;
  drag: number;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
  scale: number;
}

export interface DeathGhost {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  color: string;
  team: TeamId;
  cardId: CardId;
  life: number;
  maxLife: number;
  dir: number;
}

export interface FlyingCrown {
  active: boolean;
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  endX: number;
  endY: number;
  life: number;
  maxLife: number;
  color: string;
}

const MAX_PARTICLES = 256;
const MAX_TEXTS = 48;
const MAX_GHOSTS = 24;
const MAX_CROWNS = 6;

export class EffectsPool {
  readonly particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
    active: false,
    kind: 'dot',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 1,
    size: 0.1,
    endSize: 0.1,
    rotation: 0,
    vRot: 0,
    color: '#ffffff',
    gravity: 0,
    drag: 1,
  }));

  readonly texts: FloatingText[] = Array.from({ length: MAX_TEXTS }, () => ({
    active: false,
    x: 0,
    y: 0,
    vy: -1.1,
    life: 0,
    maxLife: 0.7,
    text: '',
    color: '#fff',
    scale: 1,
  }));

  readonly deathGhosts: DeathGhost[] = Array.from({ length: MAX_GHOSTS }, () => ({
    active: false,
    x: 0,
    y: 0,
    radius: 0.5,
    color: '#3E8E41',
    team: 0,
    cardId: 'thorn_squire',
    life: 0,
    maxLife: 0.36,
    dir: 1,
  }));

  readonly flyingCrowns: FlyingCrown[] = Array.from({ length: MAX_CROWNS }, () => ({
    active: false,
    startX: 0,
    startY: 0,
    ctrlX: 0,
    ctrlY: 0,
    endX: 0,
    endY: 0,
    life: 0,
    maxLife: 0.9,
    color: '#F59E0B',
  }));

  private particleHead = 0;
  private textHead = 0;
  private ghostHead = 0;
  private crownHead = 0;
  trauma = 0;
  reducedMotion = false;

  clear(): void {
    for (const p of this.particles) p.active = false;
    for (const t of this.texts) t.active = false;
    for (const g of this.deathGhosts) g.active = false;
    for (const c of this.flyingCrowns) c.active = false;
    this.trauma = 0;
  }

  addTrauma(amount: number): void {
    if (this.reducedMotion) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  private allocParticle(): Particle {
    const p = this.particles[this.particleHead];
    this.particleHead = (this.particleHead + 1) % MAX_PARTICLES;
    p.secondary = undefined;
    p.rotation = 0;
    p.vRot = 0;
    p.drag = 0.96;
    return p;
  }

  spawnBurst(x: number, y: number, count: number, color: string, speed = 2.4, size = 0.14): void {
    const actual = this.reducedMotion ? Math.min(4, count) : count;
    for (let i = 0; i < actual; i++) {
      const p = this.allocParticle();
      const angle = (Math.PI * 2 * i) / Math.max(1, actual) + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.45 + Math.random() * 0.85);
      p.active = true;
      p.kind = i % 3 === 0 ? 'spark' : 'dot';
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.maxLife = 0.3 + Math.random() * 0.35;
      p.life = p.maxLife;
      p.size = size * (0.7 + Math.random() * 0.7);
      p.endSize = p.size * 0.3;
      p.rotation = angle;
      p.vRot = (Math.random() - 0.5) * 8;
      p.color = color;
      p.gravity = 1.6;
      p.drag = 0.95;
    }
  }

  spawnRing(x: number, y: number, maxRadius: number, color: string, duration = 0.36, startRadius = 0.2): void {
    const p = this.allocParticle();
    p.active = true;
    p.kind = 'ring';
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    p.maxLife = duration;
    p.life = duration;
    p.size = startRadius;
    p.endSize = maxRadius;
    p.color = color;
    p.gravity = 0;
    p.drag = 1;
  }

  /** Cosmetic-only deploy flare for cards with Mastery Lv.3+ (Gold) or Lv.4 (Sunburst). */
  spawnMasteryDeploy(x: number, y: number, masteryLevel: number): void {
    if (masteryLevel < 3) return;
    const isSunburst = masteryLevel >= 4;
    this.spawnRing(x, y, isSunburst ? 2.4 : 1.8, '#FACC15', isSunburst ? 0.56 : 0.44, 0.25);
    if (isSunburst) {
      this.spawnRing(x, y, 1.65, '#FEF08A', 0.36, 0.15);
    }
    const count = this.reducedMotion ? 4 : isSunburst ? 16 : 10;
    for (let i = 0; i < count; i++) {
      const p = this.allocParticle();
      const angle = (Math.PI * 2 * i) / count;
      const spd = isSunburst ? 2.8 + (i % 2) * 0.9 : 2.1;
      p.active = true;
      p.kind = 'spark';
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd - 0.5;
      p.maxLife = isSunburst ? 0.55 : 0.42;
      p.life = p.maxLife;
      p.size = isSunburst ? 0.19 : 0.15;
      p.endSize = 0.04;
      p.rotation = angle;
      p.vRot = 6;
      p.color = i % 2 === 0 ? '#FDE047' : '#F59E0B';
      p.gravity = 0.9;
      p.drag = 0.94;
    }
  }

  spawnDebris(x: number, y: number, count: number, colorA: string, colorB: string, speed = 3.8): void {
    const actual = this.reducedMotion ? Math.min(6, count) : count;
    for (let i = 0; i < actual; i++) {
      const p = this.allocParticle();
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.8);
      p.active = true;
      p.kind = i % 4 === 0 ? 'smoke' : i % 3 === 0 ? 'spine' : 'debris';
      p.x = x + (Math.random() - 0.5) * 0.6;
      p.y = y + (Math.random() - 0.5) * 0.5;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd - (p.kind === 'smoke' ? 0.6 : 1.5);
      p.maxLife = p.kind === 'smoke' ? 0.7 + Math.random() * 0.3 : 0.6 + Math.random() * 0.45;
      p.life = p.maxLife;
      p.size = p.kind === 'smoke' ? 0.35 + Math.random() * 0.28 : 0.16 + Math.random() * 0.14;
      p.endSize = p.kind === 'smoke' ? p.size * 2.1 : p.size;
      p.rotation = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 14;
      p.color = p.kind === 'smoke' ? 'rgba(215, 190, 150, 0.55)' : i % 2 === 0 ? colorA : colorB;
      p.secondary = '#2B1B0E';
      p.gravity = p.kind === 'smoke' ? -0.4 : 4.2;
      p.drag = p.kind === 'smoke' ? 0.92 : 0.97;
    }
  }

  spawnDeathGhost(x: number, y: number, radius: number, team: TeamId, cardId: CardId, color: string): void {
    const g = this.deathGhosts[this.ghostHead];
    this.ghostHead = (this.ghostHead + 1) % MAX_GHOSTS;
    g.active = true;
    g.x = x;
    g.y = y;
    g.radius = radius;
    g.team = team;
    g.cardId = cardId;
    g.color = color;
    g.maxLife = 0.38;
    g.life = g.maxLife;
    g.dir = Math.random() < 0.5 ? -1 : 1;
    this.spawnRing(x, y, radius * 2.1, color, 0.32, radius * 0.6);
  }

  spawnCrownFly(startX: number, startY: number, isAllyPoint: boolean): void {
    const c = this.flyingCrowns[this.crownHead];
    this.crownHead = (this.crownHead + 1) % MAX_CROWNS;
    c.active = true;
    c.startX = startX;
    c.startY = startY;
    // Target right side of top HUD for ally crowns, left side for opponent crowns
    c.endX = isAllyPoint ? 13.8 : 4.2;
    c.endY = -0.3;
    c.ctrlX = isAllyPoint ? Math.min(16.5, startX + 3.5) : Math.max(1.5, startX - 3.5);
    c.ctrlY = Math.max(1.5, startY - 6);
    c.maxLife = this.reducedMotion ? 0.45 : 0.92;
    c.life = c.maxLife;
    c.color = isAllyPoint ? '#60A5FA' : '#FB923C';
  }

  spawnFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    const t = this.texts[this.textHead];
    this.textHead = (this.textHead + 1) % MAX_TEXTS;
    t.active = true;
    t.x = x + (Math.random() - 0.5) * 0.4;
    t.y = y - 0.3;
    t.vy = -1.35;
    t.maxLife = 0.72;
    t.life = t.maxLife;
    t.text = text;
    t.color = color;
    t.scale = scale;
  }

  update(dt: number): void {
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
    }

    const dragFactor = dt * 60;
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      if (p.drag < 1) {
        const d = Math.pow(p.drag, dragFactor);
        p.vx *= d;
        p.vy *= d;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.rotation += p.vRot * dt;
    }

    for (const t of this.texts) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= Math.pow(0.95, dragFactor);
    }

    for (const g of this.deathGhosts) {
      if (!g.active) continue;
      g.life -= dt;
      if (g.life <= 0) {
        g.active = false;
      }
    }

    for (const c of this.flyingCrowns) {
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.active = false;
      }
    }
  }
}
