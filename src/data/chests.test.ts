import { describe, expect, it } from 'vitest';
import {
  ALL_CARDS,
  CARDS,
  DEFAULT_DECK,
  MAX_CARD_LEVEL,
  STARTER_UNLOCKED_CARDS,
  getLevelStatMultiplier,
  getUpgradeRequirements,
} from './cards';
import {
  CHESTS,
  MYTHIC_VAULT_PITY_THRESHOLD,
  STARTING_COINS,
  calculateMatchCoinReward,
  canUpgradeCard,
  createInitialProgression,
  getCardLevelsMap,
  getUnlockedCount,
  openChest,
  upgradeCard,
} from './chests';

function createSequenceRandom(seq: number[]): () => number {
  let idx = 0;
  return () => {
    const val = seq[idx % seq.length];
    idx += 1;
    return val;
  };
}

describe('Roster & rarity economy', () => {
  it('defines 32 cards across 4 rarities with 8 starter cards unlocked', () => {
    expect(ALL_CARDS).toHaveLength(32);
    expect(STARTER_UNLOCKED_CARDS).toHaveLength(8);
    expect(STARTER_UNLOCKED_CARDS).toEqual([...DEFAULT_DECK]);

    const rarities = new Set(ALL_CARDS.map((c) => c.rarity));
    expect(rarities).toEqual(new Set(['common', 'rare', 'epic', 'mythic']));
    expect(ALL_CARDS.filter((c) => c.rarity === 'mythic')).toHaveLength(4);
  });

  it('scales stats +10% per level from Lv.1 to Lv.5', () => {
    expect(getLevelStatMultiplier(1)).toBeCloseTo(1.0, 5);
    expect(getLevelStatMultiplier(2)).toBeCloseTo(1.1, 5);
    expect(getLevelStatMultiplier(5)).toBeCloseTo(1.4, 5);
    expect(getUpgradeRequirements('common', MAX_CARD_LEVEL)).toBeNull();
  });
});

describe('Chest shop, unlocking, duplicates & pity', () => {
  it('starts player with 150 coins and 8 unlocked cards', () => {
    const prog = createInitialProgression();
    expect(prog.coins).toBe(STARTING_COINS);
    expect(getUnlockedCount(prog)).toBe(8);
  });

  it('refuses chest purchase when coins are insufficient', () => {
    const prog = createInitialProgression();
    prog.coins = 50;
    expect(openChest(prog, 'wooden')).toBeNull();
  });

  it('deducts coins, opens Wooden Chest for 3 cards, and unlocks or adds duplicates', () => {
    const prog = createInitialProgression();
    // Roll values near 0 -> picks common cards; <0.65 favors locked cards
    const result = openChest(prog, 'wooden', createSequenceRandom([0.1, 0.2, 0.35, 0.9, 0.15]));
    expect(result).not.toBeNull();
    expect(result!.pulls).toHaveLength(CHESTS.wooden.cardDrops);
    expect(result!.nextState.coins).toBe(STARTING_COINS - CHESTS.wooden.coinCost);
    expect(result!.nextState.chestsOpened).toBe(1);

    const unlockedDelta = getUnlockedCount(result!.nextState) - getUnlockedCount(prog);
    const totalCopiesAdded = result!.pulls.reduce((s, p) => s + p.copiesAdded, 0);
    const totalNewUnlocks = result!.pulls.filter((p) => p.isNewUnlock).length;
    expect(unlockedDelta).toBe(totalNewUnlocks);
    expect(totalNewUnlocks + totalCopiesAdded).toBe(3);
  });

  it('enforces rare+ floor on Oasis Gold Chest and epic+ floor on Mythic Vault', () => {
    const prog = createInitialProgression();
    prog.coins = 2000;

    // Even when roll = 0.001 (lowest bucket), guaranteed floor slot must respect minRarity
    const goldRes = openChest(prog, 'gold', createSequenceRandom([0.001]));
    expect(goldRes).not.toBeNull();
    expect(['rare', 'epic', 'mythic']).toContain(goldRes!.pulls[0].rarity);

    const vaultRes = openChest(prog, 'mythic', createSequenceRandom([0.001]));
    expect(vaultRes).not.toBeNull();
    expect(['epic', 'mythic']).toContain(vaultRes!.pulls[0].rarity);
    expect(['epic', 'mythic']).toContain(vaultRes!.pulls[1].rarity);
  });

  it('guarantees a Mythic card on the 3rd Mythic Vault if prior 2 had none', () => {
    let prog = createInitialProgression();
    prog.coins = 3000;
    // Roll 0.01 always hits common/rare/epic non-mythic buckets unless pity triggers
    const nonMythicRng = () => 0.01;

    const r1 = openChest(prog, 'mythic', nonMythicRng)!;
    expect(r1.gotMythic).toBe(false);
    expect(r1.nextState.vaultOpensWithoutMythic).toBe(1);

    const r2 = openChest(r1.nextState, 'mythic', nonMythicRng)!;
    expect(r2.gotMythic).toBe(false);
    expect(r2.nextState.vaultOpensWithoutMythic).toBe(2);

    expect(MYTHIC_VAULT_PITY_THRESHOLD).toBe(3);
    const r3 = openChest(r2.nextState, 'mythic', nonMythicRng)!;
    expect(r3.gotMythic).toBe(true);
    expect(r3.pulls.some((p) => p.rarity === 'mythic')).toBe(true);
    expect(r3.nextState.vaultOpensWithoutMythic).toBe(0);
  });
});

describe('Card upgrading & match coin rewards', () => {
  it('upgrades unlocked cards when copies and coins meet rarity requirements', () => {
    const prog = createInitialProgression();
    const req = getUpgradeRequirements(CARDS.thorn_squire.rarity, 1)!;
    prog.collection.thorn_squire.copies = req.copiesNeeded + 1;
    prog.coins = req.coinsNeeded + 25;

    expect(canUpgradeCard(prog, 'thorn_squire')).toBe(true);
    const next = upgradeCard(prog, 'thorn_squire');
    expect(next).not.toBeNull();
    expect(next!.collection.thorn_squire.level).toBe(2);
    expect(next!.collection.thorn_squire.copies).toBe(1);
    expect(next!.coins).toBe(25);
    expect(getCardLevelsMap(next!).thorn_squire).toBe(2);
  });

  it('computes coin payouts for wins, losses, draws, and crowns', () => {
    const botWin = calculateMatchCoinReward({ mode: 'bot', difficulty: 'hard', won: true, draw: false, crowns: 3 });
    expect(botWin.total).toBe(75 + 30);

    const mpWin = calculateMatchCoinReward({ mode: 'mp', won: true, draw: false, crowns: 2 });
    expect(mpWin.total).toBe(90 + 20);

    const draw = calculateMatchCoinReward({ mode: 'bot', difficulty: 'easy', won: false, draw: true, crowns: 1 });
    expect(draw.total).toBe(35 + 10);
  });
});
