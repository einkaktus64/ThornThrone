import { ARENA, CARDS, type CardId } from '../data/cards';
import type { BotPlayStyle } from '../data/botProfiles';
import { isPlacementValid } from '../sim/arena';
import type { SimCommand, SimState, TeamId, UnitState } from '../sim/types';

export type BotDifficulty = 'easy' | 'medium' | 'hard';

const DIFFICULTY_PARAMS: Record<
  BotDifficulty,
  { decisionInterval: number; minSapForPush: number; spellClusterThreshold: number; defendReactDist: number }
> = {
  easy: { decisionInterval: 2.3, minSapForPush: 4, spellClusterThreshold: 4, defendReactDist: 16.5 },
  medium: { decisionInterval: 1.25, minSapForPush: 6, spellClusterThreshold: 3, defendReactDist: 19.5 },
  hard: { decisionInterval: 0.75, minSapForPush: 7, spellClusterThreshold: 2, defendReactDist: 22.0 },
};

export class ArenaBot {
  private readonly difficulty: BotDifficulty;
  private readonly team: TeamId;
  private readonly playStyle: BotPlayStyle;
  private cooldown = 1.2;

  constructor(difficulty: BotDifficulty, team: TeamId = 1, playStyle: BotPlayStyle = 'balanced') {
    this.difficulty = difficulty;
    this.team = team;
    this.playStyle = playStyle;
  }

  /**
   * Decides a single legal play using ONLY information visible to a human player on `this.team`.
   * Never reads opponent hand or opponent Sap.
   */
  decide(state: SimState, dt: number): SimCommand | null {
    if (state.phase === 'finished') return null;

    this.cooldown -= dt;
    if (this.cooldown > 0) return null;

    const params = DIFFICULTY_PARAMS[this.difficulty];
    this.cooldown = params.decisionInterval;

    const me = state.players[this.team];
    const enemyTeam: TeamId = this.team === 0 ? 1 : 0;
    const enemyUnits = state.units.filter((u) => u.hp > 0 && u.burrowTimer <= 0 && u.team === enemyTeam);

    // 1. Check spell value against enemy troop clusters (Medium/Hard prioritize, Easy rarely)
    const spellCmd = this.trySpellOnCluster(state, enemyUnits, params.spellClusterThreshold);
    if (spellCmd) return spellCmd;

    // 2. Assess lane threats on bot's side of the arena
    const threats = enemyUnits.filter((u) =>
      this.team === 1 ? u.y <= params.defendReactDist : u.y >= ARENA.height - params.defendReactDist,
    );

    if (threats.length > 0) {
      const leftThreat = threats.filter((u) => u.x < ARENA.width / 2);
      const rightThreat = threats.filter((u) => u.x >= ARENA.width / 2);
      const targetLane = leftThreat.length >= rightThreat.length ? 'left' : 'right';
      const laneEnemies = targetLane === 'left' ? leftThreat : rightThreat;
      const lead = laneEnemies[0];

      const defIdx = this.pickDefensiveCard(me.hand, me.sap, laneEnemies);
      if (defIdx !== -1 && lead) {
        const cardId = me.hand[defIdx];
        const pos = this.findDefensiveSpot(state, cardId, targetLane, lead);
        if (pos) {
          return { team: this.team, handIndex: defIdx, x: pos.x, y: pos.y };
        }
      }
    }

    // 3. Save Sap for coordinated attacks when unthreatened (tuned by playStyle)
    const hasBuilding = state.units.some((u) => u.team === this.team && u.kind === 'building');
    const styleSapDelta =
      this.playStyle === 'aggressive' || this.playStyle === 'swarm'
        ? -1.5
        : this.playStyle === 'control' || this.playStyle === 'siege'
          ? 1.0
          : 0;
    const minSap = Math.max(3, Math.min(8.5, params.minSapForPush + styleSapDelta));
    if (me.sap < minSap && me.sap < 9.2) {
      return null;
    }

    const attackIdx = this.pickPushCard(me.hand, me.sap, hasBuilding);
    if (attackIdx === -1) return null;

    const cardId = me.hand[attackIdx];
    const card = CARDS[cardId];

    // Pick weaker enemy lane for offensive push
    const enemyLeft = state.towers.find((t) => t.team === enemyTeam && t.lane === 'left');
    const enemyRight = state.towers.find((t) => t.team === enemyTeam && t.lane === 'right');
    const enemyLeftHp = enemyLeft?.hp ?? 0;
    const enemyRightHp = enemyRight?.hp ?? 0;
    const pushLane =
      enemyLeftHp > 0 && (enemyRightHp === 0 || enemyLeftHp <= enemyRightHp) ? 'left' : 'right';
    const laneX = pushLane === 'left' ? ARENA.leftBridgeX : ARENA.rightBridgeX;

    let spawnX: number = laneX;
    let spawnY = this.team === 1 ? 10.5 : 21.5;

    if (card.canDeployAnywhere) {
      // Sandworm tunnels directly beside the target enemy guard/throne tower
      const targetTower =
        (pushLane === 'left' ? enemyLeft : enemyRight)?.hp ?? 0 > 0
          ? pushLane === 'left'
            ? enemyLeft!
            : enemyRight!
          : state.towers.find((t) => t.team === enemyTeam && t.lane === 'throne');
      if (targetTower) {
        spawnX = Math.max(1.5, Math.min(16.5, targetTower.x + (pushLane === 'left' ? -1.4 : 1.4)));
        spawnY = Math.max(2.0, Math.min(30.0, targetTower.y + (this.team === 1 ? -1.6 : 1.6)));
      }
    } else if (card.kind === 'building') {
      spawnX = 9.0;
      spawnY = this.team === 1 ? 10.5 : 21.5;
    } else if (card.targetMode === 'buildings' || card.hp >= 1500) {
      // Heavy tanks start near back of own side, offset toward center to clear the guard tower
      const centerOffset = pushLane === 'left' ? 2.4 : -2.4;
      spawnX = laneX + centerOffset;
      spawnY = this.team === 1 ? 4.5 : 27.5;
    } else if (card.canJumpRiver) {
      spawnX = pushLane === 'left' ? 5.2 : 12.8;
      spawnY = this.team === 1 ? 13.8 : 18.2;
    } else if (card.kind === 'spell') {
      return null;
    }

    if (!isPlacementValid(state, this.team, cardId, spawnX, spawnY)) {
      spawnY = this.team === 1 ? 11.5 : 20.5;
    }

    if (isPlacementValid(state, this.team, cardId, spawnX, spawnY)) {
      return { team: this.team, handIndex: attackIdx, x: spawnX, y: spawnY };
    }

    return null;
  }

  private trySpellOnCluster(state: SimState, enemyUnits: UnitState[], minTargets: number): SimCommand | null {
    const me = state.players[this.team];
    const troops = enemyUnits.filter((u) => u.kind === 'troop');
    if (troops.length < minTargets) return null;

    for (let i = 0; i < me.hand.length; i++) {
      const cardId = me.hand[i];
      const card = CARDS[cardId];
      if (card.kind !== 'spell' || me.sap < card.cost) continue;

      if (cardId === 'oasis_spring') {
        const injuredAllies = state.units.filter(
          (u) => u.team === this.team && u.kind === 'troop' && u.hp < u.maxHp * 0.75,
        );
        if (injuredAllies.length >= 2) {
          const target = injuredAllies[0];
          return { team: this.team, handIndex: i, x: target.x, y: target.y };
        }
        continue;
      }

      const radius = card.spellRadius ?? 2.5;
      let bestCenter: { x: number; y: number; hits: number } | null = null;
      for (const anchor of troops) {
        if (card.ownSideOnly && !isPlacementValid(state, this.team, cardId, anchor.x, anchor.y)) {
          continue;
        }
        const hits = troops.filter((u) => Math.hypot(u.x - anchor.x, u.y - anchor.y) <= radius + u.radius).length;
        if (hits >= minTargets && (!bestCenter || hits > bestCenter.hits)) {
          bestCenter = { x: anchor.x, y: anchor.y, hits };
        }
      }

      if (bestCenter && isPlacementValid(state, this.team, cardId, bestCenter.x, bestCenter.y)) {
        return { team: this.team, handIndex: i, x: bestCenter.x, y: bestCenter.y };
      }
    }
    return null;
  }

  private pickDefensiveCard(hand: readonly CardId[], sap: number, threats: UnitState[]): number {
    const hasAir = threats.some((u) => u.isFlying);
    const hasTank = threats.some((u) => u.hp >= 1100);
    const hasBuildingTargeter = threats.some((u) => u.targetMode === 'buildings');

    let bestIdx = -1;
    let bestScore = -1;

    for (let i = 0; i < hand.length; i++) {
      const card = CARDS[hand[i]];
      if (card.cost > sap || card.kind === 'spell') continue;

      let score = 10 - card.cost * 0.5;
      if (hasAir && (card.targetMode === 'ground_air' || card.kind === 'building')) score += 12;
      if (hasAir && card.targetMode !== 'ground_air') score -= 8;
      if (hasBuildingTargeter && card.kind === 'building') score += 11;
      if (
        hasTank &&
        (card.id === 'scorpion_hunter' ||
          card.id === 'sunbeam_prism' ||
          card.id === 'sand_fleas' ||
          card.id === 'pebble_pups' ||
          card.id === 'glow_beetles')
      ) {
        score += 9;
      }
      if (card.targetMode === 'buildings' && card.kind === 'troop') score -= 5;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private pickPushCard(hand: readonly CardId[], sap: number, hasBuilding: boolean): number {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < hand.length; i++) {
      const card = CARDS[hand[i]];
      if (card.cost > sap || card.kind === 'spell') continue;
      if (card.kind === 'building' && hasBuilding) continue;

      let score = card.cost * 2;
      if (
        card.targetMode === 'buildings' ||
        card.id === 'thorn_squire' ||
        card.id === 'dash_lizard' ||
        card.id === 'camel_lancer' ||
        card.id === 'pharaoh_saguaro' ||
        card.id === 'solar_phoenix'
      ) {
        score += 6;
      }
      if (card.id === 'root_nest') score += 4;
      if (this.playStyle === 'aggressive' && card.speed >= 1.4) score += 5;
      if (this.playStyle === 'swarm' && card.count >= 2) score += 6;
      if (this.playStyle === 'siege' && (card.kind === 'building' || card.hp >= 1400)) score += 6;
      if (this.playStyle === 'control' && card.range >= 4) score += 5;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private findDefensiveSpot(
    state: SimState,
    cardId: CardId,
    lane: 'left' | 'right',
    threat: UnitState,
  ): { x: number; y: number } | null {
    const card = CARDS[cardId];
    const laneX = lane === 'left' ? ARENA.leftBridgeX : ARENA.rightBridgeX;

    if (card.kind === 'building') {
      const bx = 9.0;
      const by = this.team === 1 ? 10.5 : 21.5;
      if (isPlacementValid(state, this.team, cardId, bx, by)) {
        return { x: bx, y: by };
      }
    }

    const offsetY = card.range >= 3 ? (this.team === 1 ? -3.5 : 3.5) : this.team === 1 ? -1.8 : 1.8;
    const candidateY = Math.max(
      this.team === 1 ? 2.0 : 17.5,
      Math.min(this.team === 1 ? 14.5 : 30.0, threat.y + offsetY),
    );
    const candidateX = Math.max(1.5, Math.min(16.5, (laneX + threat.x) * 0.5));

    if (isPlacementValid(state, this.team, cardId, candidateX, candidateY)) {
      return { x: candidateX, y: candidateY };
    }
    const fallbackY = this.team === 1 ? 10.0 : 22.0;
    if (isPlacementValid(state, this.team, cardId, laneX, fallbackY)) {
      return { x: laneX, y: fallbackY };
    }
    return null;
  }
}
