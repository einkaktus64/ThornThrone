import { INTERPOLATION_DELAY_MS, type GuestSnapshot, snapshotToSimStateForGuest } from './protocol';
import type { ProjectileState, SimState, UnitState } from '../sim/types';

interface TimedSnapshot {
  receivedAtMs: number;
  snap: GuestSnapshot;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class SnapshotInterpolator {
  private buffer: TimedSnapshot[] = [];

  reset(): void {
    this.buffer = [];
  }

  push(snap: GuestSnapshot, nowMs: number): void {
    if (this.buffer.length > 0 && snap.tick <= this.buffer[this.buffer.length - 1].snap.tick) {
      return;
    }
    this.buffer.push({ receivedAtMs: nowMs, snap });
    if (this.buffer.length > 16) {
      this.buffer.shift();
    }
  }

  sample(nowMs: number): SimState | null {
    if (this.buffer.length === 0) return null;
    if (this.buffer.length === 1) {
      return snapshotToSimStateForGuest(this.buffer[0].snap);
    }

    const renderTime = nowMs - INTERPOLATION_DELAY_MS;

    // Find bracketing snapshots [prev, next] around renderTime
    let prev = this.buffer[0];
    let next = this.buffer[this.buffer.length - 1];

    if (renderTime <= prev.receivedAtMs) {
      return snapshotToSimStateForGuest(prev.snap);
    }
    if (renderTime >= next.receivedAtMs) {
      return snapshotToSimStateForGuest(next.snap);
    }

    for (let i = 0; i < this.buffer.length - 1; i++) {
      const a = this.buffer[i];
      const b = this.buffer[i + 1];
      if (renderTime >= a.receivedAtMs && renderTime <= b.receivedAtMs) {
        prev = a;
        next = b;
        break;
      }
    }

    const span = Math.max(1, next.receivedAtMs - prev.receivedAtMs);
    const alpha = Math.max(0, Math.min(1, (renderTime - prev.receivedAtMs) / span));

    const prevUnits = new Map<string, UnitState>();
    for (const u of prev.snap.units) prevUnits.set(u.id, u);

    const interpUnits: UnitState[] = next.snap.units.map((u) => {
      const pu = prevUnits.get(u.id);
      if (!pu) return { ...u };
      return {
        ...u,
        x: lerp(pu.x, u.x, alpha),
        y: lerp(pu.y, u.y, alpha),
      };
    });

    const prevProj = new Map<string, ProjectileState>();
    for (const p of prev.snap.projectiles) prevProj.set(p.id, p);

    const interpProjectiles: ProjectileState[] = next.snap.projectiles.map((p) => {
      const pp = prevProj.get(p.id);
      if (!pp) return { ...p };
      return {
        ...p,
        x: lerp(pp.x, p.x, alpha),
        y: lerp(pp.y, p.y, alpha),
      };
    });

    const base = snapshotToSimStateForGuest(next.snap);
    base.units = interpUnits;
    base.projectiles = interpProjectiles;
    return base;
  }
}
