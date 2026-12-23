import type { BotDifficulty } from '../ai/bot';
import type { ArenaThemePalette } from '../render/arenaRenderer';
import { CARDS, type CardId } from './cards';

export type ArenaId = 'sunbaked_oasis' | 'canyon_mirage' | 'twilight_dunes' | 'obsidian_citadel';
export type TowerSkinId = 'classic_sandstone' | 'oasis_azure' | 'gilded_sun' | 'obsidian_ember';
export type EmoteId = 'salute' | 'gg' | 'fire' | 'crown' | 'cactus_flex';

export interface ArenaDefinition {
  readonly id: ArenaId;
  readonly number: number;
  readonly name: string;
  readonly tagline: string;
  readonly winsRequired: number;
  readonly trophiesRequired: number;
  readonly theme: ArenaThemePalette;
  readonly bannerGradient: string;
  readonly previewAccent: string;
}

export interface TowerSkinDefinition {
  readonly id: TowerSkinId;
  readonly name: string;
  readonly trophiesRequired: number;
  readonly baseColor: string;
  readonly baseStroke: string;
  readonly trimColor: string;
  readonly crestColor: string;
  readonly crownColor: string;
  readonly canopyColor: string;
}

export interface EmoteDefinition {
  readonly id: EmoteId;
  readonly label: string;
  readonly symbol: string;
  readonly trophiesRequired: number;
  readonly bg: string;
  readonly border: string;
}

export type TrophyReward =
  | { kind: 'card'; cardId: CardId; label: string }
  | { kind: 'arena'; arenaId: ArenaId; label: string }
  | { kind: 'tower_skin'; skinId: TowerSkinId; label: string }
  | { kind: 'emote'; emoteId: EmoteId; label: string }
  | { kind: 'coins'; amount: number; label: string };

export interface TrophyMilestone {
  readonly id: string;
  readonly trophies: number;
  readonly reward: TrophyReward;
}

export const ARENAS: readonly ArenaDefinition[] = [
  {
    id: 'sunbaked_oasis',
    number: 1,
    name: 'Sunbaked Oasis',
    tagline: 'Golden dunes and clear desert springs',
    winsRequired: 0,
    trophiesRequired: 0,
    bannerGradient: 'linear-gradient(160deg, #f3d296 0%, #dfab63 100%)',
    previewAccent: '#2596be',
    theme: {
      id: 'sunbaked_oasis',
      bgOuter: '#B88446',
      tileA: '#E8C98F',
      tileB: '#E0BE81',
      laneTint: 'rgba(182, 130, 68, 0.25)',
      lineTint: 'rgba(120, 72, 28, 0.18)',
      bankColor: '#C6975B',
      riverA: '#1CA9C9',
      riverB: '#2596BE',
      bridgeWood: '#8B5A2B',
      bridgeTrim: '#5C3A21',
      rippleColor: 'rgba(224, 242, 254, 0.55)',
    },
  },
  {
    id: 'canyon_mirage',
    number: 2,
    name: 'Canyon Mirage',
    tagline: 'Red terracotta cliffs and turquoise rapids',
    winsRequired: 2,
    trophiesRequired: 60,
    bannerGradient: 'linear-gradient(160deg, #f4c2a1 0%, #d47c54 100%)',
    previewAccent: '#0d9488',
    theme: {
      id: 'canyon_mirage',
      bgOuter: '#8E4A2F',
      tileA: '#E3A982',
      tileB: '#D8976F',
      laneTint: 'rgba(140, 62, 34, 0.24)',
      lineTint: 'rgba(92, 38, 20, 0.2)',
      bankColor: '#A9603F',
      riverA: '#14B8A6',
      riverB: '#0F766E',
      bridgeWood: '#6E3F26',
      bridgeTrim: '#422414',
      rippleColor: 'rgba(204, 251, 241, 0.55)',
    },
  },
  {
    id: 'twilight_dunes',
    number: 3,
    name: 'Twilight Dunes',
    tagline: 'Warm dusk sands under violet skies',
    winsRequired: 5,
    trophiesRequired: 210,
    bannerGradient: 'linear-gradient(160deg, #e7c5d8 0%, #9f709c 100%)',
    previewAccent: '#7c3aed',
    theme: {
      id: 'twilight_dunes',
      bgOuter: '#5D4468',
      tileA: '#CFB1C6',
      tileB: '#C3A0B8',
      laneTint: 'rgba(96, 62, 112, 0.22)',
      lineTint: 'rgba(66, 38, 80, 0.2)',
      bankColor: '#8B6B8A',
      riverA: '#6366F1',
      riverB: '#4338CA',
      bridgeWood: '#5A4132',
      bridgeTrim: '#342219',
      rippleColor: 'rgba(224, 231, 255, 0.5)',
    },
  },
  {
    id: 'obsidian_citadel',
    number: 4,
    name: 'Obsidian Citadel',
    tagline: 'Basalt courts lit by molten gold',
    winsRequired: 10,
    trophiesRequired: 400,
    bannerGradient: 'linear-gradient(160deg, #d8c8a8 0%, #6b5e54 100%)',
    previewAccent: '#f59e0b',
    theme: {
      id: 'obsidian_citadel',
      bgOuter: '#3B3430',
      tileA: '#9E9082',
      tileB: '#8E8072',
      laneTint: 'rgba(54, 42, 34, 0.28)',
      lineTint: 'rgba(245, 158, 11, 0.2)',
      bankColor: '#5B4E44',
      riverA: '#D97706',
      riverB: '#B45309',
      bridgeWood: '#4A3828',
      bridgeTrim: '#261B12',
      rippleColor: 'rgba(254, 243, 199, 0.55)',
    },
  },
];

export const TOWER_SKINS: readonly TowerSkinDefinition[] = [
  {
    id: 'classic_sandstone',
    name: 'Sandstone',
    trophiesRequired: 0,
    baseColor: '#C99E67',
    baseStroke: '#593A1E',
    trimColor: '#78350F',
    crestColor: '#EAB308',
    crownColor: '#F59E0B',
    canopyColor: '#3B8E44',
  },
  {
    id: 'oasis_azure',
    name: 'Oasis Tile',
    trophiesRequired: 120,
    baseColor: '#99F6E4',
    baseStroke: '#0F766E',
    trimColor: '#115E59',
    crestColor: '#2DD4BF',
    crownColor: '#38BDF8',
    canopyColor: '#0D9488',
  },
  {
    id: 'gilded_sun',
    name: 'Gilded Sun',
    trophiesRequired: 260,
    baseColor: '#FDE68A',
    baseStroke: '#92400E',
    trimColor: '#B45309',
    crestColor: '#F59E0B',
    crownColor: '#FEF08A',
    canopyColor: '#15803D',
  },
  {
    id: 'obsidian_ember',
    name: 'Obsidian Ember',
    trophiesRequired: 450,
    baseColor: '#57534E',
    baseStroke: '#1C1917',
    trimColor: '#B91C1C',
    crestColor: '#F97316',
    crownColor: '#FB923C',
    canopyColor: '#7F1D1D',
  },
];

export const EMOTES: readonly EmoteDefinition[] = [
  { id: 'salute', label: 'Ready!', symbol: '🌵', trophiesRequired: 0, bg: '#ECFDF5', border: '#10B981' },
  { id: 'gg', label: 'GG!', symbol: '🤝', trophiesRequired: 45, bg: '#EFF6FF', border: '#2563EB' },
  { id: 'fire', label: 'Spicy!', symbol: '🔥', trophiesRequired: 150, bg: '#FFF7ED', border: '#EA580C' },
  { id: 'crown', label: 'Crown!', symbol: '👑', trophiesRequired: 350, bg: '#FEFCE8', border: '#CA8A04' },
  { id: 'cactus_flex', label: 'Legend!', symbol: '⚡', trophiesRequired: 550, bg: '#F5F3FF', border: '#7C3AED' },
];

export const TROPHY_ROAD: readonly TrophyMilestone[] = [
  { id: 'tr_30', trophies: 30, reward: { kind: 'card', cardId: 'gale_vulture', label: 'Gale Vulture' } },
  { id: 'tr_45', trophies: 45, reward: { kind: 'emote', emoteId: 'gg', label: 'GG! Emote' } },
  { id: 'tr_60', trophies: 60, reward: { kind: 'arena', arenaId: 'canyon_mirage', label: 'Canyon Mirage Arena' } },
  { id: 'tr_90', trophies: 90, reward: { kind: 'card', cardId: 'dash_lizard', label: 'Dash Lizard' } },
  { id: 'tr_120', trophies: 120, reward: { kind: 'tower_skin', skinId: 'oasis_azure', label: 'Oasis Tile Tower' } },
  { id: 'tr_150', trophies: 150, reward: { kind: 'emote', emoteId: 'fire', label: 'Spicy! Emote' } },
  { id: 'tr_180', trophies: 180, reward: { kind: 'card', cardId: 'oasis_spring', label: 'Oasis Spring' } },
  { id: 'tr_210', trophies: 210, reward: { kind: 'arena', arenaId: 'twilight_dunes', label: 'Twilight Dunes Arena' } },
  { id: 'tr_260', trophies: 260, reward: { kind: 'tower_skin', skinId: 'gilded_sun', label: 'Gilded Sun Tower' } },
  { id: 'tr_300', trophies: 300, reward: { kind: 'card', cardId: 'camel_lancer', label: 'Camel Lancer' } },
  { id: 'tr_350', trophies: 350, reward: { kind: 'emote', emoteId: 'crown', label: 'Crown! Emote' } },
  { id: 'tr_400', trophies: 400, reward: { kind: 'arena', arenaId: 'obsidian_citadel', label: 'Obsidian Citadel Arena' } },
  { id: 'tr_450', trophies: 450, reward: { kind: 'tower_skin', skinId: 'obsidian_ember', label: 'Obsidian Ember Tower' } },
  { id: 'tr_500', trophies: 500, reward: { kind: 'card', cardId: 'solar_phoenix', label: 'Solar Phoenix' } },
  { id: 'tr_550', trophies: 550, reward: { kind: 'emote', emoteId: 'cactus_flex', label: 'Legend! Emote' } },
  { id: 'tr_650', trophies: 650, reward: { kind: 'coins', amount: 300, label: '300 Coins' } },
];

export const DAILY_REWARD_AMOUNTS: readonly number[] = [30, 45, 60, 80, 100, 125, 175];
export const WIN_CHEST_TARGET = 3;
export const MIN_MP_REWARD_DURATION_SEC = 15;
export const MAX_MATCH_HISTORY = 20;

export const CARD_MASTERY_THRESHOLDS = [0, 5, 15, 30, 60] as const;

export interface CardMasteryInfo {
  level: number; // 0..4 (Lv.3 unlocks golden border + golden spawn sparks; Lv.4 sunburst)
  plays: number;
  currentFloor: number;
  nextTarget: number | null;
  progress: number; // 0..1
  hasGoldBorder: boolean;
  label: string;
}

export function getCardMasteryInfo(plays: number): CardMasteryInfo {
  const safe = Math.max(0, Math.floor(plays));
  let level = 0;
  for (let i = 1; i < CARD_MASTERY_THRESHOLDS.length; i++) {
    if (safe >= CARD_MASTERY_THRESHOLDS[i]) level = i;
  }
  const currentFloor = CARD_MASTERY_THRESHOLDS[level];
  const nextTarget = level < CARD_MASTERY_THRESHOLDS.length - 1 ? CARD_MASTERY_THRESHOLDS[level + 1] : null;
  const progress = nextTarget ? Math.max(0, Math.min(1, (safe - currentFloor) / (nextTarget - currentFloor))) : 1;
  const labels = ['Unranked', 'Bronze', 'Silver', 'Gold', 'Sunburst'];
  return {
    level,
    plays: safe,
    currentFloor,
    nextTarget,
    progress,
    hasGoldBorder: level >= 3,
    label: labels[level],
  };
}

export function getWinStreakBonus(streak: number): number {
  const safe = Math.max(0, Math.floor(streak));
  if (safe < 2) return 0;
  return Math.min(40, (safe - 1) * 10);
}

export function getRankTitle(trophies: number): string {
  if (trophies >= 550) return 'Thorn Legend';
  if (trophies >= 400) return 'Citadel Master';
  if (trophies >= 260) return 'Dune Champion';
  if (trophies >= 120) return 'Canyon Knight';
  if (trophies >= 45) return 'Oasis Scout';
  return 'Sand Sprout';
}

export function getTrophyDelta(
  currentTrophies: number,
  outcome: 'win' | 'loss' | 'draw',
  mode: 'bot' | 'mp',
  eligible = true,
): number {
  if (!eligible) return 0;
  if (outcome === 'draw') return 2;
  const mult = mode === 'mp' ? 1.15 : 1;
  if (outcome === 'win') {
    const base = currentTrophies < 200 ? 30 : currentTrophies < 500 ? 28 : 26;
    return Math.round(base * mult);
  }
  // Low ranks lose very few trophies so beginners always feel progress
  const penalty = currentTrophies < 100 ? 3 : currentTrophies < 200 ? 6 : currentTrophies < 500 ? 12 : 20;
  const clamped = Math.min(Math.max(0, currentTrophies), penalty);
  return clamped === 0 ? 0 : -clamped;
}

export type QuestKind = 'play_matches' | 'win_matches' | 'claim_crowns' | 'open_chests' | 'upgrade_cards';

export interface DailyQuest {
  id: string;
  kind: QuestKind;
  title: string;
  target: number;
  progress: number;
  rewardCoins: number;
  claimed: boolean;
}

export interface MatchHistoryEntry {
  id: string;
  timestamp: number;
  mode: 'bot' | 'mp';
  difficulty?: BotDifficulty;
  opponentName: string;
  outcome: 'win' | 'loss' | 'draw';
  crowns: number;
  opponentCrowns: number;
  durationSec: number;
  coinsEarned: number;
  trophyDelta: number;
  arenaId: ArenaId;
}

export interface PlayerStats {
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  currentStreak: number;
  bestStreak: number;
  totalCrowns: number;
  totalCoinsEarned: number;
  chestsOpened: number;
  cardsUpgraded: number;
}

export interface MetaState {
  trophies: number;
  bestTrophies: number;
  claimedTrophyMilestones: string[];
  winChestProgress: number; // 0..WIN_CHEST_TARGET-1
  winChestsReady: number; // Earned free chests waiting to open
  selectedArenaId: ArenaId;
  selectedTowerSkinId: TowerSkinId;
  selectedEmoteId: EmoteId;
  cardMastery: Partial<Record<CardId, number>>;
  dailyReward: {
    lastClaimDate: string | null;
    streak: number; // 0..7 (never resets on missed days!)
  };
  dailyQuests: {
    dateKey: string;
    items: DailyQuest[];
  };
  stats: PlayerStats;
  history: MatchHistoryEntry[];
}

export function getLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPreviousDateKey(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  dt.setDate(dt.getDate() - 1);
  return getLocalDateKey(dt);
}

export function getArenaById(id: string): ArenaDefinition {
  return ARENAS.find((a) => a.id === id) ?? ARENAS[0];
}

export function getTowerSkinById(id: string): TowerSkinDefinition {
  return TOWER_SKINS.find((s) => s.id === id) ?? TOWER_SKINS[0];
}

export function getEmoteById(id: string): EmoteDefinition {
  return EMOTES.find((e) => e.id === id) ?? EMOTES[0];
}

export function isArenaUnlocked(arena: ArenaDefinition, wins: number, trophies = 0): boolean {
  return wins >= arena.winsRequired || trophies >= arena.trophiesRequired;
}

export function getUnlockedArenas(wins: number, trophies = 0): ArenaDefinition[] {
  const safeWins = Math.max(0, Math.floor(wins));
  const safeTrophies = Math.max(0, Math.floor(trophies));
  return ARENAS.filter((a) => isArenaUnlocked(a, safeWins, safeTrophies));
}

export function getNextLockedArena(wins: number, trophies = 0): ArenaDefinition | null {
  const safeWins = Math.max(0, Math.floor(wins));
  const safeTrophies = Math.max(0, Math.floor(trophies));
  return ARENAS.find((a) => !isArenaUnlocked(a, safeWins, safeTrophies)) ?? null;
}

export function getActiveArena(wins: number, selectedArenaId: string, trophies = 0): ArenaDefinition {
  const candidate = getArenaById(selectedArenaId);
  return isArenaUnlocked(candidate, wins, trophies) ? candidate : ARENAS[0];
}

export function getUnlockedTowerSkins(trophies: number): TowerSkinDefinition[] {
  return TOWER_SKINS.filter((s) => trophies >= s.trophiesRequired);
}

export function getActiveTowerSkin(trophies: number, selectedSkinId: string): TowerSkinDefinition {
  const candidate = getTowerSkinById(selectedSkinId);
  return trophies >= candidate.trophiesRequired ? candidate : TOWER_SKINS[0];
}

export function getUnlockedEmotes(trophies: number): EmoteDefinition[] {
  return EMOTES.filter((e) => trophies >= e.trophiesRequired);
}

export function getClaimableTrophyMilestones(meta: Pick<MetaState, 'bestTrophies' | 'trophies' | 'claimedTrophyMilestones'>): TrophyMilestone[] {
  const peak = Math.max(meta.trophies, meta.bestTrophies);
  const claimed = new Set(meta.claimedTrophyMilestones);
  return TROPHY_ROAD.filter((m) => peak >= m.trophies && !claimed.has(m.id));
}

export function getNextTrophyMilestone(meta: Pick<MetaState, 'bestTrophies' | 'trophies' | 'claimedTrophyMilestones'>): TrophyMilestone | null {
  const claimed = new Set(meta.claimedTrophyMilestones);
  return TROPHY_ROAD.find((m) => !claimed.has(m.id)) ?? null;
}

export function claimTrophyMilestone(
  meta: MetaState,
  milestoneId: string,
): { nextMeta: MetaState; milestone: TrophyMilestone } | null {
  const milestone = TROPHY_ROAD.find((m) => m.id === milestoneId);
  if (!milestone) return null;
  const peak = Math.max(meta.trophies, meta.bestTrophies);
  if (peak < milestone.trophies || meta.claimedTrophyMilestones.includes(milestone.id)) {
    return null;
  }

  const nextMeta: MetaState = {
    ...meta,
    claimedTrophyMilestones: [...meta.claimedTrophyMilestones, milestone.id],
    stats:
      milestone.reward.kind === 'coins'
        ? { ...meta.stats, totalCoinsEarned: meta.stats.totalCoinsEarned + milestone.reward.amount }
        : meta.stats,
  };
  return { nextMeta, milestone };
}

export function consumeWinChest(meta: MetaState): MetaState | null {
  if (meta.winChestsReady <= 0) return null;
  return {
    ...meta,
    winChestsReady: meta.winChestsReady - 1,
  };
}

const QUEST_POOL: ReadonlyArray<{
  kind: QuestKind;
  title: (target: number) => string;
  targets: readonly number[];
  rewardPerUnit: number;
  baseReward: number;
}> = [
  {
    kind: 'play_matches',
    title: (t) => `Play ${t} ${t === 1 ? 'Match' : 'Matches'}`,
    targets: [2, 3],
    rewardPerUnit: 15,
    baseReward: 20,
  },
  {
    kind: 'win_matches',
    title: (t) => `Win ${t} ${t === 1 ? 'Battle' : 'Battles'}`,
    targets: [1, 2],
    rewardPerUnit: 30,
    baseReward: 25,
  },
  {
    kind: 'claim_crowns',
    title: (t) => `Claim ${t} Crowns`,
    targets: [3, 5],
    rewardPerUnit: 10,
    baseReward: 20,
  },
  {
    kind: 'open_chests',
    title: (t) => `Open ${t} ${t === 1 ? 'Chest' : 'Chests'}`,
    targets: [1],
    rewardPerUnit: 40,
    baseReward: 15,
  },
  {
    kind: 'upgrade_cards',
    title: (t) => `Upgrade ${t} ${t === 1 ? 'Card' : 'Cards'}`,
    targets: [1],
    rewardPerUnit: 35,
    baseReward: 15,
  },
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function generateDailyQuests(dateKey: string): DailyQuest[] {
  const seed = hashString(dateKey);
  const picked: number[] = [];
  let cursor = seed;

  picked.push(cursor % 3);
  cursor = Math.imul(cursor ^ 0x9e3779b9, 2654435761) >>> 0;

  while (picked.length < 3) {
    const idx = cursor % QUEST_POOL.length;
    if (!picked.includes(idx)) picked.push(idx);
    cursor = Math.imul(cursor ^ 0x85ebca6b, 2246822507) >>> 0;
  }

  return picked.map((poolIdx, slot) => {
    const tpl = QUEST_POOL[poolIdx];
    const tIdx = (hashString(`${dateKey}:${slot}`) >>> 0) % tpl.targets.length;
    const target = tpl.targets[tIdx];
    const rewardCoins = tpl.baseReward + target * tpl.rewardPerUnit;
    return {
      id: `${dateKey}:${tpl.kind}:${slot}`,
      kind: tpl.kind,
      title: tpl.title(target),
      target,
      progress: 0,
      rewardCoins,
      claimed: false,
    };
  });
}

export function createInitialStats(): PlayerStats {
  return {
    totalMatches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    currentStreak: 0,
    bestStreak: 0,
    totalCrowns: 0,
    totalCoinsEarned: 0,
    chestsOpened: 0,
    cardsUpgraded: 0,
  };
}

export function createInitialMetaState(dateKey: string = getLocalDateKey()): MetaState {
  return {
    trophies: 0,
    bestTrophies: 0,
    claimedTrophyMilestones: [],
    winChestProgress: 0,
    winChestsReady: 0,
    selectedArenaId: 'sunbaked_oasis',
    selectedTowerSkinId: 'classic_sandstone',
    selectedEmoteId: 'salute',
    cardMastery: {},
    dailyReward: {
      lastClaimDate: null,
      streak: 0,
    },
    dailyQuests: {
      dateKey,
      items: generateDailyQuests(dateKey),
    },
    stats: createInitialStats(),
    history: [],
  };
}

function toNonNegInt(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
}

export function sanitizeMetaState(raw: unknown, dateKey: string = getLocalDateKey()): MetaState {
  const base = createInitialMetaState(dateKey);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  base.trophies = toNonNegInt(obj.trophies, 0);
  base.bestTrophies = Math.max(base.trophies, toNonNegInt(obj.bestTrophies, base.trophies));

  if (Array.isArray(obj.claimedTrophyMilestones)) {
    const validIds = new Set(TROPHY_ROAD.map((m) => m.id));
    base.claimedTrophyMilestones = obj.claimedTrophyMilestones.filter(
      (id): id is string => typeof id === 'string' && validIds.has(id),
    );
  }

  base.winChestProgress = Math.min(WIN_CHEST_TARGET - 1, toNonNegInt(obj.winChestProgress, 0));
  base.winChestsReady = toNonNegInt(obj.winChestsReady, 0);

  if (typeof obj.selectedArenaId === 'string') {
    base.selectedArenaId = getArenaById(obj.selectedArenaId).id;
  }
  if (typeof obj.selectedTowerSkinId === 'string') {
    base.selectedTowerSkinId = getTowerSkinById(obj.selectedTowerSkinId).id;
  }
  if (typeof obj.selectedEmoteId === 'string') {
    base.selectedEmoteId = getEmoteById(obj.selectedEmoteId).id;
  }

  if (obj.cardMastery && typeof obj.cardMastery === 'object') {
    const cm = obj.cardMastery as Record<string, unknown>;
    const sanitized: Partial<Record<CardId, number>> = {};
    for (const key of Object.keys(cm)) {
      if (Object.prototype.hasOwnProperty.call(CARDS, key)) {
        const val = toNonNegInt(cm[key], 0);
        if (val > 0) sanitized[key as CardId] = val;
      }
    }
    base.cardMastery = sanitized;
  }

  if (obj.dailyReward && typeof obj.dailyReward === 'object') {
    const dr = obj.dailyReward as Record<string, unknown>;
    base.dailyReward = {
      lastClaimDate: typeof dr.lastClaimDate === 'string' ? dr.lastClaimDate : null,
      streak: Math.min(7, toNonNegInt(dr.streak, 0)),
    };
  }

  if (obj.dailyQuests && typeof obj.dailyQuests === 'object') {
    const dq = obj.dailyQuests as Record<string, unknown>;
    if (dq.dateKey === dateKey && Array.isArray(dq.items) && dq.items.length > 0) {
      const validKinds: Set<string> = new Set([
        'play_matches',
        'win_matches',
        'claim_crowns',
        'open_chests',
        'upgrade_cards',
      ]);
      const parsed: DailyQuest[] = [];
      for (const item of dq.items) {
        if (!item || typeof item !== 'object') continue;
        const q = item as Record<string, unknown>;
        if (typeof q.id !== 'string' || typeof q.kind !== 'string' || !validKinds.has(q.kind)) continue;
        const target = Math.max(1, toNonNegInt(q.target, 1));
        parsed.push({
          id: q.id,
          kind: q.kind as QuestKind,
          title: typeof q.title === 'string' ? q.title : 'Daily Quest',
          target,
          progress: Math.min(target, toNonNegInt(q.progress, 0)),
          rewardCoins: Math.max(10, toNonNegInt(q.rewardCoins, 30)),
          claimed: q.claimed === true,
        });
      }
      if (parsed.length > 0) {
        base.dailyQuests = { dateKey, items: parsed };
      }
    }
  }

  if (obj.stats && typeof obj.stats === 'object') {
    const st = obj.stats as Record<string, unknown>;
    base.stats = {
      totalMatches: toNonNegInt(st.totalMatches),
      wins: toNonNegInt(st.wins),
      losses: toNonNegInt(st.losses),
      draws: toNonNegInt(st.draws),
      currentStreak: toNonNegInt(st.currentStreak),
      bestStreak: toNonNegInt(st.bestStreak),
      totalCrowns: toNonNegInt(st.totalCrowns),
      totalCoinsEarned: toNonNegInt(st.totalCoinsEarned),
      chestsOpened: toNonNegInt(st.chestsOpened),
      cardsUpgraded: toNonNegInt(st.cardsUpgraded),
    };
    // Backfill trophies gracefully for existing Phase 4 saves that had wins before Trophy Road existed
    if (obj.trophies === undefined && base.stats.wins > 0) {
      base.trophies = base.stats.wins * 20;
      base.bestTrophies = base.trophies;
    }
  }

  if (Array.isArray(obj.history)) {
    const list: MatchHistoryEntry[] = [];
    for (const item of obj.history) {
      if (!item || typeof item !== 'object') continue;
      const h = item as Record<string, unknown>;
      const outcome = h.outcome === 'win' || h.outcome === 'loss' || h.outcome === 'draw' ? h.outcome : null;
      if (!outcome) continue;
      const mode = h.mode === 'mp' ? 'mp' : 'bot';
      const difficulty =
        h.difficulty === 'easy' || h.difficulty === 'medium' || h.difficulty === 'hard' ? h.difficulty : undefined;
      list.push({
        id: typeof h.id === 'string' ? h.id : `${toNonNegInt(h.timestamp)}-${list.length}`,
        timestamp: toNonNegInt(h.timestamp, Date.now()),
        mode,
        difficulty,
        opponentName: typeof h.opponentName === 'string' ? h.opponentName.slice(0, 24) : 'Opponent',
        outcome,
        crowns: Math.min(3, toNonNegInt(h.crowns)),
        opponentCrowns: Math.min(3, toNonNegInt(h.opponentCrowns)),
        durationSec: toNonNegInt(h.durationSec),
        coinsEarned: toNonNegInt(h.coinsEarned),
        trophyDelta: typeof h.trophyDelta === 'number' && Number.isFinite(h.trophyDelta) ? Math.round(h.trophyDelta) : 0,
        arenaId: getArenaById(typeof h.arenaId === 'string' ? h.arenaId : 'sunbaked_oasis').id,
      });
      if (list.length >= MAX_MATCH_HISTORY) break;
    }
    base.history = list;
  }

  return base;
}

export function ensureDailyQuests(meta: MetaState, dateKey: string = getLocalDateKey()): MetaState {
  if (meta.dailyQuests.dateKey === dateKey && meta.dailyQuests.items.length > 0) {
    return meta;
  }
  return {
    ...meta,
    dailyQuests: {
      dateKey,
      items: generateDailyQuests(dateKey),
    },
  };
}

/**
 * Forgiving daily reward: missing a day NEVER resets your streak!
 * Your progress simply pauses until the next day you claim.
 */
export function getNextDailyRewardInfo(
  meta: MetaState,
  dateKey: string = getLocalDateKey(),
): { claimable: boolean; nextStreakDay: number; coins: number } {
  const { lastClaimDate, streak } = meta.dailyReward;
  if (lastClaimDate === dateKey) {
    const currentDay = Math.max(1, Math.min(7, streak || 1));
    return {
      claimable: false,
      nextStreakDay: currentDay,
      coins: DAILY_REWARD_AMOUNTS[currentDay - 1],
    };
  }
  const nextStreakDay = streak > 0 ? (streak % 7) + 1 : 1;
  return {
    claimable: true,
    nextStreakDay,
    coins: DAILY_REWARD_AMOUNTS[nextStreakDay - 1],
  };
}

export function claimDailyReward(
  meta: MetaState,
  dateKey: string = getLocalDateKey(),
): { nextMeta: MetaState; coinsAwarded: number; streakDay: number } | null {
  const info = getNextDailyRewardInfo(meta, dateKey);
  if (!info.claimable) return null;

  const nextMeta: MetaState = {
    ...meta,
    dailyReward: {
      lastClaimDate: dateKey,
      streak: info.nextStreakDay,
    },
    stats: {
      ...meta.stats,
      totalCoinsEarned: meta.stats.totalCoinsEarned + info.coins,
    },
  };
  return { nextMeta, coinsAwarded: info.coins, streakDay: info.nextStreakDay };
}

function advanceQuests(meta: MetaState, kind: QuestKind, amount: number, dateKey: string): MetaState {
  if (amount <= 0) return ensureDailyQuests(meta, dateKey);
  const ensured = ensureDailyQuests(meta, dateKey);
  return {
    ...ensured,
    dailyQuests: {
      dateKey: ensured.dailyQuests.dateKey,
      items: ensured.dailyQuests.items.map((q) =>
        q.kind === kind && !q.claimed ? { ...q, progress: Math.min(q.target, q.progress + amount) } : q,
      ),
    },
  };
}

export interface RecordMatchInput {
  mode: 'bot' | 'mp';
  difficulty?: BotDifficulty;
  opponentName: string;
  outcome: 'win' | 'loss' | 'draw';
  crowns: number;
  opponentCrowns: number;
  durationSec: number;
  coinsEarned: number;
  arenaId: ArenaId;
  cardPlays?: Partial<Record<CardId, number>>;
  rewardsEligible?: boolean;
  timestamp?: number;
}

export function recordMatchInMeta(
  meta: MetaState,
  input: RecordMatchInput,
  dateKey: string = getLocalDateKey(),
): {
  nextMeta: MetaState;
  newlyCompletedQuests: DailyQuest[];
  trophyDelta: number;
  trophiesBefore: number;
  trophiesAfter: number;
  winChestEarned: boolean;
  masteryLevelUps: CardId[];
} {
  const eligible = input.rewardsEligible ?? true;
  const prevEnsured = ensureDailyQuests(meta, dateKey);
  const prevCompleted = new Set(prevEnsured.dailyQuests.items.filter((q) => q.progress >= q.target).map((q) => q.id));

  let next = prevEnsured;
  if (eligible) {
    next = advanceQuests(next, 'play_matches', 1, dateKey);
    if (input.outcome === 'win') {
      next = advanceQuests(next, 'win_matches', 1, dateKey);
    }
    if (input.crowns > 0) {
      next = advanceQuests(next, 'claim_crowns', input.crowns, dateKey);
    }
  }

  const trophiesBefore = next.trophies;
  const trophyDelta = getTrophyDelta(trophiesBefore, input.outcome, input.mode, eligible);
  const trophiesAfter = Math.max(0, trophiesBefore + trophyDelta);
  const bestTrophies = Math.max(next.bestTrophies, trophiesAfter);

  const wins = next.stats.wins + (input.outcome === 'win' ? 1 : 0);
  const losses = next.stats.losses + (input.outcome === 'loss' ? 1 : 0);
  const draws = next.stats.draws + (input.outcome === 'draw' ? 1 : 0);
  const currentStreak = eligible ? (input.outcome === 'win' ? next.stats.currentStreak + 1 : 0) : next.stats.currentStreak;
  const bestStreak = Math.max(next.stats.bestStreak, currentStreak);

  let winChestProgress = next.winChestProgress;
  let winChestsReady = next.winChestsReady;
  let winChestEarned = false;
  if (eligible && input.outcome === 'win') {
    winChestProgress += 1;
    if (winChestProgress >= WIN_CHEST_TARGET) {
      winChestProgress = 0;
      winChestsReady += 1;
      winChestEarned = true;
    }
  }

  const nextMastery: Partial<Record<CardId, number>> = { ...next.cardMastery };
  const masteryLevelUps: CardId[] = [];
  if (eligible && input.cardPlays) {
    for (const [cardId, count] of Object.entries(input.cardPlays) as Array<[CardId, number | undefined]>) {
      if (!count || count <= 0 || !Object.prototype.hasOwnProperty.call(CARDS, cardId)) continue;
      const before = getCardMasteryInfo(nextMastery[cardId] ?? 0).level;
      nextMastery[cardId] = (nextMastery[cardId] ?? 0) + Math.floor(count);
      const after = getCardMasteryInfo(nextMastery[cardId] ?? 0).level;
      if (after > before) masteryLevelUps.push(cardId);
    }
  }

  const entry: MatchHistoryEntry = {
    id: `${input.timestamp ?? Date.now()}-${next.stats.totalMatches + 1}`,
    timestamp: input.timestamp ?? Date.now(),
    mode: input.mode,
    difficulty: input.difficulty,
    opponentName: input.opponentName.slice(0, 24),
    outcome: input.outcome,
    crowns: Math.max(0, Math.min(3, Math.floor(input.crowns))),
    opponentCrowns: Math.max(0, Math.min(3, Math.floor(input.opponentCrowns))),
    durationSec: Math.max(0, Math.round(input.durationSec)),
    coinsEarned: eligible ? Math.max(0, Math.floor(input.coinsEarned)) : 0,
    trophyDelta,
    arenaId: input.arenaId,
  };

  next = {
    ...next,
    trophies: trophiesAfter,
    bestTrophies,
    winChestProgress,
    winChestsReady,
    cardMastery: nextMastery,
    stats: {
      ...next.stats,
      totalMatches: next.stats.totalMatches + 1,
      wins,
      losses,
      draws,
      currentStreak,
      bestStreak,
      totalCrowns: next.stats.totalCrowns + Math.max(0, Math.floor(input.crowns)),
      totalCoinsEarned: next.stats.totalCoinsEarned + (eligible ? Math.max(0, Math.floor(input.coinsEarned)) : 0),
    },
    history: [entry, ...next.history].slice(0, MAX_MATCH_HISTORY),
  };

  const newlyCompletedQuests = next.dailyQuests.items.filter(
    (q) => !q.claimed && q.progress >= q.target && !prevCompleted.has(q.id),
  );
  return {
    nextMeta: next,
    newlyCompletedQuests,
    trophyDelta,
    trophiesBefore,
    trophiesAfter,
    winChestEarned,
    masteryLevelUps,
  };
}

export function recordChestOpenedInMeta(meta: MetaState, dateKey: string = getLocalDateKey()): MetaState {
  const next = advanceQuests(meta, 'open_chests', 1, dateKey);
  return {
    ...next,
    stats: {
      ...next.stats,
      chestsOpened: next.stats.chestsOpened + 1,
    },
  };
}

export function recordCardUpgradeInMeta(meta: MetaState, dateKey: string = getLocalDateKey()): MetaState {
  const next = advanceQuests(meta, 'upgrade_cards', 1, dateKey);
  return {
    ...next,
    stats: {
      ...next.stats,
      cardsUpgraded: next.stats.cardsUpgraded + 1,
    },
  };
}

export function claimDailyQuest(
  meta: MetaState,
  questId: string,
  dateKey: string = getLocalDateKey(),
): { nextMeta: MetaState; coinsAwarded: number } | null {
  const ensured = ensureDailyQuests(meta, dateKey);
  const idx = ensured.dailyQuests.items.findIndex((q) => q.id === questId);
  if (idx === -1) return null;
  const quest = ensured.dailyQuests.items[idx];
  if (quest.claimed || quest.progress < quest.target) return null;

  const nextItems = ensured.dailyQuests.items.map((q, i) => (i === idx ? { ...q, claimed: true } : q));
  return {
    nextMeta: {
      ...ensured,
      dailyQuests: {
        dateKey: ensured.dailyQuests.dateKey,
        items: nextItems,
      },
      stats: {
        ...ensured.stats,
        totalCoinsEarned: ensured.stats.totalCoinsEarned + quest.rewardCoins,
      },
    },
    coinsAwarded: quest.rewardCoins,
  };
}
