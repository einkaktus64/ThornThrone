import { describe, expect, it } from 'vitest';
import {
  ARENAS,
  DAILY_REWARD_AMOUNTS,
  MAX_MATCH_HISTORY,
  WIN_CHEST_TARGET,
  claimDailyQuest,
  claimDailyReward,
  claimTrophyMilestone,
  consumeWinChest,
  createInitialMetaState,
  ensureDailyQuests,
  generateDailyQuests,
  getActiveArena,
  getCardMasteryInfo,
  getClaimableTrophyMilestones,
  getNextDailyRewardInfo,
  getNextLockedArena,
  getTrophyDelta,
  getUnlockedArenas,
  getWinStreakBonus,
  recordCardUpgradeInMeta,
  recordChestOpenedInMeta,
  recordMatchInMeta,
  sanitizeMetaState,
} from './meta';
import { createInitialProgression, openFreeChest } from './chests';
import { getBotDifficultyForTrophies, pickBotProfileForTrophies } from './botProfiles';

describe('meta progression & Trophy Road', () => {
  it('unlocks arenas progressively based on win count or trophies', () => {
    expect(getUnlockedArenas(0, 0).map((a) => a.id)).toEqual(['sunbaked_oasis']);
    expect(getNextLockedArena(0, 0)?.id).toBe('canyon_mirage');

    expect(getUnlockedArenas(2, 0).map((a) => a.id)).toEqual(['sunbaked_oasis', 'canyon_mirage']);
    expect(getUnlockedArenas(0, 60).map((a) => a.id)).toEqual(['sunbaked_oasis', 'canyon_mirage']);
    expect(getUnlockedArenas(5, 0).length).toBe(3);
    expect(getUnlockedArenas(10, 0).length).toBe(ARENAS.length);
    expect(getNextLockedArena(10, 0)).toBeNull();

    // Locked selection gracefully falls back to Arena 1
    expect(getActiveArena(1, 'obsidian_citadel', 0).id).toBe('sunbaked_oasis');
    expect(getActiveArena(0, 'obsidian_citadel', 400).id).toBe('obsidian_citadel');
  });

  it('keeps daily reward streak when missing days and blocks double-claim', () => {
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

    // Missing several days loses NOTHING — streak continues to Day 3!
    const afterGap = claimDailyReward(meta, '2026-05-10');
    expect(afterGap!.streakDay).toBe(3);
    expect(afterGap!.coinsAwarded).toBe(DAILY_REWARD_AMOUNTS[2]);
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

  it('awards trophies with gentle low-rank losses and unlocks Trophy Road milestones', () => {
    expect(getTrophyDelta(20, 'loss', 'bot')).toBe(-3);
    expect(getTrophyDelta(0, 'loss', 'bot')).toBe(0);
    expect(getTrophyDelta(150, 'loss', 'bot')).toBe(-6);
    expect(getTrophyDelta(600, 'loss', 'bot')).toBe(-20);
    expect(getTrophyDelta(100, 'win', 'bot')).toBe(30);
    expect(getTrophyDelta(100, 'win', 'mp', false)).toBe(0); // instant-quit MP protection

    let meta = createInitialMetaState('2026-07-01');
    const win1 = recordMatchInMeta(meta, {
      mode: 'bot',
      opponentName: 'Pip',
      outcome: 'win',
      crowns: 3,
      opponentCrowns: 0,
      durationSec: 90,
      coinsEarned: 70,
      arenaId: 'sunbaked_oasis',
    }, '2026-07-01');
    meta = win1.nextMeta;
    expect(meta.trophies).toBe(30);

    const claimable = getClaimableTrophyMilestones(meta);
    expect(claimable.some((m) => m.id === 'tr_30')).toBe(true);
    const claimed = claimTrophyMilestone(meta, 'tr_30');
    expect(claimed).not.toBeNull();
    expect(claimTrophyMilestone(claimed!.nextMeta, 'tr_30')).toBeNull();
  });

  it('fills 3-win free chest meter and opens honest free chest at zero coin cost', () => {
    let meta = createInitialMetaState('2026-07-01');
    for (let i = 1; i <= WIN_CHEST_TARGET; i++) {
      const res = recordMatchInMeta(meta, {
        mode: 'bot',
        opponentName: 'Rival',
        outcome: 'win',
        crowns: 2,
        opponentCrowns: 0,
        durationSec: 80,
        coinsEarned: 60,
        arenaId: 'sunbaked_oasis',
      }, '2026-07-01');
      meta = res.nextMeta;
      expect(res.winChestEarned).toBe(i === WIN_CHEST_TARGET);
    }
    expect(meta.winChestsReady).toBe(1);
    expect(meta.winChestProgress).toBe(0);

    const afterConsume = consumeWinChest(meta);
    expect(afterConsume).not.toBeNull();
    expect(afterConsume!.winChestsReady).toBe(0);

    const prog = createInitialProgression();
    const coinsBefore = prog.coins;
    const opened = openFreeChest(prog, 'wooden', () => 0.5);
    expect(opened.nextState.coins).toBe(coinsBefore);
    expect(opened.pulls.length).toBe(3);
  });

  it('tracks win streak bonus, cosmetic card mastery, and blocks instant-quit MP rewards', () => {
    expect(getWinStreakBonus(0)).toBe(0);
    expect(getWinStreakBonus(1)).toBe(0);
    expect(getWinStreakBonus(2)).toBe(10);
    expect(getWinStreakBonus(5)).toBe(40);
    expect(getWinStreakBonus(12)).toBe(40);

    expect(getCardMasteryInfo(0).level).toBe(0);
    expect(getCardMasteryInfo(5).level).toBe(1);
    expect(getCardMasteryInfo(30).hasGoldBorder).toBe(true);
    expect(getCardMasteryInfo(60).level).toBe(4);

    let meta = createInitialMetaState('2026-07-01');
    const mpQuit = recordMatchInMeta(meta, {
      mode: 'mp',
      opponentName: 'Friend',
      outcome: 'loss',
      crowns: 0,
      opponentCrowns: 0,
      durationSec: 3,
      coinsEarned: 99,
      arenaId: 'sunbaked_oasis',
      cardPlays: { thorn_squire: 2 },
      rewardsEligible: false,
    }, '2026-07-01');
    meta = mpQuit.nextMeta;
    expect(meta.trophies).toBe(0);
    expect(meta.stats.totalCoinsEarned).toBe(0);
    expect(meta.cardMastery.thorn_squire ?? 0).toBe(0);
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

    meta = recordChestOpenedInMeta(meta, '2026-07-01');
    meta = recordCardUpgradeInMeta(meta, '2026-07-01');
    expect(meta.stats.chestsOpened).toBe(1);
    expect(meta.stats.cardsUpgraded).toBe(1);

    const doneQuest = meta.dailyQuests.items.find((q) => q.progress >= q.target);
    expect(doneQuest).toBeDefined();
    const claimRes = claimDailyQuest(meta, doneQuest!.id, '2026-07-01');
    expect(claimRes).not.toBeNull();
    expect(claimRes!.coinsAwarded).toBe(doneQuest!.rewardCoins);
    expect(claimDailyQuest(claimRes!.nextMeta, doneQuest!.id, '2026-07-01')).toBeNull();
  });

  it('scales bot opponents and difficulty with trophies', () => {
    expect(getBotDifficultyForTrophies(0)).toBe('easy');
    expect(getBotDifficultyForTrophies(150)).toBe('medium');
    expect(getBotDifficultyForTrophies(400)).toBe('hard');
    const rookie = pickBotProfileForTrophies(0, 0);
    const warlordPool = pickBotProfileForTrophies(600, 7);
    expect(rookie.minTrophies).toBe(0);
    expect(warlordPool.minTrophies).toBeLessThanOrEqual(600);
  });

  it('sanitizes missing or malformed localStorage data and backfills trophies for old saves', () => {
    const empty = sanitizeMetaState(null, '2026-08-01');
    expect(empty.selectedArenaId).toBe('sunbaked_oasis');
    expect(empty.selectedTowerSkinId).toBe('classic_sandstone');
    expect(empty.dailyQuests.items.length).toBe(3);

    const oldSave = sanitizeMetaState(
      {
        selectedArenaId: 'nonexistent_arena',
        dailyReward: { lastClaimDate: 123, streak: -4 },
        stats: { wins: 4, totalMatches: 5, bestStreak: 3 },
        cardMastery: { thorn_squire: 32, fake_card: 99 },
        history: [{ outcome: 'invalid' }, { outcome: 'win', crowns: 9, opponentName: 'Tester', coinsEarned: 80 }],
      },
      '2026-08-01',
    );
    expect(oldSave.selectedArenaId).toBe('sunbaked_oasis');
    expect(oldSave.dailyReward.streak).toBe(0);
    expect(oldSave.trophies).toBe(80); // Backfilled 4 wins * 20
    expect(oldSave.cardMastery.thorn_squire).toBe(32);
    expect(oldSave.history.length).toBe(1);
    expect(oldSave.history[0].crowns).toBe(3);
  });
});
