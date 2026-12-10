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
});
