import { describe, expect, it } from 'vitest';
import { createInitialState } from '../sim/engine';
import {
  buildGuestSnapshot,
  generateRoomCode,
  guestDisplayCommandToHostSim,
  isValidRoomCode,
  normalizeRoomCode,
  roomCodeToPeerId,
  snapshotToSimStateForGuest,
} from './protocol';
import { SnapshotInterpolator } from './interpolator';

describe('Room codes & peer IDs', () => {
  it('generates 5-char codes without 0, O, 1, or I', () => {
    for (let i = 0; i < 100; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(5);
      expect(isValidRoomCode(code)).toBe(true);
      expect(code).not.toMatch(/[0O1I]/);
      expect(roomCodeToPeerId(code)).toBe(`thornthrone-v1-${code}`);
    }
    expect(normalizeRoomCode('a0o1i-bc23')).toBe('ABC23');
  });
});

describe('Guest snapshot privacy & mirroring', () => {
  it('never leaks host hand, nextCard, queue, or Sap in guest snapshots', () => {
    const state = createInitialState({ seed: 77 });
    state.players[0].sap = 8.42;
    state.players[0].hand = ['meteor_cactus', 'dash_lizard', 'root_nest', 'glow_beetles'];
    state.players[0].nextCard = 'scorpion_hunter';

    const snap = buildGuestSnapshot(state);
    const json = JSON.stringify(snap);

    expect(json).not.toContain('8.42');
    expect(json).not.toContain('scorpion_hunter');
    expect(snap.guest.hand).toEqual(state.players[1].hand);
    expect(snap.guest.sap).toBe(state.players[1].sap);

    const guestView = snapshotToSimStateForGuest(snap);
    expect(guestView.players[0].hand).toEqual([]);
    expect(guestView.players[0].sap).toBe(0);
  });

  it('mirrors guest display Y coordinates to host simulation Y coordinates', () => {
    const hostPos = guestDisplayCommandToHostSim(3.5, 22);
    expect(hostPos).toEqual({ x: 3.5, y: 10 });
  });
});

describe('Snapshot interpolator', () => {
  it('smoothly interpolates unit positions across 150ms buffer', () => {
    const interp = new SnapshotInterpolator();
    const s1 = createInitialState({ seed: 1 });
    s1.tick = 2;
    s1.units.push({
      id: 'u_1',
      cardId: 'thorn_squire',
      kind: 'troop',
      team: 0,
      level: 1,
      x: 3.5,
      y: 20,
      vx: 0,
      vy: -1,
      radius: 0.55,
      hp: 1100,
      maxHp: 1100,
      damage: 130,
      attackInterval: 1.2,
      range: 1.2,
      speed: 1.2,
      targetMode: 'ground',
      isFlying: false,
      canJumpRiver: false,
      isJumpingRiver: false,
      splashRadius: 0,
      projectileSpeed: 0,
      deployTimer: 0,
      stunTimer: 0,
      slowTimer: 0,
      slowRatio: 0,
      hasteTimer: 0,
      hasteRatio: 0,
      burrowTimer: 0,
      chargeDistance: 0,
      isCharged: false,
      rampTargetId: null,
      rampStacks: 0,
      eggTimer: 0,
      reviveUsed: false,
      attackCooldown: 0,
      targetId: null,
      lifetimeRemaining: 0,
      maxLifetime: 0,
      spawnTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
    });

    const s2 = createInitialState({ seed: 1 });
    s2.tick = 4;
    s2.units.push({ ...s1.units[0], y: 18 });

    interp.push(buildGuestSnapshot(s1), 1000);
    interp.push(buildGuestSnapshot(s2), 1100);

    // At nowMs = 1200, renderTime = 1050 (midpoint between 1000 and 1100)
    const sampled = interp.sample(1200)!;
    expect(sampled.units[0].y).toBeCloseTo(19, 3);
  });
});
