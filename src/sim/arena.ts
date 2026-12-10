import { ARENA, CARDS, MATCH_CONFIG, type CardId } from '../data/cards';
import type { SimState, TeamId, TowerState } from './types';

export interface RectZone {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export function isOnBridge(x: number, y: number): boolean {
  if (y < ARENA.riverYMin || y >= ARENA.riverYMax) {
    return false;
  }
  const onLeft = Math.abs(x - ARENA.leftBridgeX) <= ARENA.bridgeHalfWidth;
  const onRight = Math.abs(x - ARENA.rightBridgeX) <= ARENA.bridgeHalfWidth;
  return onLeft || onRight;
}

export function isInRiverWater(x: number, y: number): boolean {
  return y >= ARENA.riverYMin && y < ARENA.riverYMax && !isOnBridge(x, y);
}

export function mirrorY(y: number): number {
  return ARENA.height - y;
}

export function isTowerAlive(towers: readonly TowerState[], team: TeamId, lane: TowerState['lane']): boolean {
  return towers.some((t) => t.team === team && t.lane === lane && t.hp > 0);
}

export function getValidPlacementRects(state: Pick<SimState, 'towers'>, team: TeamId, cardId: CardId): RectZone[] {
  const card = CARDS[cardId];
  if ((card.kind === 'spell' && !card.ownSideOnly) || card.canDeployAnywhere) {
    return [{ xMin: 0.4, xMax: ARENA.width - 0.4, yMin: 0.5, yMax: ARENA.height - 0.5 }];
  }

  const enemyTeam: TeamId = team === 0 ? 1 : 0;
  const enemyLeftAlive = isTowerAlive(state.towers, enemyTeam, 'left');
  const enemyRightAlive = isTowerAlive(state.towers, enemyTeam, 'right');

  if (team === 0) {
    const rects: RectZone[] = [{ xMin: 0.4, xMax: ARENA.width - 0.4, yMin: ARENA.riverYMax, yMax: ARENA.height - 0.5 }];
    if (!enemyLeftAlive) {
      rects.push({
        xMin: 0.4,
        xMax: ARENA.width / 2,
        yMin: ARENA.riverYMin - MATCH_CONFIG.unlockedStripRows,
        yMax: ARENA.riverYMin,
      });
    }
    if (!enemyRightAlive) {
      rects.push({
        xMin: ARENA.width / 2,
        xMax: ARENA.width - 0.4,
        yMin: ARENA.riverYMin - MATCH_CONFIG.unlockedStripRows,
        yMax: ARENA.riverYMin,
      });
    }
    return rects;
  }

  const rects: RectZone[] = [{ xMin: 0.4, xMax: ARENA.width - 0.4, yMin: 0.5, yMax: ARENA.riverYMin }];
  if (!enemyLeftAlive) {
    rects.push({
      xMin: 0.4,
      xMax: ARENA.width / 2,
      yMin: ARENA.riverYMax,
      yMax: ARENA.riverYMax + MATCH_CONFIG.unlockedStripRows,
    });
  }
  if (!enemyRightAlive) {
    rects.push({
      xMin: ARENA.width / 2,
      xMax: ARENA.width - 0.4,
      yMin: ARENA.riverYMax,
      yMax: ARENA.riverYMax + MATCH_CONFIG.unlockedStripRows,
    });
  }
  return rects;
}

export function isPlacementValid(
  state: Pick<SimState, 'towers' | 'units'>,
  team: TeamId,
  cardId: CardId,
  x: number,
  y: number,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return false;
  }
  const card = CARDS[cardId];
  const rects = getValidPlacementRects(state, team, cardId);
  const insideRect = rects.some((r) => x >= r.xMin && x <= r.xMax && y >= r.yMin && y <= r.yMax);
  if (!insideRect) {
    return false;
  }

  if (card.kind === 'spell') {
    return true;
  }

  // Prevent placing directly inside living towers
  for (const t of state.towers) {
    if (t.hp <= 0) continue;
    const dx = x - t.x;
    const dy = y - t.y;
    const minDist = t.radius + card.radius * 0.5;
    if (dx * dx + dy * dy < minDist * minDist) {
      return false;
    }
  }

  // Prevent placing a building directly on top of another active building
  if (card.kind === 'building') {
    for (const u of state.units) {
      if (u.hp <= 0 || u.kind !== 'building') continue;
      const dx = x - u.x;
      const dy = y - u.y;
      const minDist = u.radius + card.radius;
      if (dx * dx + dy * dy < minDist * minDist) {
        return false;
      }
    }
  }

  return true;
}

export function chooseNearestBridgeX(unitX: number, targetX: number): number {
  const leftCost = Math.abs(unitX - ARENA.leftBridgeX) + 0.35 * Math.abs(targetX - ARENA.leftBridgeX);
  const rightCost = Math.abs(unitX - ARENA.rightBridgeX) + 0.35 * Math.abs(targetX - ARENA.rightBridgeX);
  return leftCost <= rightCost ? ARENA.leftBridgeX : ARENA.rightBridgeX;
}

export function computeMovementWaypoint(
  x: number,
  y: number,
  targetX: number,
  targetY: number,
  isFlying: boolean,
  canJumpRiver: boolean,
): { wx: number; wy: number; jumpingRiver: boolean } {
  if (isFlying) {
    return { wx: targetX, wy: targetY, jumpingRiver: false };
  }

  const unitTop = y < ARENA.riverYMin;
  const unitBot = y >= ARENA.riverYMax;
  const targetTop = targetY < ARENA.riverYMin;
  const targetBot = targetY >= ARENA.riverYMax;
  const inRiverBand = y >= ARENA.riverYMin && y < ARENA.riverYMax;

  if (canJumpRiver) {
    const crosses = (unitTop && targetBot) || (unitBot && targetTop) || inRiverBand;
    const jumping = crosses && y >= ARENA.riverYMin - 0.35 && y <= ARENA.riverYMax + 0.35 && !isOnBridge(x, y);
    return { wx: targetX, wy: targetY, jumpingRiver: jumping };
  }

  const needsCross = (unitTop && !targetTop) || (unitBot && !targetBot) || inRiverBand;
  if (!needsCross) {
    return { wx: targetX, wy: targetY, jumpingRiver: false };
  }

  const bridgeX = chooseNearestBridgeX(x, targetX);
  const alignedWithBridge = Math.abs(x - bridgeX) <= ARENA.bridgeHalfWidth - 0.3;

  if (inRiverBand) {
    const exitY = targetTop ? ARENA.riverYMin - 0.3 : ARENA.riverYMax + 0.3;
    return { wx: bridgeX, wy: exitY, jumpingRiver: false };
  }

  if (!alignedWithBridge) {
    const entryY = unitTop ? ARENA.riverYMin - 0.35 : ARENA.riverYMax + 0.35;
    return { wx: bridgeX, wy: entryY, jumpingRiver: false };
  }

  const acrossY = unitTop ? ARENA.riverYMax + 0.35 : ARENA.riverYMin - 0.35;
  return { wx: bridgeX, wy: acrossY, jumpingRiver: false };
}
