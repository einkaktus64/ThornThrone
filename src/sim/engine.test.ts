import { describe, expect, it } from 'vitest';
import { ALL_CARDS, ARENA, CARDS, DEFAULT_DECK, MATCH_CONFIG, getDeckAverageCost, isValidDeck } from '../data/cards';
import { computeMovementWaypoint, isInRiverWater, isOnBridge, isPlacementValid, mirrorY } from './arena';
import { createInitialState, isDoubleSap, playCard, stepSimulation } from './engine';

describe('Card definitions and deck validation', () => {
  it('defines all 32 cards with valid stats', () => {
    expect(ALL_CARDS).toHaveLength(32);
    expect(isValidDeck(DEFAULT_DECK)).toBe(true);
    expect(isValidDeck([...DEFAULT_DECK.slice(0, 7), DEFAULT_DECK[0]])).toBe(false);
    expect(getDeckAverageCost(DEFAULT_DECK)).toBeGreaterThan(2);
  });
});

describe('Arena geometry & placement zones', () => {
  it('places river at rows 15-16 with bridges at x=3.5 and x=14.5', () => {
    expect(isInRiverWater(9, 15.5)).toBe(true);
    expect(isInRiverWater(9, 16.5)).toBe(true);
    expect(isInRiverWater(3.5, 15.5)).toBe(false);
    expect(isOnBridge(3.5, 15.5)).toBe(true);
    expect(isOnBridge(14.5, 16.5)).toBe(true);
    expect(mirrorY(5)).toBe(ARENA.height - 5);
  });

  it('restricts troops to own half until enemy guard tower falls, then unlocks 6-row strip', () => {
    const state = createInitialState({ seed: 10 });
    expect(isPlacementValid(state, 0, 'thorn_squire', 3.5, 20)).toBe(true);
    expect(isPlacementValid(state, 0, 'thorn_squire', 3.5, 12)).toBe(false);
    // Spells can be cast anywhere
    expect(isPlacementValid(state, 0, 'meteor_cactus', 3.5, 6.5)).toBe(true);

    // Destroy enemy left guard tower
    const enemyLeft = state.towers.find((t) => t.team === 1 && t.lane === 'left')!;
    enemyLeft.hp = 0;

    // 6-row strip beyond river (rows 9..14 => y in [9, 15)) on left is unlocked, right stays locked
    expect(isPlacementValid(state, 0, 'thorn_squire', 4.0, 11.0)).toBe(true);
    expect(isPlacementValid(state, 0, 'thorn_squire', 14.0, 11.0)).toBe(false);
    expect(isPlacementValid(state, 0, 'thorn_squire', 4.0, 8.0)).toBe(false);
  });
});

describe('Sap regeneration, deck cycling, and deploy delay', () => {
  it('starts with 5 Sap, caps at 10, and doubles in the final minute', () => {
    const state = createInitialState({ seed: 1 });
    expect(state.players[0].sap).toBe(5);

    // Run 2.8 s (56 ticks) => +1 Sap
    for (let i = 0; i < 56; i++) {
      stepSimulation(state);
    }
    expect(state.players[0].sap).toBeCloseTo(6, 4);

    // Advance into double-Sap window
    state.elapsed = MATCH_CONFIG.doubleSapAtSeconds;
    state.players[0].sap = 5;
    expect(isDoubleSap(state.elapsed)).toBe(true);
    for (let i = 0; i < 28; i++) {
      stepSimulation(state);
    }
    expect(state.players[0].sap).toBeCloseTo(6, 4);
  });

  it('cycles played card to back of queue and brings nextCard into hand', () => {
    const state = createInitialState({ seed: 42 });
    const initialNext = state.players[0].nextCard;
    const played = state.players[0].hand[0];
    state.players[0].sap = 10;

    const ok = playCard(state, 0, 0, 3.5, 21);
    expect(ok).toBe(true);
    expect(state.players[0].hand[0]).toBe(initialNext);
    expect(state.players[0].queue[state.players[0].queue.length - 1]).toBe(played);
    expect(state.players[0].sap).toBe(10 - CARDS[played].cost);
  });

  it('enforces 1s deploy delay before unit moves or attacks', () => {
    const state = createInitialState({
      seed: 7,
      decks: [
        ['thorn_squire', 'needle_archers', 'boulder_cactus', 'sand_fleas', 'fire_blossom', 'thorn_launcher', 'meteor_cactus', 'desert_bolt'],
        DEFAULT_DECK,
      ],
    });
    state.players[0].hand[0] = 'thorn_squire';
    state.players[0].sap = 10;
    playCard(state, 0, 0, 3.5, 20);
    const unit = state.units[0];
    const startY = unit.y;
    expect(unit.deployTimer).toBeCloseTo(1.0, 5);

    // 19 ticks = 0.95s => still deploying, has not moved
    for (let i = 0; i < 19; i++) {
      stepSimulation(state);
    }
    expect(unit.y).toBe(startY);

    // 2 more ticks => active and moving north toward bridge
    stepSimulation(state);
    stepSimulation(state);
    expect(unit.deployTimer).toBe(0);
    expect(unit.y).toBeLessThan(startY);
  });
});

describe('Unit combat, spells, buildings, and special movement', () => {
  it('Dash Lizard leaps across the river directly while Boulder Cactus uses bridges', () => {
    const state = createInitialState({ seed: 9 });
    state.players[0].hand[0] = 'dash_lizard';
    state.players[0].hand[1] = 'boulder_cactus';
    state.players[0].sap = 10;

    playCard(state, 0, 0, 9.0, 18.0);
    playCard(state, 0, 1, 9.0, 18.0);

    for (let i = 0; i < 80; i++) {
      stepSimulation(state);
    }

    const lizard = state.units.find((u) => u.cardId === 'dash_lizard')!;
    const boulder = state.units.find((u) => u.cardId === 'boulder_cactus')!;
    // Lizard leaped across the river water directly
    expect(lizard.y).toBeLessThan(15.0);
    // Boulder Cactus stayed on own bank (y >= 17) detouring horizontally toward bridge
    expect(boulder.y).toBeGreaterThanOrEqual(17.0);
    expect(Math.abs(boulder.x - 9.0)).toBeGreaterThan(2.0);
  });

  it('Desert Bolt stuns units for 0.5s and deals 35% damage to towers', () => {
    const state = createInitialState({ seed: 3 });
    state.players[0].hand[0] = 'desert_bolt';
    state.players[1].hand[0] = 'thorn_squire';
    state.players[0].sap = 10;
    state.players[1].sap = 10;

    expect(playCard(state, 1, 0, 3.5, 8.8)).toBe(true);
    expect(playCard(state, 0, 0, 3.5, 7.2)).toBe(true);

    const guard = state.towers.find((t) => t.team === 1 && t.lane === 'left')!;
    const squire = state.units[0];
    expect(squire.hp).toBe(1100 - 160);
    expect(squire.stunTimer).toBeCloseTo(0.5, 5);
    expect(guard.hp).toBe(2500 - Math.round(160 * 0.35));
  });

  it('Oasis Spring heals friendly troops only and Root Nest spawns 2 Sand Fleas every 6s', () => {
    const state = createInitialState({ seed: 5 });
    state.players[0].hand[0] = 'root_nest';
    state.players[0].hand[1] = 'oasis_spring';
    state.players[0].hand[2] = 'thorn_squire';
    state.players[0].sap = 10;

    expect(playCard(state, 0, 0, 3.5, 22)).toBe(true);
    expect(playCard(state, 0, 2, 14.5, 22)).toBe(true);
    state.players[0].sap = 10;
    const squire = state.units.find((u) => u.cardId === 'thorn_squire')!;
    squire.hp = 600;
    expect(playCard(state, 0, 1, 14.5, 22)).toBe(true);

    // Step 3s (60 ticks) -> Oasis heals 400 HP (during 1s deploy + 2s walk while inside radius 3)
    for (let i = 0; i < 60; i++) {
      stepSimulation(state);
    }
    expect(squire.hp).toBeGreaterThan(850);

    // Step another 4.5s (total 7.5s -> deploy 1s + 6s spawn interval) -> Root Nest spawned 2 Sand Fleas
    for (let i = 0; i < 90; i++) {
      stepSimulation(state);
    }
    const fleas = state.units.filter((u) => u.cardId === 'sand_fleas' && u.team === 0);
    expect(fleas.length).toBe(2);
  });

  it('keeps unit locked on target until death or leaving range, and buildings pull building-targeters', () => {
    const state = createInitialState({ seed: 11 });
    state.players[0].hand[0] = 'boulder_cactus';
    state.players[1].hand[0] = 'thorn_launcher';
    state.players[0].sap = 10;
    state.players[1].sap = 10;

    playCard(state, 0, 0, 3.5, 17.5);
    playCard(state, 1, 0, 6.0, 14.0);

    for (let i = 0; i < 120; i++) {
      stepSimulation(state);
    }
    const boulder = state.units.find((u) => u.cardId === 'boulder_cactus')!;
    const launcher = state.units.find((u) => u.cardId === 'thorn_launcher');
    expect(boulder.targetId === launcher?.id || !launcher).toBe(true);
  });
});

describe('Win conditions, overtime, and tiebreakers', () => {
  it('ends immediately when a throne tower is destroyed and awards 3 points', () => {
    const state = createInitialState({ seed: 2 });
    const throne1 = state.towers.find((t) => t.team === 1 && t.lane === 'throne')!;
    throne1.hp = 0;
    stepSimulation(state);
    expect(state.phase).toBe('finished');
    expect(state.winner).toBe(0);
    expect(state.players[0].points).toBe(3);
  });

  it('enters overtime on tie at 180s and resolves on next tower or weakest tower HP%', () => {
    const state = createInitialState({ seed: 2 });
    state.elapsed = MATCH_CONFIG.durationSeconds - MATCH_CONFIG.dt;
    stepSimulation(state);
    expect(state.phase).toBe('overtime');

    // Weakest tower HP tiebreak at 300s
    const g0 = state.towers.find((t) => t.team === 0 && t.lane === 'left')!;
    const g1 = state.towers.find((t) => t.team === 1 && t.lane === 'left')!;
    g0.hp = 1000; // 40%
    g1.hp = 500; // 20%
    state.elapsed = MATCH_CONFIG.durationSeconds + MATCH_CONFIG.overtimeSeconds - MATCH_CONFIG.dt;
    stepSimulation(state);
    expect(state.phase).toBe('finished');
    expect(state.winner).toBe(0);
    expect(state.endReason).toBe('tiebreak_hp');
  });

  it('ends in a draw if weakest tower HP% is exactly equal after overtime', () => {
    const state = createInitialState({ seed: 2 });
    state.phase = 'overtime';
    state.elapsed = MATCH_CONFIG.durationSeconds + MATCH_CONFIG.overtimeSeconds - MATCH_CONFIG.dt;
    stepSimulation(state);
    expect(state.phase).toBe('finished');
    expect(state.winner).toBe('draw');
    expect(state.endReason).toBe('draw');
  });
});

describe('Card level scaling & expanded desert card abilities', () => {
  it('scales unit HP and damage +10% per level in matches', () => {
    const state = createInitialState({
      seed: 12,
      deckLevels: [{ thorn_squire: 3 }, {}],
    });
    state.players[0].hand[0] = 'thorn_squire';
    state.players[0].sap = 10;
    playCard(state, 0, 0, 3.5, 20);
    const squire = state.units[0];
    // Lv.3 => 1.2x stats
    expect(squire.hp).toBe(Math.round(CARDS.thorn_squire.hp * 1.2));
    expect(squire.damage).toBe(Math.round(CARDS.thorn_squire.damage * 1.2));
  });

  it('Sandworm deploys anywhere, stays untargetable while burrowed, and erupts with splash', () => {
    const state = createInitialState({ seed: 13 });
    state.players[0].hand[0] = 'sandworm';
    state.players[0].sap = 10;
    // Deploy deep behind enemy lines
    expect(isPlacementValid(state, 0, 'sandworm', 3.5, 8.2)).toBe(true);
    expect(playCard(state, 0, 0, 3.5, 8.2)).toBe(true);

    const worm = state.units[0];
    expect(worm.burrowTimer).toBeGreaterThan(0);

    // Enemy guard tower should not target burrowed worm during the first second
    for (let i = 0; i < 15; i++) {
      stepSimulation(state);
    }
    expect(worm.hp).toBe(CARDS.sandworm.hp);

    // Step past deploy (0.2s) + burrow (1.4s) = 1.6s (32 ticks total, 17 more) -> erupts & damages tower
    const guard = state.towers.find((t) => t.team === 1 && t.lane === 'left')!;
    const hpBeforeErupt = guard.hp;
    for (let i = 0; i < 20; i++) {
      stepSimulation(state);
    }
    expect(worm.burrowTimer).toBe(0);
    expect(guard.hp).toBeLessThan(hpBeforeErupt);
  });

  it('Camel Lancer charges after sprinting for 2x lance impact', () => {
    const state = createInitialState({ seed: 14 });
    state.players[0].hand[0] = 'camel_lancer';
    state.players[1].hand[0] = 'boulder_cactus';
    state.players[0].sap = 10;
    state.players[1].sap = 10;

    playCard(state, 0, 0, 3.5, 23);
    // Let Camel Lancer deploy and sprint > 2.5 tiles
    for (let i = 0; i < 70; i++) {
      stepSimulation(state);
    }
    const camel = state.units.find((u) => u.cardId === 'camel_lancer')!;
    expect(camel.isCharged).toBe(true);

    // Spawn an enemy boulder cactus on Team 1's half in the same lane
    expect(playCard(state, 1, 0, 3.5, 14.5)).toBe(true);
    const boulder = state.units.find((u) => u.cardId === 'boulder_cactus')!;
    const startHp = boulder.hp;

    for (let i = 0; i < 55; i++) {
      stepSimulation(state);
    }
    expect(startHp - boulder.hp).toBeGreaterThanOrEqual(CARDS.camel_lancer.damage * 2);
  });

  it('Solar Phoenix revives from fiery egg once and Thorn Colossus reflects + spawns Pebble Pups', () => {
    const state = createInitialState({ seed: 15 });
    state.players[0].hand[0] = 'solar_phoenix';
    state.players[1].hand[0] = 'thorn_colossus';
    state.players[0].hand[1] = 'thorn_squire';
    state.players[0].sap = 10;
    state.players[1].sap = 10;

    playCard(state, 0, 0, 3.5, 20);
    const phoenix = state.units.find((u) => u.cardId === 'solar_phoenix')!;
    phoenix.hp = 0;
    stepSimulation(state);
    // Entered egg state instead of dying
    expect(state.units.some((u) => u.id === phoenix.id)).toBe(true);
    expect(phoenix.eggTimer).toBeGreaterThan(0);
    expect(phoenix.reviveUsed).toBe(true);

    // Wait egg hatch time (2.4s = 48 ticks)
    for (let i = 0; i < 50; i++) {
      stepSimulation(state);
    }
    expect(phoenix.eggTimer).toBe(0);
    expect(phoenix.hp).toBe(CARDS.solar_phoenix.hp);

    // Thorn Colossus spawns 3 Pebble Pups on death
    playCard(state, 1, 0, 14.5, 10);
    const colossus = state.units.find((u) => u.cardId === 'thorn_colossus')!;
    colossus.hp = 0;
    stepSimulation(state);
    const pups = state.units.filter((u) => u.team === 1 && u.cardId === 'pebble_pups');
    expect(pups).toHaveLength(3);
  });

  it('Barrel Roller is own-side only, rolls forward dealing damage, and deploys a Thorn Squire', () => {
    const state = createInitialState({ seed: 16 });
    state.players[0].hand[0] = 'barrel_roller';
    state.players[0].sap = 10;
    expect(isPlacementValid(state, 0, 'barrel_roller', 3.5, 12)).toBe(false);
    expect(isPlacementValid(state, 0, 'barrel_roller', 3.5, 20)).toBe(true);

    expect(playCard(state, 0, 0, 3.5, 20)).toBe(true);
    expect(state.spellZones.some((z) => z.kind === 'barrel')).toBe(true);

    // Roll distance 4.5 at 7.5 tiles/s => 0.6s (12 ticks)
    for (let i = 0; i < 15; i++) {
      stepSimulation(state);
    }
    expect(state.units.some((u) => u.team === 0 && u.cardId === 'thorn_squire')).toBe(true);
  });
});

describe('Tower pathfinding & obstacle avoidance', () => {
  it('routes ground troops around all six towers when spawned directly behind them', () => {
    const cases: Array<{ team: 0 | 1; lane: 'left' | 'right' | 'throne'; spawnX: number; spawnY: number }> = [
      { team: 0, lane: 'left', spawnX: 3.5, spawnY: 27.6 },
      { team: 0, lane: 'right', spawnX: 14.5, spawnY: 27.6 },
      { team: 0, lane: 'throne', spawnX: 9.0, spawnY: 30.8 },
      { team: 1, lane: 'left', spawnX: 3.5, spawnY: 4.5 },
      { team: 1, lane: 'right', spawnX: 14.5, spawnY: 4.5 },
      { team: 1, lane: 'throne', spawnX: 9.0, spawnY: 1.2 },
    ];

    for (const c of cases) {
      const state = createInitialState({ seed: 21 });
      const tower = state.towers.find((t) => t.team === c.team && t.lane === c.lane)!;
      state.players[c.team].hand[0] = 'boulder_cactus';
      state.players[c.team].sap = 10;

      expect(playCard(state, c.team, 0, c.spawnX, c.spawnY)).toBe(true);
      const troop = state.units.find((u) => u.team === c.team && u.cardId === 'boulder_cactus')!;
      expect(troop).toBeDefined();

      // Boulder Cactus speed is 0.8 tiles/s (+1s deploy). Give generous 260 ticks (13s) to clear the tower and march past it.
      for (let i = 0; i < 260; i++) {
        stepSimulation(state);
      }

      // Should have cleanly passed the blocking tower toward the enemy side
      if (c.team === 0) {
        expect(troop.y, `${c.team} ${c.lane}`).toBeLessThan(tower.y - tower.radius);
      } else {
        expect(troop.y, `${c.team} ${c.lane}`).toBeGreaterThan(tower.y + tower.radius);
      }
    }
  });

  it('chooses the side toward arena center deterministically when behind a guard tower and leaves flying units unchanged', () => {
    const state = createInitialState({ seed: 22 });
    const leftWp = computeMovementWaypoint(3.5, 4.5, 3.5, 25.5, false, false, state.towers, 0.72, 't_0_left');
    // Left guard tower is at x=3.5; arena center is x=9.0 so waypoint must steer right (+x)
    expect(leftWp.wx).toBeGreaterThan(3.5);

    const rightWp = computeMovementWaypoint(14.5, 4.5, 14.5, 25.5, false, false, state.towers, 0.72, 't_0_right');
    // Right guard tower is at x=14.5; arena center is x=9.0 so waypoint must steer left (-x)
    expect(rightWp.wx).toBeLessThan(14.5);

    // Identical call produces identical result (deterministic, no Math.random)
    expect(computeMovementWaypoint(3.5, 4.5, 3.5, 25.5, false, false, state.towers, 0.72, 't_0_left')).toEqual(leftWp);

    // Flying units ignore towers and fly directly to target
    const flyingWp = computeMovementWaypoint(3.5, 4.5, 3.5, 25.5, true, false, state.towers, 0.52, 't_0_left');
    expect(flyingWp).toEqual({ wx: 3.5, wy: 25.5, jumpingRiver: false });
  });

  it('frees a ground troop pushed straight against its own tower by another troop', () => {
    const state = createInitialState({ seed: 23 });
    state.players[1].hand[0] = 'boulder_cactus';
    state.players[1].hand[1] = 'thorn_squire';
    state.players[1].sap = 10;

    expect(playCard(state, 1, 0, 3.5, 4.5)).toBe(true);
    expect(playCard(state, 1, 1, 3.5, 3.2)).toBe(true);

    const tower = state.towers.find((t) => t.team === 1 && t.lane === 'left')!;
    const boulder = state.units.find((u) => u.cardId === 'boulder_cactus')!;
    const squire = state.units.find((u) => u.cardId === 'thorn_squire')!;

    for (let i = 0; i < 240; i++) {
      stepSimulation(state);
    }

    expect(boulder.y).toBeGreaterThan(tower.y + tower.radius);
    expect(squire.y).toBeGreaterThan(tower.y + tower.radius);
  });
});

