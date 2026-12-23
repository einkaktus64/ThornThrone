import {
  ALL_CARDS,
  CARDS,
  MAX_CARD_LEVEL,
  STARTER_UNLOCKED_CARDS,
  getUpgradeRequirements,
  type CardId,
  type CardRarity,
} from './cards';

export type ChestTierId = 'wooden' | 'gold' | 'mythic';

export interface ChestDefinition {
  readonly id: ChestTierId;
  readonly name: string;
  readonly subtitle: string;
  readonly coinCost: number;
  readonly cardDrops: number;
  readonly guaranteedFloor: CardRarity | null;
  readonly guaranteedFloorCount: number;
  readonly weights: Record<CardRarity, number>;
  readonly accentColor: string;
  readonly borderColor: string;
}

export const STARTING_COINS = 150;
export const MYTHIC_VAULT_PITY_THRESHOLD = 3;

export const MATCH_REWARDS = {
  botWin: { easy: 40, medium: 55, hard: 75 },
  botLoss: { easy: 10, medium: 15, hard: 20 },
  mpWin: 90,
  mpLoss: 25,
  drawBonus: 35,
  perCrown: 10,
} as const;

export const CHESTS: Record<ChestTierId, ChestDefinition> = {
  wooden: {
    id: 'wooden',
    name: 'Wooden Chest',
    subtitle: '3 cards · Common & Rare focus',
    coinCost: 100,
    cardDrops: 3,
    guaranteedFloor: null,
    guaranteedFloorCount: 0,
    weights: { common: 72, rare: 20, epic: 7, mythic: 1 },
    accentColor: '#A16207',
    borderColor: '#78350F',
  },
  gold: {
    id: 'gold',
    name: 'Oasis Gold Chest',
    subtitle: '5 cards · Guaranteed Rare+ & Mythic chance',
    coinCost: 300,
    cardDrops: 5,
    guaranteedFloor: 'rare',
    guaranteedFloorCount: 1,
    weights: { common: 46, rare: 34, epic: 14, mythic: 6 },
    accentColor: '#D97706',
    borderColor: '#92400E',
  },
  mythic: {
    id: 'mythic',
    name: 'Mythic Vault',
    subtitle: '8 cards · 2+ Epic+ & high Mythic odds',
    coinCost: 800,
    cardDrops: 8,
    guaranteedFloor: 'epic',
    guaranteedFloorCount: 2,
    weights: { common: 22, rare: 33, epic: 27, mythic: 18 },
    accentColor: '#E11D48',
    borderColor: '#881337',
  },
};

export const CHEST_LIST: readonly ChestDefinition[] = [CHESTS.wooden, CHESTS.gold, CHESTS.mythic];

export interface CardOwnership {
  unlocked: boolean;
  level: number;
  copies: number;
}

export type CollectionMap = Record<CardId, CardOwnership>;

export interface ProgressionState {
  coins: number;
  collection: CollectionMap;
  vaultOpensWithoutMythic: number;
  chestsOpened: number;
  wins: number;
}

export interface ChestCardPull {
  cardId: CardId;
  rarity: CardRarity;
  isNewUnlock: boolean;
  copiesAdded: number;
  copiesAfter: number;
  levelAfter: number;
}

export interface OpenChestResult {
  chest: ChestDefinition;
  pulls: ChestCardPull[];
  nextState: ProgressionState;
  gotMythic: boolean;
}

export function createInitialCollection(): CollectionMap {
  const starterSet = new Set<CardId>(STARTER_UNLOCKED_CARDS);
  const collection = {} as CollectionMap;
  for (const card of ALL_CARDS) {
    collection[card.id] = {
      unlocked: starterSet.has(card.id),
      level: 1,
      copies: 0,
    };
  }
  return collection;
}

export function createInitialProgression(): ProgressionState {
  return {
    coins: STARTING_COINS,
    collection: createInitialCollection(),
    vaultOpensWithoutMythic: 0,
    chestsOpened: 0,
    wins: 0,
  };
}

export function cloneProgression(state: ProgressionState): ProgressionState {
  const collection = {} as CollectionMap;
  for (const card of ALL_CARDS) {
    const entry = state.collection[card.id] ?? {
      unlocked: card.starterUnlocked,
      level: 1,
      copies: 0,
    };
    collection[card.id] = { ...entry };
  }
  return {
    coins: state.coins,
    collection,
    vaultOpensWithoutMythic: state.vaultOpensWithoutMythic,
    chestsOpened: state.chestsOpened,
    wins: state.wins,
  };
}

const RARITY_RANK: Record<CardRarity, number> = {
  common: 0,
  rare: 1,
  epic: 2,
  mythic: 3,
};

function pickRarityFromWeights(
  weights: Record<CardRarity, number>,
  minRarity: CardRarity | null,
  random: () => number,
): CardRarity {
  const minRank = minRarity ? RARITY_RANK[minRarity] : 0;
  const entries: Array<[CardRarity, number]> = (['common', 'rare', 'epic', 'mythic'] as const)
    .filter((r) => RARITY_RANK[r] >= minRank)
    .map((r) => [r, weights[r]]);

  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = random() * total;
  for (const [rarity, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return rarity;
  }
  return entries[entries.length - 1][0];
}

function pickCardOfRarity(
  rarity: CardRarity,
  collection: CollectionMap,
  random: () => number,
): CardId {
  const pool = ALL_CARDS.filter((c) => c.rarity === rarity);
  const lockedPool = pool.filter((c) => !collection[c.id].unlocked);
  // Slightly favor unowned cards within the rolled rarity so players steadily discover the roster
  const chooseLocked = lockedPool.length > 0 && random() < 0.65;
  const source = chooseLocked ? lockedPool : pool;
  const idx = Math.floor(random() * source.length);
  return source[Math.min(source.length - 1, Math.max(0, idx))].id;
}

function rollChestDrops(
  next: ProgressionState,
  tierId: ChestTierId,
  random: () => number,
): OpenChestResult {
  const chest = CHESTS[tierId];
  next.chestsOpened += 1;

  const forcePityMythic =
    tierId === 'mythic' && next.vaultOpensWithoutMythic >= MYTHIC_VAULT_PITY_THRESHOLD - 1;

  const pulls: ChestCardPull[] = [];
  let gotMythic = false;

  for (let i = 0; i < chest.cardDrops; i++) {
    let rarity: CardRarity;
    if (forcePityMythic && i === chest.cardDrops - 1 && !gotMythic) {
      rarity = 'mythic';
    } else {
      const floor = i < chest.guaranteedFloorCount ? chest.guaranteedFloor : null;
      rarity = pickRarityFromWeights(chest.weights, floor, random);
    }

    if (rarity === 'mythic') {
      gotMythic = true;
    }

    const cardId = pickCardOfRarity(rarity, next.collection, random);
    const ownership = next.collection[cardId];
    const isNewUnlock = !ownership.unlocked;

    if (isNewUnlock) {
      ownership.unlocked = true;
      ownership.level = 1;
    } else {
      ownership.copies += 1;
    }

    pulls.push({
      cardId,
      rarity: CARDS[cardId].rarity,
      isNewUnlock,
      copiesAdded: isNewUnlock ? 0 : 1,
      copiesAfter: ownership.copies,
      levelAfter: ownership.level,
    });
  }

  if (tierId === 'mythic') {
    next.vaultOpensWithoutMythic = gotMythic ? 0 : next.vaultOpensWithoutMythic + 1;
  }

  return {
    chest,
    pulls,
    nextState: next,
    gotMythic,
  };
}

export function openChest(
  state: ProgressionState,
  tierId: ChestTierId,
  random: () => number = Math.random,
): OpenChestResult | null {
  const chest = CHESTS[tierId];
  if (state.coins < chest.coinCost) {
    return null;
  }
  const next = cloneProgression(state);
  next.coins -= chest.coinCost;
  return rollChestDrops(next, tierId, random);
}

/** Opens an earned reward chest (e.g. 3-win chest) at zero coin cost using the exact honest drop odds. */
export function openFreeChest(
  state: ProgressionState,
  tierId: ChestTierId = 'wooden',
  random: () => number = Math.random,
): OpenChestResult {
  const next = cloneProgression(state);
  return rollChestDrops(next, tierId, random);
}

export function canUpgradeCard(state: ProgressionState, cardId: CardId): boolean {
  const entry = state.collection[cardId];
  if (!entry || !entry.unlocked || entry.level >= MAX_CARD_LEVEL) return false;
  const req = getUpgradeRequirements(CARDS[cardId].rarity, entry.level);
  if (!req) return false;
  return entry.copies >= req.copiesNeeded && state.coins >= req.coinsNeeded;
}

export function upgradeCard(state: ProgressionState, cardId: CardId): ProgressionState | null {
  if (!canUpgradeCard(state, cardId)) return null;
  const req = getUpgradeRequirements(CARDS[cardId].rarity, state.collection[cardId].level);
  if (!req) return null;

  const next = cloneProgression(state);
  const entry = next.collection[cardId];
  next.coins -= req.coinsNeeded;
  entry.copies -= req.copiesNeeded;
  entry.level += 1;
  return next;
}

export function calculateMatchCoinReward(params: {
  mode: 'bot' | 'mp';
  difficulty?: 'easy' | 'medium' | 'hard';
  won: boolean;
  draw: boolean;
  crowns: number;
}): { total: number; baseCoins: number; crownCoins: number } {
  const crownCoins = Math.max(0, params.crowns) * MATCH_REWARDS.perCrown;
  let baseCoins: number;
  if (params.draw) {
    baseCoins = MATCH_REWARDS.drawBonus;
  } else if (params.mode === 'mp') {
    baseCoins = params.won ? MATCH_REWARDS.mpWin : MATCH_REWARDS.mpLoss;
  } else {
    const diff = params.difficulty ?? 'medium';
    baseCoins = params.won ? MATCH_REWARDS.botWin[diff] : MATCH_REWARDS.botLoss[diff];
  }
  return {
    total: baseCoins + crownCoins,
    baseCoins,
    crownCoins,
  };
}

export function getUnlockedCount(state: ProgressionState): number {
  return ALL_CARDS.filter((c) => state.collection[c.id]?.unlocked).length;
}

export function getUpgradeableCount(state: ProgressionState): number {
  return ALL_CARDS.filter((c) => canUpgradeCard(state, c.id)).length;
}

export function getCardLevelsMap(state: ProgressionState): Partial<Record<CardId, number>> {
  const levels: Partial<Record<CardId, number>> = {};
  for (const c of ALL_CARDS) {
    const entry = state.collection[c.id];
    if (entry?.unlocked && entry.level > 1) {
      levels[c.id] = entry.level;
    }
  }
  return levels;
}
