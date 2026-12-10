import type { CardId, CardKind, TargetMode } from '../data/cards';

export type TeamId = 0 | 1;
export type TowerLane = 'left' | 'right' | 'throne';
export type MatchPhase = 'regular' | 'overtime' | 'finished';

export interface TowerState {
  id: string;
  team: TeamId;
  lane: TowerLane;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  attackInterval: number;
  range: number;
  active: boolean;
  attackCooldown: number;
  targetId: string | null;
  hitFlashTimer: number;
  destroyed: boolean;
}

export interface UnitState {
  id: string;
  cardId: CardId;
  kind: Exclude<CardKind, 'spell'>;
  team: TeamId;
  level: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  attackInterval: number;
  range: number;
  speed: number;
  targetMode: TargetMode;
  isFlying: boolean;
  canJumpRiver: boolean;
  isJumpingRiver: boolean;
  splashRadius: number;
  projectileSpeed: number;
  deployTimer: number;
  stunTimer: number;
  slowTimer: number;
  slowRatio: number;
  hasteTimer: number;
  hasteRatio: number;
  burrowTimer: number;
  chargeDistance: number;
  isCharged: boolean;
  rampTargetId: string | null;
  rampStacks: number;
  eggTimer: number;
  reviveUsed: boolean;
  attackCooldown: number;
  targetId: string | null;
  lifetimeRemaining: number;
  maxLifetime: number;
  spawnTimer: number;
  hitFlashTimer: number;
  attackAnimTimer: number;
}

export interface ProjectileState {
  id: string;
  team: TeamId;
  sourceKind: 'tower' | 'unit';
  sourceCardId?: CardId;
  x: number;
  y: number;
  targetId: string;
  targetX: number;
  targetY: number;
  speed: number;
  damage: number;
  splashRadius: number;
  targetMode: TargetMode;
  slowRatio?: number;
  slowDuration?: number;
}

export interface SpellZoneState {
  id: string;
  cardId: CardId;
  team: TeamId;
  level: number;
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
  healPerSecond: number;
  dps: number;
  slowRatio: number;
  hasteRatio: number;
  kind: 'heal' | 'burst' | 'quicksand' | 'time_storm' | 'barrel';
  rollVy?: number;
  rollDistRemaining?: number;
  barrelDamage?: number;
  barrelHitIds?: string[];
  spawnCardId?: CardId;
}

export interface PlayerState {
  team: TeamId;
  sap: number;
  hand: CardId[];
  nextCard: CardId;
  queue: CardId[];
  cardLevels: Partial<Record<CardId, number>>;
  points: number;
  cardsPlayed: number;
}

export type SimCommand = {
  team: TeamId;
  handIndex: number;
  x: number;
  y: number;
  seq?: number;
};

export type SimEvent =
  | { type: 'card_deployed'; team: TeamId; cardId: CardId; x: number; y: number }
  | { type: 'spell_cast'; team: TeamId; cardId: CardId; x: number; y: number; radius: number }
  | { type: 'attack'; team: TeamId; cardId?: CardId; x: number; y: number; isRanged: boolean }
  | { type: 'hit'; x: number; y: number; damage: number; heavy: boolean }
  | { type: 'unit_died'; team: TeamId; cardId: CardId; x: number; y: number }
  | { type: 'tower_destroyed'; team: TeamId; lane: TowerLane; x: number; y: number }
  | { type: 'overtime_start' }
  | { type: 'match_end'; winner: TeamId | 'draw'; reason: 'throne' | 'points' | 'overtime_tower' | 'tiebreak_hp' | 'draw' };

export interface SimState {
  tick: number;
  elapsed: number;
  phase: MatchPhase;
  winner: TeamId | 'draw' | null;
  endReason: 'throne' | 'points' | 'overtime_tower' | 'tiebreak_hp' | 'draw' | null;
  nextEntityId: number;
  rngState: number;
  players: [PlayerState, PlayerState];
  towers: TowerState[];
  units: UnitState[];
  projectiles: ProjectileState[];
  spellZones: SpellZoneState[];
  events: SimEvent[];
}
