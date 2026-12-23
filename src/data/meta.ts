import type { BotDifficulty } from '../ai/bot';
import type { ArenaThemePalette } from '../render/arenaRenderer';

export type ArenaId = 'sunbaked_oasis' | 'canyon_mirage' | 'twilight_dunes' | 'obsidian_citadel';

export interface ArenaDefinition {
  readonly id: ArenaId;
  readonly number: number;
  readonly name: string;
  readonly tagline: string;
  readonly winsRequired: number;
  readonly theme: ArenaThemePalette;
  readonly bannerGradient: string;
  readonly previewAccent: string;
}

export const ARENAS: readonly ArenaDefinition[] = [
  {
    id: 'sunbaked_oasis',
    number: 1,
    name: 'Sunbaked Oasis',
    tagline: 'Golden dunes and clear desert springs',
    winsRequired: 0,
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

export const DAILY_REWARD_AMOUNTS: readonly number[] = [30, 45, 60, 80, 100, 125, 175];

export const MAX_MATCH_HISTORY = 20;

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
  selectedArenaId: ArenaId;
  dailyReward: {
    lastClaimDate: string | null;
    streak: number; // 0..7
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

export function getUnlockedArenas(wins: number): ArenaDefinition[] {
  const safeWins = Math.max(0, Math.floor(wins));
  return ARENAS.filter((a) => safeWins >= a.winsRequired);
}

export function getNextLockedArena(wins: number): ArenaDefinition | null {
  const safeWins = Math.max(0, Math.floor(wins));
  return ARENAS.find((a) => safeWins < a.winsRequired) ?? null;
}

export function getActiveArena(wins: number, selectedArenaId: string): ArenaDefinition {
  const candidate = getArenaById(selectedArenaId);
  return wins >= candidate.winsRequired ? candidate : ARENAS[0];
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

  // Always include a battle/crown quest as slot 0 for immediate playability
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
    selectedArenaId: 'sunbaked_oasis',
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

  if (typeof obj.selectedArenaId === 'string') {
    base.selectedArenaId = getArenaById(obj.selectedArenaId).id;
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
  const prevKey = getPreviousDateKey(dateKey);
  const nextStreakDay = lastClaimDate === prevKey && streak > 0 ? (streak % 7) + 1 : 1;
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
  timestamp?: number;
}

export function recordMatchInMeta(
  meta: MetaState,
  input: RecordMatchInput,
  dateKey: string = getLocalDateKey(),
): { nextMeta: MetaState; newlyCompletedQuests: DailyQuest[] } {
  const prevEnsured = ensureDailyQuests(meta, dateKey);
  const prevCompleted = new Set(prevEnsured.dailyQuests.items.filter((q) => q.progress >= q.target).map((q) => q.id));

  let next = advanceQuests(prevEnsured, 'play_matches', 1, dateKey);
  if (input.outcome === 'win') {
    next = advanceQuests(next, 'win_matches', 1, dateKey);
  }
  if (input.crowns > 0) {
    next = advanceQuests(next, 'claim_crowns', input.crowns, dateKey);
  }

  const wins = next.stats.wins + (input.outcome === 'win' ? 1 : 0);
  const losses = next.stats.losses + (input.outcome === 'loss' ? 1 : 0);
  const draws = next.stats.draws + (input.outcome === 'draw' ? 1 : 0);
  const currentStreak = input.outcome === 'win' ? next.stats.currentStreak + 1 : 0;
  const bestStreak = Math.max(next.stats.bestStreak, currentStreak);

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
    coinsEarned: Math.max(0, Math.floor(input.coinsEarned)),
    arenaId: input.arenaId,
  };

  next = {
    ...next,
    stats: {
      ...next.stats,
      totalMatches: next.stats.totalMatches + 1,
      wins,
      losses,
      draws,
      currentStreak,
      bestStreak,
      totalCrowns: next.stats.totalCrowns + Math.max(0, Math.floor(input.crowns)),
      totalCoinsEarned: next.stats.totalCoinsEarned + Math.max(0, Math.floor(input.coinsEarned)),
    },
    history: [entry, ...next.history].slice(0, MAX_MATCH_HISTORY),
  };

  const newlyCompletedQuests = next.dailyQuests.items.filter(
    (q) => !q.claimed && q.progress >= q.target && !prevCompleted.has(q.id),
  );
  return { nextMeta: next, newlyCompletedQuests };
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
