import {
  ARENA,
  CARDS,
  DEFAULT_DECK,
  getLevelStatMultiplier,
  isValidDeck,
  MATCH_CONFIG,
  TOWER_POSITIONS,
  TOWER_STATS,
  type CardId,
} from '../data/cards';
import { computeMovementWaypoint, isOnBridge, isPlacementValid } from './arena';
import { SeededRng } from './rng';
import type {
  PlayerState,
  ProjectileState,
  SimCommand,
  SimState,
  SpellZoneState,
  TeamId,
  TowerLane,
  TowerState,
  UnitState,
} from './types';

export interface CreateMatchOptions {
  seed?: number;
  decks?: [readonly CardId[], readonly CardId[]];
  deckLevels?: [Partial<Record<CardId, number>>, Partial<Record<CardId, number>>];
}

function createPlayerDeckState(
  team: TeamId,
  deck: readonly CardId[],
  cardLevels: Partial<Record<CardId, number>>,
  rng: SeededRng,
): PlayerState {
  const validDeck = isValidDeck(deck) ? deck : DEFAULT_DECK;
  const shuffled = rng.shuffle(validDeck);
  return {
    team,
    sap: MATCH_CONFIG.sapStart,
    hand: shuffled.slice(0, MATCH_CONFIG.handSize),
    nextCard: shuffled[MATCH_CONFIG.handSize],
    queue: shuffled.slice(MATCH_CONFIG.handSize + 1),
    cardLevels: { ...cardLevels },
    points: 0,
    cardsPlayed: 0,
  };
}

function createInitialTowers(): TowerState[] {
  const teams: TeamId[] = [0, 1];
  const towers: TowerState[] = [];
  for (const team of teams) {
    const pos = TOWER_POSITIONS[team];
    towers.push(
      {
        id: `t_${team}_left`,
        team,
        lane: 'left',
        x: pos.left.x,
        y: pos.left.y,
        radius: TOWER_STATS.guard.radius,
        hp: TOWER_STATS.guard.hp,
        maxHp: TOWER_STATS.guard.hp,
        damage: TOWER_STATS.guard.damage,
        attackInterval: TOWER_STATS.guard.attackInterval,
        range: TOWER_STATS.guard.range,
        active: true,
        attackCooldown: 0,
        targetId: null,
        hitFlashTimer: 0,
        destroyed: false,
      },
      {
        id: `t_${team}_right`,
        team,
        lane: 'right',
        x: pos.right.x,
        y: pos.right.y,
        radius: TOWER_STATS.guard.radius,
        hp: TOWER_STATS.guard.hp,
        maxHp: TOWER_STATS.guard.hp,
        damage: TOWER_STATS.guard.damage,
        attackInterval: TOWER_STATS.guard.attackInterval,
        range: TOWER_STATS.guard.range,
        active: true,
        attackCooldown: 0,
        targetId: null,
        hitFlashTimer: 0,
        destroyed: false,
      },
      {
        id: `t_${team}_throne`,
        team,
        lane: 'throne',
        x: pos.throne.x,
        y: pos.throne.y,
        radius: TOWER_STATS.throne.radius,
        hp: TOWER_STATS.throne.hp,
        maxHp: TOWER_STATS.throne.hp,
        damage: TOWER_STATS.throne.damage,
        attackInterval: TOWER_STATS.throne.attackInterval,
        range: TOWER_STATS.throne.range,
        active: false,
        attackCooldown: 0,
        targetId: null,
        hitFlashTimer: 0,
        destroyed: false,
      },
    );
  }
  return towers;
}

export function createInitialState(options: CreateMatchOptions = {}): SimState {
  const rng = new SeededRng(options.seed ?? 0x51a7c0de);
  const deck0 = options.decks?.[0] ?? DEFAULT_DECK;
  const deck1 = options.decks?.[1] ?? DEFAULT_DECK;
  const levels0 = options.deckLevels?.[0] ?? {};
  const levels1 = options.deckLevels?.[1] ?? {};
  const p0 = createPlayerDeckState(0, deck0, levels0, rng);
  const p1 = createPlayerDeckState(1, deck1, levels1, rng);

  return {
    tick: 0,
    elapsed: 0,
    phase: 'regular',
    winner: null,
    endReason: null,
    nextEntityId: 1,
    rngState: rng.getState(),
    players: [p0, p1],
    towers: createInitialTowers(),
    units: [],
    projectiles: [],
    spellZones: [],
    events: [],
  };
}

export function isDoubleSap(elapsed: number): boolean {
  return elapsed >= MATCH_CONFIG.doubleSapAtSeconds;
}

export function getRemainingSeconds(state: Pick<SimState, 'elapsed' | 'phase'>): number {
  if (state.phase === 'regular') {
    return Math.max(0, MATCH_CONFIG.durationSeconds - state.elapsed);
  }
  if (state.phase === 'overtime') {
    return Math.max(0, MATCH_CONFIG.durationSeconds + MATCH_CONFIG.overtimeSeconds - state.elapsed);
  }
  return 0;
}

function allocId(state: SimState, prefix: string): string {
  const id = `${prefix}_${state.nextEntityId}`;
  state.nextEntityId += 1;
  return id;
}

function getPlayerCardLevel(state: SimState, team: TeamId, cardId: CardId): number {
  return Math.max(1, state.players[team].cardLevels[cardId] ?? 1);
}

function isUnitTargetable(u: UnitState): boolean {
  return u.hp > 0 && u.burrowTimer <= 0;
}

function canHitTarget(attackerMode: UnitState['targetMode'] | 'ground_air', target: UnitState | TowerState): boolean {
  if (target.hp <= 0) return false;
  if ('lane' in target) {
    return attackerMode !== 'none';
  }
  if (target.burrowTimer > 0) return false;
  if (attackerMode === 'none') return false;
  if (attackerMode === 'buildings') {
    return target.kind === 'building';
  }
  if (attackerMode === 'ground') {
    return !target.isFlying;
  }
  return true;
}

function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function findEntityById(state: SimState, id: string | null): UnitState | TowerState | null {
  if (!id) return null;
  for (const t of state.towers) {
    if (t.id === id && t.hp > 0) return t;
  }
  for (const u of state.units) {
    if (u.id === id && isUnitTargetable(u)) return u;
  }
  return null;
}

function spawnCardEntities(
  state: SimState,
  team: TeamId,
  cardId: CardId,
  x: number,
  y: number,
  deployDelay: number,
  countOverride?: number,
): void {
  const card = CARDS[cardId];
  const count = countOverride ?? card.count;
  const level = getPlayerCardLevel(state, team, cardId);
  const mult = getLevelStatMultiplier(level);
  const forwardSign = team === 0 ? -1 : 1;

  for (let i = 0; i < count; i++) {
    let offsetX = 0;
    let offsetY = 0;
    if (count === 2) {
      offsetX = i === 0 ? -0.55 : 0.55;
    } else if (count === 3) {
      const angle = (i * Math.PI * 2) / 3 - Math.PI / 2;
      offsetX = Math.cos(angle) * 0.65;
      offsetY = Math.sin(angle) * 0.65;
    } else if (count >= 5) {
      if (i > 0) {
        const angle = ((i - 1) * Math.PI * 2) / (count - 1);
        offsetX = Math.cos(angle) * 0.85;
        offsetY = Math.sin(angle) * 0.85;
      }
    }

    const sx = Math.max(card.radius + 0.1, Math.min(ARENA.width - card.radius - 0.1, x + offsetX));
    const sy = Math.max(card.radius + 0.1, Math.min(ARENA.height - card.radius - 0.1, y + offsetY));
    const scaledHp = Math.round(card.hp * mult);
    const scaledDmg = Math.round(card.damage * mult);

    const unit: UnitState = {
      id: allocId(state, 'u'),
      cardId,
      kind: card.kind === 'building' ? 'building' : 'troop',
      team,
      level,
      x: sx,
      y: sy,
      vx: 0,
      vy: forwardSign * 0.01,
      radius: card.radius,
      hp: scaledHp,
      maxHp: scaledHp,
      damage: scaledDmg,
      attackInterval: card.attackInterval,
      range: card.range,
      speed: card.speed,
      targetMode: card.targetMode,
      isFlying: card.isFlying,
      canJumpRiver: card.canJumpRiver,
      isJumpingRiver: false,
      splashRadius: card.splashRadius,
      projectileSpeed: card.projectileSpeed,
      deployTimer: card.burrowSeconds ? 0.2 : deployDelay,
      stunTimer: 0,
      slowTimer: 0,
      slowRatio: 0,
      hasteTimer: 0,
      hasteRatio: 0,
      burrowTimer: card.burrowSeconds ?? 0,
      chargeDistance: 0,
      isCharged: false,
      rampTargetId: null,
      rampStacks: 0,
      eggTimer: 0,
      reviveUsed: false,
      attackCooldown: 0,
      targetId: null,
      lifetimeRemaining: card.lifetime,
      maxLifetime: card.lifetime,
      spawnTimer: card.spawnInterval ?? 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
    };
    state.units.push(unit);
  }
}

function applyDamage(
  state: SimState,
  target: UnitState | TowerState,
  rawDamage: number,
  stunSeconds = 0,
  slowRatio = 0,
  slowDuration = 0,
): void {
  if (target.hp <= 0) return;
  if (!('lane' in target) && target.burrowTimer > 0) return;

  const dmg = Math.max(0, Math.round(rawDamage));
  target.hp = Math.max(0, target.hp - dmg);
  target.hitFlashTimer = 0.09;

  if (!('lane' in target)) {
    if (stunSeconds > 0) {
      target.stunTimer = Math.max(target.stunTimer, stunSeconds);
      target.isCharged = false;
      target.chargeDistance = 0;
      target.rampStacks = 0;
    }
    if (slowRatio > 0 && slowDuration > 0) {
      target.slowTimer = Math.max(target.slowTimer, slowDuration);
      target.slowRatio = Math.max(target.slowRatio, slowRatio);
    }
  }

  // Activating Throne Tower if it takes damage
  if ('lane' in target && target.lane === 'throne' && !target.active && dmg > 0) {
    target.active = true;
  }

  state.events.push({
    type: 'hit',
    x: target.x,
    y: target.y,
    damage: dmg,
    heavy: dmg >= 180,
  });
}

function castSpell(state: SimState, team: TeamId, cardId: CardId, x: number, y: number): void {
  const card = CARDS[cardId];
  const level = getPlayerCardLevel(state, team, cardId);
  const mult = getLevelStatMultiplier(level);
  const radius = card.spellRadius ?? card.radius;
  const enemyTeam: TeamId = team === 0 ? 1 : 0;

  state.events.push({ type: 'spell_cast', team, cardId, x, y, radius });

  if (cardId === 'oasis_spring') {
    const duration = card.healDuration ?? 3.0;
    const healAmount = Math.round((card.healAmount ?? 400) * mult);
    state.spellZones.push({
      id: allocId(state, 'sz'),
      cardId,
      team,
      level,
      x,
      y,
      radius,
      remaining: duration,
      duration,
      healPerSecond: healAmount / duration,
      dps: 0,
      slowRatio: 0,
      hasteRatio: 0,
      kind: 'heal',
    });
    return;
  }

  if (cardId === 'quicksand_trap') {
    const duration = card.zoneDuration ?? 4.0;
    const totalDmg = Math.round(card.damage * mult);
    state.spellZones.push({
      id: allocId(state, 'sz'),
      cardId,
      team,
      level,
      x,
      y,
      radius,
      remaining: duration,
      duration,
      healPerSecond: 0,
      dps: totalDmg / duration,
      slowRatio: card.slowRatio ?? 0.4,
      hasteRatio: 0,
      kind: 'quicksand',
    });
    return;
  }

  if (cardId === 'sands_of_time') {
    const duration = card.zoneDuration ?? 4.0;
    const totalDmg = Math.round(card.damage * mult);
    // Brief opening stun on enemies in blast
    const stun = card.stunSeconds ?? 0.6;
    for (const u of state.units) {
      if (!isUnitTargetable(u) || u.team !== enemyTeam) continue;
      if (distance(x, y, u.x, u.y) <= radius + u.radius) {
        applyDamage(state, u, Math.round(totalDmg * 0.25), stun, card.slowRatio ?? 0.35, 0.5);
      }
    }
    const towerBurst = Math.round(totalDmg * 0.25 * MATCH_CONFIG.spellTowerDamageMultiplier);
    for (const t of state.towers) {
      if (t.hp <= 0 || t.team !== enemyTeam) continue;
      if (distance(x, y, t.x, t.y) <= radius + t.radius) {
        applyDamage(state, t, towerBurst, 0);
      }
    }
    state.spellZones.push({
      id: allocId(state, 'sz'),
      cardId,
      team,
      level,
      x,
      y,
      radius,
      remaining: duration,
      duration,
      healPerSecond: 0,
      dps: (totalDmg * 0.75) / duration,
      slowRatio: card.slowRatio ?? 0.35,
      hasteRatio: card.hasteRatio ?? 0.35,
      kind: 'time_storm',
    });
    return;
  }

  if (cardId === 'barrel_roller') {
    const rollDistance = card.rollDistance ?? 4.5;
    const rollSpeed = 7.5;
    const duration = rollDistance / rollSpeed;
    state.spellZones.push({
      id: allocId(state, 'sz'),
      cardId,
      team,
      level,
      x,
      y,
      radius,
      remaining: duration,
      duration,
      healPerSecond: 0,
      dps: 0,
      slowRatio: 0,
      hasteRatio: 0,
      kind: 'barrel',
      rollVy: team === 0 ? -rollSpeed : rollSpeed,
      rollDistRemaining: rollDistance,
      barrelDamage: Math.round(card.damage * mult),
      barrelHitIds: [],
      spawnCardId: card.spawnCardId ?? 'thorn_squire',
    });
    return;
  }

  // Standard instant burst spells (Meteor Cactus, Needle Rain, Desert Bolt)
  state.spellZones.push({
    id: allocId(state, 'sz'),
    cardId,
    team,
    level,
    x,
    y,
    radius,
    remaining: 0.45,
    duration: 0.45,
    healPerSecond: 0,
    dps: 0,
    slowRatio: 0,
    hasteRatio: 0,
    kind: 'burst',
  });

  const stun = card.stunSeconds ?? 0;
  const scaledDmg = Math.round(card.damage * mult);

  for (const u of state.units) {
    if (!isUnitTargetable(u) || u.team !== enemyTeam) continue;
    if (distance(x, y, u.x, u.y) <= radius + u.radius) {
      applyDamage(state, u, scaledDmg, stun);
    }
  }

  const towerDamage = Math.round(scaledDmg * MATCH_CONFIG.spellTowerDamageMultiplier);
  for (const t of state.towers) {
    if (t.hp <= 0 || t.team !== enemyTeam) continue;
    if (distance(x, y, t.x, t.y) <= radius + t.radius) {
      applyDamage(state, t, towerDamage, 0);
    }
  }
}

export function playCard(state: SimState, team: TeamId, handIndex: number, x: number, y: number): boolean {
  if (state.phase === 'finished') return false;
  if (handIndex < 0 || handIndex >= MATCH_CONFIG.handSize) return false;

  const player = state.players[team];
  const cardId = player.hand[handIndex];
  if (!cardId) return false;

  const card = CARDS[cardId];
  if (player.sap < card.cost) return false;
  if (!isPlacementValid(state, team, cardId, x, y)) return false;

  player.sap -= card.cost;
  player.cardsPlayed += 1;

  // Rotate card deck queue: nextCard replaces played slot, queue head becomes nextCard, played card goes to back
  player.hand[handIndex] = player.nextCard;
  player.queue.push(cardId);
  const newNext = player.queue.shift();
  player.nextCard = newNext ?? cardId;

  if (card.kind === 'spell') {
    castSpell(state, team, cardId, x, y);
  } else {
    spawnCardEntities(state, team, cardId, x, y, MATCH_CONFIG.deployDelay);
    state.events.push({ type: 'card_deployed', team, cardId, x, y });
  }

  return true;
}

function acquireTargetForUnit(state: SimState, unit: UnitState): UnitState | TowerState | null {
  const enemyTeam: TeamId = unit.team === 0 ? 1 : 0;
  const current = findEntityById(state, unit.targetId);

  // Keep attacking current target until it dies or leaves range
  if (current && current.team === enemyTeam && canHitTarget(unit.targetMode, current)) {
    const dist = distance(unit.x, unit.y, current.x, current.y);
    if (dist <= unit.range + current.radius + 0.05) {
      return current;
    }
  }

  // Otherwise check nearest valid enemy within sight radius 5.5
  let bestEnemy: UnitState | null = null;
  let bestDist = Infinity;
  for (const other of state.units) {
    if (!isUnitTargetable(other) || other.team !== enemyTeam) continue;
    if (!canHitTarget(unit.targetMode, other)) continue;
    const d = distance(unit.x, unit.y, other.x, other.y) - other.radius;
    if (d <= MATCH_CONFIG.sightRadius && d < bestDist) {
      bestDist = d;
      bestEnemy = other;
    }
  }
  if (bestEnemy) {
    return bestEnemy;
  }

  // Otherwise nearest living enemy tower
  let bestTower: TowerState | null = null;
  let bestTowerDist = Infinity;
  for (const t of state.towers) {
    if (t.hp <= 0 || t.team !== enemyTeam) continue;
    const d = distance(unit.x, unit.y, t.x, t.y);
    if (d < bestTowerDist) {
      bestTowerDist = d;
      bestTower = t;
    }
  }
  return bestTower;
}

function acquireTargetForTower(state: SimState, tower: TowerState): UnitState | null {
  const enemyTeam: TeamId = tower.team === 0 ? 1 : 0;
  const current = findEntityById(state, tower.targetId);
  if (current && !('lane' in current) && current.team === enemyTeam && isUnitTargetable(current)) {
    const d = distance(tower.x, tower.y, current.x, current.y);
    if (d <= tower.range + current.radius + 0.05) {
      return current;
    }
  }

  let best: UnitState | null = null;
  let bestDist = Infinity;
  for (const u of state.units) {
    if (!isUnitTargetable(u) || u.team !== enemyTeam) continue;
    const d = distance(tower.x, tower.y, u.x, u.y);
    if (d <= tower.range + u.radius + 0.05 && d < bestDist) {
      bestDist = d;
      best = u;
    }
  }
  return best;
}

function spawnProjectile(
  state: SimState,
  team: TeamId,
  sourceKind: 'tower' | 'unit',
  x: number,
  y: number,
  target: UnitState | TowerState,
  speed: number,
  damage: number,
  splashRadius: number,
  targetMode: ProjectileState['targetMode'],
  sourceCardId?: CardId,
  slowRatio?: number,
  slowDuration?: number,
): void {
  state.projectiles.push({
    id: allocId(state, 'p'),
    team,
    sourceKind,
    sourceCardId,
    x,
    y,
    targetId: target.id,
    targetX: target.x,
    targetY: target.y,
    speed,
    damage,
    splashRadius,
    targetMode,
    slowRatio,
    slowDuration,
  });
}

function resolveUnitSeparationAndBounds(state: SimState): void {
  const units = state.units;
  const len = units.length;

  for (let i = 0; i < len; i++) {
    const a = units[i];
    if (a.hp <= 0 || a.burrowTimer > 0) continue;
    for (let j = i + 1; j < len; j++) {
      const b = units[j];
      if (b.hp <= 0 || b.burrowTimer > 0 || a.isFlying !== b.isFlying) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq < minDist * minDist) {
        const d = Math.sqrt(distSq) || 0.001;
        const overlap = (minDist - d) * 0.5;
        const nx = dx / d;
        const ny = dy / d;
        if (a.kind === 'troop' && b.kind === 'troop' && a.eggTimer <= 0 && b.eggTimer <= 0) {
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
        } else if (a.kind === 'troop' && a.eggTimer <= 0) {
          a.x -= nx * overlap * 2;
          a.y -= ny * overlap * 2;
        } else if (b.kind === 'troop' && b.eggTimer <= 0) {
          b.x += nx * overlap * 2;
          b.y += ny * overlap * 2;
        }
      }
    }
  }

  for (const u of units) {
    if (u.hp <= 0 || u.kind !== 'troop' || u.burrowTimer > 0) continue;

    if (!u.isFlying) {
      for (const t of state.towers) {
        if (t.hp <= 0) continue;
        const dx = u.x - t.x;
        const dy = u.y - t.y;
        const minDist = u.radius + t.radius;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist) {
          const d = Math.sqrt(distSq) || 0.001;
          const nx = dx / d;
          const ny = dy / d;
          u.x = t.x + nx * minDist;
          u.y = t.y + ny * minDist;
        }
      }

      if (!u.canJumpRiver && u.y >= ARENA.riverYMin - u.radius * 0.5 && u.y < ARENA.riverYMax + u.radius * 0.5) {
        if (!isOnBridge(u.x, ARENA.riverYMin + 0.5)) {
          const distToTop = Math.abs(u.y - ARENA.riverYMin);
          const distToBot = Math.abs(u.y - ARENA.riverYMax);
          if (distToTop <= distToBot) {
            u.y = ARENA.riverYMin - u.radius * 0.5;
          } else {
            u.y = ARENA.riverYMax + u.radius * 0.5;
          }
        }
      }
    }

    u.x = Math.max(u.radius, Math.min(ARENA.width - u.radius, u.x));
    u.y = Math.max(u.radius, Math.min(ARENA.height - u.radius, u.y));
  }
}

function weakestTowerPercent(towers: readonly TowerState[], team: TeamId): number {
  let minPct = 1;
  for (const t of towers) {
    if (t.team === team && t.hp > 0) {
      const pct = t.hp / t.maxHp;
      if (pct < minPct) {
        minPct = pct;
      }
    }
  }
  return minPct;
}

function finishMatch(
  state: SimState,
  winner: TeamId | 'draw',
  reason: NonNullable<SimState['endReason']>,
): void {
  state.phase = 'finished';
  state.winner = winner;
  state.endReason = reason;
  state.events.push({ type: 'match_end', winner, reason });
}

function processDeadEntities(state: SimState): void {
  const survivingUnits: UnitState[] = [];
  const postDeathSpawns: Array<{ team: TeamId; cardId: CardId; x: number; y: number; count: number }> = [];

  for (const u of state.units) {
    if (u.hp <= 0) {
      const card = CARDS[u.cardId];
      // Solar Phoenix egg rebirth if not yet used and wasn't killed in egg form
      if (card.eggReviveHp && card.eggHatchSeconds && !u.reviveUsed && u.eggTimer <= 0) {
        const mult = getLevelStatMultiplier(u.level);
        const eggHp = Math.round(card.eggReviveHp * mult);
        u.hp = eggHp;
        u.maxHp = eggHp;
        u.eggTimer = card.eggHatchSeconds;
        u.reviveUsed = true;
        u.targetId = null;
        u.stunTimer = 0;
        u.slowTimer = 0;
        survivingUnits.push(u);
        state.events.push({ type: 'spell_cast', team: u.team, cardId: u.cardId, x: u.x, y: u.y, radius: 1.1 });
        continue;
      }

      if (card.deathSpawnCardId && card.deathSpawnCount) {
        postDeathSpawns.push({
          team: u.team,
          cardId: card.deathSpawnCardId,
          x: u.x,
          y: u.y,
          count: card.deathSpawnCount,
        });
      }

      state.events.push({ type: 'unit_died', team: u.team, cardId: u.cardId, x: u.x, y: u.y });
    } else {
      survivingUnits.push(u);
    }
  }
  state.units = survivingUnits;

  for (const sp of postDeathSpawns) {
    spawnCardEntities(state, sp.team, sp.cardId, sp.x, sp.y, 0.35, sp.count);
  }
}

export function stepSimulation(state: SimState, commands: readonly SimCommand[] = []): void {
  if (state.phase === 'finished') {
    state.events = [];
    return;
  }

  const dt = MATCH_CONFIG.dt;
  state.events = [];
  state.tick += 1;
  state.elapsed += dt;

  // 1. Sap generation
  const sapRate = isDoubleSap(state.elapsed)
    ? 2 / MATCH_CONFIG.sapRegenSeconds
    : 1 / MATCH_CONFIG.sapRegenSeconds;
  for (const p of state.players) {
    p.sap = Math.min(MATCH_CONFIG.sapMax, p.sap + sapRate * dt);
  }

  // 2. Process commands
  for (const cmd of commands) {
    playCard(state, cmd.team, cmd.handIndex, cmd.x, cmd.y);
  }

  // 3. Spell zones (Oasis Spring, Quicksand Trap, Sands of Time, Barrel Roller)
  const nextZones: SpellZoneState[] = [];
  for (const z of state.spellZones) {
    z.remaining -= dt;
    const enemyTeam: TeamId = z.team === 0 ? 1 : 0;

    if (z.kind === 'heal') {
      for (const u of state.units) {
        if (!isUnitTargetable(u) || u.team !== z.team || u.kind !== 'troop') continue;
        if (distance(z.x, z.y, u.x, u.y) <= z.radius + u.radius) {
          u.hp = Math.min(u.maxHp, u.hp + z.healPerSecond * dt);
        }
      }
    } else if (z.kind === 'quicksand' || z.kind === 'time_storm') {
      for (const u of state.units) {
        if (!isUnitTargetable(u)) continue;
        if (distance(z.x, z.y, u.x, u.y) > z.radius + u.radius) continue;
        if (u.team === enemyTeam) {
          if (z.kind === 'quicksand' && u.isFlying) continue;
          u.slowTimer = Math.max(u.slowTimer, 0.25);
          u.slowRatio = Math.max(u.slowRatio, z.slowRatio);
          if (z.dps > 0) {
            u.hp = Math.max(0, u.hp - z.dps * dt);
          }
        } else if (z.kind === 'time_storm' && z.hasteRatio > 0) {
          u.hasteTimer = Math.max(u.hasteTimer, 0.25);
          u.hasteRatio = Math.max(u.hasteRatio, z.hasteRatio);
        }
      }
      if (z.kind === 'time_storm' && z.dps > 0) {
        for (const t of state.towers) {
          if (t.hp <= 0 || t.team !== enemyTeam) continue;
          if (distance(z.x, z.y, t.x, t.y) <= z.radius + t.radius) {
            t.hp = Math.max(0, t.hp - z.dps * MATCH_CONFIG.spellTowerDamageMultiplier * dt);
            if (t.lane === 'throne' && !t.active) t.active = true;
          }
        }
      }
    } else if (z.kind === 'barrel' && z.rollVy !== undefined && z.rollDistRemaining !== undefined) {
      const stepDist = Math.abs(z.rollVy) * dt;
      z.y += z.rollVy * dt;
      z.rollDistRemaining -= stepDist;
      const hitSet = z.barrelHitIds ?? (z.barrelHitIds = []);
      for (const u of state.units) {
        if (!isUnitTargetable(u) || u.team !== enemyTeam || u.isFlying) continue;
        if (hitSet.includes(u.id)) continue;
        if (distance(z.x, z.y, u.x, u.y) <= z.radius + u.radius) {
          hitSet.push(u.id);
          applyDamage(state, u, z.barrelDamage ?? 180, 0.15);
          const pushSign = z.rollVy < 0 ? -1 : 1;
          u.y = Math.max(u.radius, Math.min(ARENA.height - u.radius, u.y + pushSign * 0.55));
        }
      }
      for (const t of state.towers) {
        if (t.hp <= 0 || t.team !== enemyTeam) continue;
        if (hitSet.includes(t.id)) continue;
        if (distance(z.x, z.y, t.x, t.y) <= z.radius + t.radius) {
          hitSet.push(t.id);
          applyDamage(state, t, Math.round((z.barrelDamage ?? 180) * MATCH_CONFIG.spellTowerDamageMultiplier));
        }
      }

      const clampedY = Math.max(1.2, Math.min(ARENA.height - 1.2, z.y));
      if (z.remaining <= 0 || z.rollDistRemaining <= 0 || z.y <= 1.2 || z.y >= ARENA.height - 1.2) {
        const spawnId = z.spawnCardId ?? 'thorn_squire';
        spawnCardEntities(state, z.team, spawnId, z.x, clampedY, 0.45, 1);
        state.events.push({ type: 'card_deployed', team: z.team, cardId: spawnId, x: z.x, y: clampedY });
        continue;
      }
    }

    if (z.remaining > 0) {
      nextZones.push(z);
    }
  }
  state.spellZones = nextZones;

  // 4. Units & buildings tick
  for (const u of state.units) {
    if (u.hp <= 0) continue;

    if (u.hitFlashTimer > 0) u.hitFlashTimer = Math.max(0, u.hitFlashTimer - dt);
    if (u.attackAnimTimer > 0) u.attackAnimTimer = Math.max(0, u.attackAnimTimer - dt);
    if (u.slowTimer > 0) {
      u.slowTimer = Math.max(0, u.slowTimer - dt);
      if (u.slowTimer <= 0) u.slowRatio = 0;
    }
    if (u.hasteTimer > 0) {
      u.hasteTimer = Math.max(0, u.hasteTimer - dt);
      if (u.hasteTimer <= 0) u.hasteRatio = 0;
    }

    // Phoenix Egg countdown
    if (u.eggTimer > 0) {
      u.eggTimer = Math.max(0, u.eggTimer - dt);
      if (u.eggTimer <= 0) {
        const card = CARDS[u.cardId];
        const fullHp = Math.round(card.hp * getLevelStatMultiplier(u.level));
        u.hp = fullHp;
        u.maxHp = fullHp;
        u.deployTimer = 0.25;
        state.events.push({ type: 'card_deployed', team: u.team, cardId: u.cardId, x: u.x, y: u.y });
      }
      continue;
    }

    if (u.deployTimer > 0) {
      u.deployTimer = Math.max(0, u.deployTimer - dt);
      continue;
    }

    // Sandworm burrow timer
    if (u.burrowTimer > 0) {
      u.burrowTimer = Math.max(0, u.burrowTimer - dt);
      if (u.burrowTimer <= 0) {
        const enemyTeam: TeamId = u.team === 0 ? 1 : 0;
        const eruptRadius = Math.max(1.3, u.splashRadius);
        state.events.push({ type: 'spell_cast', team: u.team, cardId: u.cardId, x: u.x, y: u.y, radius: eruptRadius });
        for (const other of state.units) {
          if (!isUnitTargetable(other) || other.team !== enemyTeam || other.isFlying) continue;
          if (distance(u.x, u.y, other.x, other.y) <= eruptRadius + other.radius) {
            applyDamage(state, other, u.damage);
          }
        }
        for (const t of state.towers) {
          if (t.hp <= 0 || t.team !== enemyTeam) continue;
          if (distance(u.x, u.y, t.x, t.y) <= eruptRadius + t.radius) {
            applyDamage(state, t, u.damage);
          }
        }
      }
      continue;
    }

    if (u.kind === 'building' && u.maxLifetime > 0) {
      u.lifetimeRemaining -= dt;
      const decayPerSec = u.maxHp / u.maxLifetime;
      u.hp = Math.max(0, u.hp - decayPerSec * dt);
      if (u.hp <= 0 || u.lifetimeRemaining <= 0) {
        u.hp = 0;
        continue;
      }
    }

    if (u.stunTimer > 0) {
      u.stunTimer = Math.max(0, u.stunTimer - dt);
      continue;
    }

    const slowMult = u.slowTimer > 0 ? Math.max(0.35, 1 - u.slowRatio) : 1;
    const hasteMult = u.hasteTimer > 0 ? 1 + u.hasteRatio : 1;
    const rateScale = slowMult * hasteMult;

    if (u.attackCooldown > 0) {
      u.attackCooldown = Math.max(0, u.attackCooldown - dt * rateScale);
    }

    const cardDef = CARDS[u.cardId];
    if (u.kind === 'building' && cardDef.spawnCardId && cardDef.spawnInterval) {
      u.spawnTimer -= dt * hasteMult;
      if (u.spawnTimer <= 0) {
        u.spawnTimer += cardDef.spawnInterval;
        const forwardOffset = u.team === 0 ? -1.1 : 1.1;
        const count = cardDef.spawnCount ?? 2;
        const sy = Math.max(0.5, Math.min(ARENA.height - 0.5, u.y + forwardOffset));
        spawnCardEntities(state, u.team, cardDef.spawnCardId, u.x, sy, 0.35, count);
      }
    }

    if (u.targetMode === 'none') {
      continue;
    }

    const target = acquireTargetForUnit(state, u);
    u.targetId = target ? target.id : null;

    if (!target) {
      u.rampTargetId = null;
      u.rampStacks = 0;
      continue;
    }

    const dist = distance(u.x, u.y, target.x, target.y);
    const inRange = dist <= u.range + target.radius + 0.05;

    if (inRange) {
      u.isJumpingRiver = false;
      if (u.attackCooldown <= 0) {
        u.attackCooldown = u.attackInterval;
        u.attackAnimTimer = 0.22;
        state.events.push({
          type: 'attack',
          team: u.team,
          cardId: u.cardId,
          x: u.x,
          y: u.y,
          isRanged: u.projectileSpeed > 0 || Boolean(cardDef.rampFactor),
        });

        // Compute strike damage including Camel Lancer charge & Sunbeam Prism ramp
        let strikeDamage = u.damage;
        if (cardDef.chargeMultiplier && u.isCharged) {
          strikeDamage = Math.round(strikeDamage * cardDef.chargeMultiplier);
          u.isCharged = false;
          u.chargeDistance = 0;
        } else if (cardDef.rampFactor) {
          if (u.rampTargetId === target.id) {
            u.rampStacks = Math.min(cardDef.maxRampStacks ?? 6, u.rampStacks + 1);
          } else {
            u.rampTargetId = target.id;
            u.rampStacks = 0;
          }
          strikeDamage = Math.round(strikeDamage * (1 + u.rampStacks * cardDef.rampFactor));
        }

        if (u.projectileSpeed > 0) {
          spawnProjectile(
            state,
            u.team,
            'unit',
            u.x,
            u.y,
            target,
            u.projectileSpeed,
            strikeDamage,
            u.splashRadius,
            u.targetMode,
            u.cardId,
            cardDef.slowRatio,
            cardDef.slowDuration,
          );
        } else if (u.splashRadius > 0) {
          const enemyTeam: TeamId = u.team === 0 ? 1 : 0;
          for (const other of state.units) {
            if (!isUnitTargetable(other) || other.team !== enemyTeam) continue;
            if (!canHitTarget(u.targetMode, other)) continue;
            if (distance(target.x, target.y, other.x, other.y) <= u.splashRadius + other.radius) {
              applyDamage(state, other, strikeDamage, 0, cardDef.slowRatio ?? 0, cardDef.slowDuration ?? 0);
            }
          }
          for (const t of state.towers) {
            if (t.hp <= 0 || t.team !== enemyTeam) continue;
            if (distance(target.x, target.y, t.x, t.y) <= u.splashRadius + t.radius) {
              applyDamage(state, t, strikeDamage);
            }
          }
        } else {
          applyDamage(state, target, strikeDamage, 0, cardDef.slowRatio ?? 0, cardDef.slowDuration ?? 0);
          // Melee thorns reflection (Thorn Colossus)
          if (!('lane' in target)) {
            const targetDef = CARDS[target.cardId];
            if (targetDef.reflectDamage && targetDef.reflectDamage > 0) {
              const reflectDmg = Math.round(targetDef.reflectDamage * getLevelStatMultiplier(target.level));
              applyDamage(state, u, reflectDmg);
            }
          }
        }
      }
    } else if (u.speed > 0) {
      u.rampTargetId = null;
      u.rampStacks = 0;

      const wp = computeMovementWaypoint(
        u.x,
        u.y,
        target.x,
        target.y,
        u.isFlying,
        u.canJumpRiver,
        state.towers,
        u.radius,
        'lane' in target ? target.id : null,
      );
      u.isJumpingRiver = wp.jumpingRiver;
      let dx = wp.wx - u.x;
      let dy = wp.wy - u.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;

      if (!u.isFlying) {
        for (const t of state.towers) {
          if (t.hp <= 0 || t.id === target.id) continue;
          const tdx = u.x - t.x;
          const tdy = u.y - t.y;
          const td = Math.hypot(tdx, tdy);
          const avoidDist = t.radius + u.radius + 0.45;
          if (td < avoidDist && td > 0.001) {
            const ntx = tdx / td;
            const nty = tdy / td;
            const inward = -(dx * ntx + dy * nty);
            if (inward > 0) {
              const push = (avoidDist - td) / avoidDist;
              dx += ntx * push * (0.6 + inward);
              dy += nty * push * (0.6 + inward);
            }
          }
        }
        const nLen = Math.hypot(dx, dy) || 1;
        dx /= nLen;
        dy /= nLen;
      }

      const chargeMult = u.isCharged ? 1.5 : 1;
      const effSpeed = u.speed * rateScale * chargeMult;
      u.vx = dx * effSpeed;
      u.vy = dy * effSpeed;
      u.x += u.vx * dt;
      u.y += u.vy * dt;

      if (cardDef.chargeMultiplier && !u.isCharged) {
        u.chargeDistance += effSpeed * dt;
        if (u.chargeDistance >= 2.5) {
          u.isCharged = true;
        }
      }
    }
  }

  // 5. Separation & bounds
  resolveUnitSeparationAndBounds(state);

  // 6. Towers tick
  for (const t of state.towers) {
    if (t.hp <= 0) continue;
    if (t.hitFlashTimer > 0) t.hitFlashTimer = Math.max(0, t.hitFlashTimer - dt);
    if (!t.active) continue;
    if (t.attackCooldown > 0) t.attackCooldown = Math.max(0, t.attackCooldown - dt);

    const target = acquireTargetForTower(state, t);
    t.targetId = target ? target.id : null;
    if (target && t.attackCooldown <= 0) {
      t.attackCooldown = t.attackInterval;
      state.events.push({
        type: 'attack',
        team: t.team,
        x: t.x,
        y: t.y,
        isRanged: true,
      });
      spawnProjectile(state, t.team, 'tower', t.x, t.y, target, TOWER_STATS.guard.projectileSpeed, t.damage, 0, 'ground_air');
    }
  }

  // 7. Projectiles tick
  const nextProjectiles: ProjectileState[] = [];
  for (const p of state.projectiles) {
    const target = findEntityById(state, p.targetId);
    if (target) {
      p.targetX = target.x;
      p.targetY = target.y;
    }

    const dx = p.targetX - p.x;
    const dy = p.targetY - p.y;
    const dist = Math.hypot(dx, dy);
    const step = p.speed * dt;

    if (dist <= step + 0.25) {
      const enemyTeam: TeamId = p.team === 0 ? 1 : 0;
      if (p.splashRadius > 0) {
        for (const u of state.units) {
          if (!isUnitTargetable(u) || u.team !== enemyTeam) continue;
          if (!canHitTarget(p.targetMode, u)) continue;
          if (distance(p.targetX, p.targetY, u.x, u.y) <= p.splashRadius + u.radius) {
            applyDamage(state, u, p.damage, 0, p.slowRatio ?? 0, p.slowDuration ?? 0);
          }
        }
        for (const t of state.towers) {
          if (t.hp <= 0 || t.team !== enemyTeam) continue;
          if (distance(p.targetX, p.targetY, t.x, t.y) <= p.splashRadius + t.radius) {
            applyDamage(state, t, p.damage);
          }
        }
      } else if (target) {
        applyDamage(state, target, p.damage, 0, p.slowRatio ?? 0, p.slowDuration ?? 0);
      }
    } else {
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
      nextProjectiles.push(p);
    }
  }
  state.projectiles = nextProjectiles;

  // 8. Check newly destroyed towers and award points
  const newlyDestroyed: { team: TeamId; lane: TowerLane; x: number; y: number }[] = [];
  for (const t of state.towers) {
    if (t.hp <= 0 && !t.destroyed) {
      t.destroyed = true;
      newlyDestroyed.push({ team: t.team, lane: t.lane, x: t.x, y: t.y });
    }
  }

  const team0DestroyedGuards = state.towers.filter((t) => t.team === 0 && t.lane !== 'throne' && t.destroyed).length;
  const team1DestroyedGuards = state.towers.filter((t) => t.team === 1 && t.lane !== 'throne' && t.destroyed).length;
  const team0ThroneDown = state.towers.some((t) => t.team === 0 && t.lane === 'throne' && t.destroyed);
  const team1ThroneDown = state.towers.some((t) => t.team === 1 && t.lane === 'throne' && t.destroyed);

  if (team0DestroyedGuards > 0) {
    const throne0 = state.towers.find((t) => t.team === 0 && t.lane === 'throne');
    if (throne0) throne0.active = true;
  }
  if (team1DestroyedGuards > 0) {
    const throne1 = state.towers.find((t) => t.team === 1 && t.lane === 'throne');
    if (throne1) throne1.active = true;
  }

  const prevPoints0 = state.players[0].points;
  const prevPoints1 = state.players[1].points;
  const newPoints0 = team1ThroneDown ? 3 : team1DestroyedGuards;
  const newPoints1 = team0ThroneDown ? 3 : team0DestroyedGuards;

  state.players[0].points = newPoints0;
  state.players[1].points = newPoints1;

  for (const d of newlyDestroyed) {
    state.events.push({ type: 'tower_destroyed', team: d.team, lane: d.lane, x: d.x, y: d.y });
  }

  processDeadEntities(state);

  // 9. Win / overtime checks
  if (team1ThroneDown && !team0ThroneDown) {
    finishMatch(state, 0, 'throne');
    return;
  }
  if (team0ThroneDown && !team1ThroneDown) {
    finishMatch(state, 1, 'throne');
    return;
  }
  if (team0ThroneDown && team1ThroneDown) {
    finishMatch(state, 'draw', 'draw');
    return;
  }

  if (state.phase === 'overtime' && (newPoints0 > prevPoints0 || newPoints1 > prevPoints1)) {
    if (newPoints0 > newPoints1) {
      finishMatch(state, 0, 'overtime_tower');
      return;
    }
    if (newPoints1 > newPoints0) {
      finishMatch(state, 1, 'overtime_tower');
      return;
    }
  }

  if (state.phase === 'regular' && state.elapsed >= MATCH_CONFIG.durationSeconds - 1e-9) {
    if (state.players[0].points > state.players[1].points) {
      finishMatch(state, 0, 'points');
      return;
    }
    if (state.players[1].points > state.players[0].points) {
      finishMatch(state, 1, 'points');
      return;
    }
    state.phase = 'overtime';
    state.events.push({ type: 'overtime_start' });
    return;
  }

  if (
    state.phase === 'overtime' &&
    state.elapsed >= MATCH_CONFIG.durationSeconds + MATCH_CONFIG.overtimeSeconds - 1e-9
  ) {
    const pct0 = weakestTowerPercent(state.towers, 0);
    const pct1 = weakestTowerPercent(state.towers, 1);
    if (Math.abs(pct0 - pct1) < 1e-9) {
      finishMatch(state, 'draw', 'draw');
    } else if (pct0 > pct1) {
      finishMatch(state, 0, 'tiebreak_hp');
    } else {
      finishMatch(state, 1, 'tiebreak_hp');
    }
  }
}
