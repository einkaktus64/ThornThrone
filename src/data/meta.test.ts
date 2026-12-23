import { describe, expect, it } from 'vitest';
import {
  ARENAS,
  DAILY_REWARD_AMOUNTS,
  MAX_MATCH_HISTORY,
  claimDailyQuest,
  claimDailyReward,
  createInitialMetaState,
  ensureDailyQuests,
  generateDailyQuests,
  getActiveArena,
  getNextDailyRewardInfo,
  getNextLockedArena,
  getUnlockedArenas,
  recordCardUpgradeInMeta,
  recordChestOpenedInMeta,
  recordMatchInMeta,
  sanitizeMetaState,
} from './meta';

describe('meta progression', () => {
  it('unlocks arenas progressively based on win count', () => {
    expect(getUnlockedArenas(0).map((a) => a.id)).toEqual(['sunbaked_oasis']);
    expect(getNextLockedArena(0)?.id).toBe('canyon_mirage');

    expect(getUnlockedArenas(2).map((a) => a.id)).toEqual(['sunbaked_oasis', 'canyon_mirage']);
    expect(getUnlockedArenas(5).length).toBe(3);
    expect(getUnlockedArenas(10).length).toBe(ARENAS.length);
    expect(getNextLockedArena(10)).toBeNull();

    // Locked selection gracefully falls back to Arena 1
    expect(getActiveArena(1, 'obsidian_citadel').id).toBe('sunbaked_oasis');
    expect(getActiveArena(10, 'obsidian_citadel').id).toBe('obsidian_citadel');
  });

  it('handles daily reward claiming, streak progression, double-claim block, and missed-day reset', () => {
    let meta = createInitialMetaState('2026-05-01');

    const day1 = claimDailyReward(meta, '2026-05-01');
    expect(day1).not.toBeNull();
    expect(day1!.streakDay).toBe(1);
    expect(day1!.coinsAwarded).toBe(DAILY_REWARD_AMOUNTS[0]);
    meta = day1!.nextMeta;

    // Cannot claim twice on same day
    expect(claimDailyReward(meta, '2026-05-01')).toBeNull();
    expect(getNextDailyRewardInfo(meta, '2026-05-01').claimable).toBe(false);

    // Consecutive day advances streak
    const day2 = claimDailyReward(meta, '2026-05-02');
    expect(day2!.streakDay).toBe(2);
    expect(day2!.coinsAwarded).toBe(DAILY_REWARD_AMOUNTS[1]);
    meta = day2!.nextMeta;

    // Skipping a day resets streak back to 1
    const reset = claimDailyReward(meta, '2026-05-05');
    expect(reset!.streakDay).toBe(1);
    expect(reset!.coinsAwarded).toBe(DAILY_REWARD_AMOUNTS[0]);
  });

  it('wraps daily reward streak from day 7 back to day 1', () => {
    let meta = createInitialMetaState('2026-05-01');
    for (let d = 1; d <= 7; d++) {
      const dateKey = `2026-05-0${d}`;
      const res = claimDailyReward(meta, dateKey);
      expect(res!.streakDay).toBe(d);
      meta = res!.nextMeta;
    }
    const day8 = claimDailyReward(meta, '2026-05-08');
    expect(day8!.streakDay).toBe(1);
  });

  it('generates deterministic daily quests and resets them on a new day', () => {
    const q1 = generateDailyQuests('2026-06-10');
    const q2 = generateDailyQuests('2026-06-10');
    expect(q1).toEqual(q2);
    expect(q1.length).toBe(3);

    const meta = createInitialMetaState('2026-06-10');
    const sameDay = ensureDailyQuests(meta, '2026-06-10');
    expect(sameDay).toBe(meta);

    const nextDay = ensureDailyQuests(meta, '2026-06-11');
    expect(nextDay.dailyQuests.dateKey).toBe('2026-06-11');
    expect(nextDay.dailyQuests.items.every((q) => q.progress === 0 && !q.claimed)).toBe(true);
  });

  it('tracks match stats, streaks, quest completion, and caps match history', () => {
    let meta = createInitialMetaState('2026-07-01');
    for (let i = 0; i < MAX_MATCH_HISTORY + 5; i++) {
      const outcome = i % 3 === 0 ? 'loss' : i % 5 === 0 ? 'draw' : 'win';
      const res = recordMatchInMeta(
        meta,
        {
          mode: 'bot',
          difficulty: 'medium',
          opponentName: `Bot ${i}`,
          outcome,
          crowns: outcome === 'win' ? 2 : 0,
          opponentCrowns: outcome === 'loss' ? 2 : 1,
          durationSec: 120,
          coinsEarned: 50,
          arenaId: 'sunbaked_oasis',
          timestamp: 1000 + i,
        },
        '2026-07-01',
      );
      meta = res.nextMeta;
    }

    expect(meta.history.length).toBe(MAX_MATCH_HISTORY);
    expect(meta.history[0].opponentName).toBe(`Bot ${MAX_MATCH_HISTORY + 4}`);
    expect(meta.stats.totalMatches).toBe(MAX_MATCH_HISTORY + 5);
    expect(meta.stats.wins + meta.stats.losses + meta.stats.draws).toBe(meta.stats.totalMatches);
    expect(meta.stats.bestStreak).toBeGreaterThanOrEqual(meta.stats.currentStreak);

    // Chest and upgrade quest helpers increment stats safely
    meta = recordChestOpenedInMeta(meta, '2026-07-01');
    meta = recordCardUpgradeInMeta(meta, '2026-07-01');
    expect(meta.stats.chestsOpened).toBe(1);
    expect(meta.stats.cardsUpgraded).toBe(1);

    // Claiming a completed quest awards coins once
    const doneQuest = meta.dailyQuests.items.find((q) => q.progress >= q.target);
    expect(doneQuest).toBeDefined();
    const claimRes = claimDailyQuest(meta, doneQuest!.id, '2026-07-01');
    expect(claimRes).not.toBeNull();
    expect(claimRes!.coinsAwarded).toBe(doneQuest!.rewardCoins);
    expect(claimDailyQuest(claimRes!.nextMeta, doneQuest!.id, '2026-07-01')).toBeNull();
  });

  it('sanitizes missing or malformed localStorage data cleanly', () => {
    const empty = sanitizeMetaState(null, '2026-08-01');
    expect(empty.selectedArenaId).toBe('sunbaked_oasis');
    expect(empty.dailyQuests.items.length).toBe(3);

    const corrupt = sanitizeMetaState(
      {
        selectedArenaId: 'nonexistent_arena',
        dailyReward: { lastClaimDate: 123, streak: -4 },
        stats: { wins: -2, totalMatches: 'abc', bestStreak: 7 },
        history: [{ outcome: 'invalid' }, { outcome: 'win', crowns: 9, opponentName: 'Tester', coinsEarned: 80 }],
      },
      '2026-08-01',
    );
    expect(corrupt.selectedArenaId).toBe('sunbaked_oasis');
    expect(corrupt.dailyReward.streak).toBe(0);
    expect(corrupt.stats.wins).toBe(0);
    expect(corrupt.stats.bestStreak).toBe(7);
    expect(corrupt.history.length).toBe(1);
    expect(corrupt.history[0].crowns).toBe(3);
  });
});
