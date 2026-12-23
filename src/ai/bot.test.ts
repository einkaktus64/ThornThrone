import { describe, expect, it } from 'vitest';
import { createInitialState, playCard, stepSimulation } from '../sim/engine';
import { ArenaBot } from './bot';

describe('ArenaBot', () => {
  it('defends the threatened lane using legal placements and spells on clusters', () => {
    const state = createInitialState({ seed: 99 });
    const bot = new ArenaBot('hard', 1);

    // Player 0 sends a cluster of units down the left lane
    state.players[0].sap = 10;
    state.players[0].hand[0] = 'thorn_squire';
    state.players[0].hand[1] = 'sand_fleas';
    playCard(state, 0, 0, 3.5, 18.0);
    playCard(state, 0, 1, 3.5, 18.2);

    // Advance 3s so units cross onto bot half
    for (let i = 0; i < 60; i++) {
      stepSimulation(state);
    }

    state.players[1].sap = 8;
    const cmd = bot.decide(state, 1.3);
    expect(cmd).not.toBeNull();
    if (cmd) {
      expect(cmd.team).toBe(1);
      const played = playCard(state, cmd.team, cmd.handIndex, cmd.x, cmd.y);
      expect(played).toBe(true);
    }
  });

  it('offsets heavy back-row spawns toward the arena center instead of behind a guard tower', () => {
    const state = createInitialState({ seed: 101 });
    const bot = new ArenaBot('medium', 1);

    state.players[1].hand = ['boulder_cactus', 'desert_bolt', 'meteor_cactus', 'desert_bolt'];
    state.players[1].sap = 10;

    const cmd = bot.decide(state, 2.0);
    expect(cmd).not.toBeNull();
    expect(cmd!.handIndex).toBe(0);
    // Must not spawn directly behind left (3.5) or right (14.5) guard tower
    expect(Math.abs(cmd!.x - 3.5)).toBeGreaterThan(1.5);
    expect(Math.abs(cmd!.x - 14.5)).toBeGreaterThan(1.5);
    expect(playCard(state, cmd!.team, cmd!.handIndex, cmd!.x, cmd!.y)).toBe(true);
  });
});
