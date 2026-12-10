export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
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

const MAX_PARTICLES = 256;
const MAX_TEXTS = 48;

export class EffectsPool {
  readonly particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 1,
    size: 0.1,
    color: '#ffffff',
    gravity: 0,
  }));

  readonly texts: FloatingText[] = Array.from({ length: MAX_TEXTS }, () => ({
    active: false,
    x: 0,
    y: 0,
    vy: -0.9,
    life: 0,
    maxLife: 0.7,
    text: '',
    color: '#fff',
    scale: 1,
  }));

  private particleHead = 0;
  private textHead = 0;
  trauma = 0;

  clear(): void {
    for (const p of this.particles) p.active = false;
    for (const t of this.texts) t.active = false;
    this.trauma = 0;
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  spawnBurst(x: number, y: number, count: number, color: string, speed = 2.4, size = 0.14): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleHead];
      this.particleHead = (this.particleHead + 1) % MAX_PARTICLES;
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.45 + Math.random() * 0.85);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.maxLife = 0.3 + Math.random() * 0.35;
      p.life = p.maxLife;
      p.size = size * (0.7 + Math.random() * 0.7);
      p.color = color;
      p.gravity = 1.6;
    }
  }

  spawnFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    const t = this.texts[this.textHead];
    this.textHead = (this.textHead + 1) % MAX_TEXTS;
    t.active = true;
    t.x = x + (Math.random() - 0.5) * 0.35;
    t.y = y - 0.25;
    t.vy = -1.1;
    t.maxLife = 0.65;
    t.life = t.maxLife;
    t.text = text;
    t.color = color;
    t.scale = scale;
  }

  update(dt: number): void {
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 2.4);
    }

    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
    }

    for (const t of this.texts) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        continue;
      }
      t.y += t.vy * dt;
    }
  }
}
