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

function steerAroundBlockingTower(
  x: number,
  y: number,
  wx: number,
  wy: number,
  towers: readonly TowerState[],
  unitRadius: number,
  targetTowerId?: string | null,
): { wx: number; wy: number } {
  const segDx = wx - x;
  const segDy = wy - y;
  const segLenSq = segDx * segDx + segDy * segDy;
  if (segLenSq < 0.0025) {
    return { wx, wy };
  }
  const segLen = Math.sqrt(segLenSq);
  const ux = segDx / segLen;
  const uy = segDy / segLen;

  let blocking: TowerState | null = null;
  let bestProj = Infinity;

  for (const t of towers) {
    if (t.hp <= 0 || t.id === targetTowerId) continue;
    const tx = t.x - x;
    const ty = t.y - y;
    const proj = tx * ux + ty * uy;
    if (proj <= 0) continue; // Already past this tower along travel direction
    const clampedProj = Math.min(segLen, proj);
    const cx = x + ux * clampedProj;
    const cy = y + uy * clampedProj;
    const distToSeg = Math.hypot(cx - t.x, cy - t.y);
    const blockRadius = t.radius + unitRadius + 0.3;
    if (distToSeg < blockRadius && proj < bestProj) {
      bestProj = proj;
      blocking = t;
    }
  }

  if (!blocking) {
    return { wx, wy };
  }

  const sideOffset = blocking.radius + unitRadius + 0.5;
  const centerX = ARENA.width * 0.5;
  const centerY = ARENA.height * 0.5;
  const minBoundX = unitRadius + 0.05;
  const maxBoundX = ARENA.width - unitRadius - 0.05;
  const minBoundY = unitRadius + 0.05;
  const maxBoundY = ARENA.height - unitRadius - 0.05;

  const p1x = -uy;
  const p1y = ux;
  const p2x = uy;
  const p2y = -ux;

  const cand1 = { x: blocking.x + p1x * sideOffset, y: blocking.y + p1y * sideOffset };
  const cand2 = { x: blocking.x + p2x * sideOffset, y: blocking.y + p2y * sideOffset };

  const inBounds = (p: { x: number; y: number }) =>
    p.x >= minBoundX && p.x <= maxBoundX && p.y >= minBoundY && p.y <= maxBoundY;

  const c1Valid = inBounds(cand1);
  const c2Valid = inBounds(cand2);

  let chosenSide = 1;
  if (c1Valid && !c2Valid) {
    chosenSide = 1;
  } else if (c2Valid && !c1Valid) {
    chosenSide = 2;
  } else {
    // Commit to the side the unit is already on to avoid oscillating behind towers
    const unitLateral = (x - blocking.x) * p1x + (y - blocking.y) * p1y;
    if (unitLateral > 0.2) {
      chosenSide = 1;
    } else if (unitLateral < -0.2) {
      chosenSide = 2;
    } else {
      // Deterministic tie-breaker: prefer the side closer to the arena center
      const dCenter1 = Math.hypot(cand1.x - centerX, cand1.y - centerY);
      const dCenter2 = Math.hypot(cand2.x - centerX, cand2.y - centerY);
      if (Math.abs(dCenter1 - dCenter2) > 0.05) {
        chosenSide = dCenter1 < dCenter2 ? 1 : 2;
      } else {
        const dWp1 = Math.hypot(cand1.x - wx, cand1.y - wy);
        const dWp2 = Math.hypot(cand2.x - wx, cand2.y - wy);
        if (Math.abs(dWp1 - dWp2) > 0.05) {
          chosenSide = dWp1 < dWp2 ? 1 : 2;
        } else {
          chosenSide = cand1.x <= cand2.x ? 1 : 2;
        }
      }
    }
  }

  const sideNx = chosenSide === 1 ? p1x : p2x;
  const sideNy = chosenSide === 1 ? p1y : p2y;
  const chosenCand = chosenSide === 1 ? cand1 : cand2;

  // When close to the tower, follow the circle tangent toward the chosen side so the unit glides cleanly around
  const rx = x - blocking.x;
  const ry = y - blocking.y;
  const distToTower = Math.hypot(rx, ry);
  if (distToTower > 0.001 && distToTower < sideOffset + 0.85) {
    const nrx = rx / distToTower;
    const nry = ry / distToTower;
    const t1x = -nry;
    const t1y = nrx;
    const t2x = nry;
    const t2y = -nrx;
    const dot1 = t1x * sideNx + t1y * sideNy;
    const dot2 = t2x * sideNx + t2y * sideNy;
    const tanX = dot1 >= dot2 ? t1x : t2x;
    const tanY = dot1 >= dot2 ? t1y : t2y;
    const stepLen = 2.0;
    return {
      wx: Math.max(minBoundX, Math.min(maxBoundX, x + tanX * stepLen)),
      wy: Math.max(minBoundY, Math.min(maxBoundY, y + tanY * stepLen)),
    };
  }

  return {
    wx: Math.max(minBoundX, Math.min(maxBoundX, chosenCand.x)),
    wy: Math.max(minBoundY, Math.min(maxBoundY, chosenCand.y)),
  };
}

export function computeMovementWaypoint(
  x: number,
  y: number,
  targetX: number,
  targetY: number,
  isFlying: boolean,
  canJumpRiver: boolean,
  towers?: readonly TowerState[],
  unitRadius = 0,
  targetTowerId?: string | null,
): { wx: number; wy: number; jumpingRiver: boolean } {
  if (isFlying) {
    return { wx: targetX, wy: targetY, jumpingRiver: false };
  }

  const unitTop = y < ARENA.riverYMin;
  const unitBot = y >= ARENA.riverYMax;
  const targetTop = targetY < ARENA.riverYMin;
  const targetBot = targetY >= ARENA.riverYMax;
  const inRiverBand = y >= ARENA.riverYMin && y < ARENA.riverYMax;

  let base: { wx: number; wy: number; jumpingRiver: boolean };

  if (canJumpRiver) {
    const crosses = (unitTop && targetBot) || (unitBot && targetTop) || inRiverBand;
    const jumping = crosses && y >= ARENA.riverYMin - 0.35 && y <= ARENA.riverYMax + 0.35 && !isOnBridge(x, y);
    base = { wx: targetX, wy: targetY, jumpingRiver: jumping };
  } else {
    const needsCross = (unitTop && !targetTop) || (unitBot && !targetBot) || inRiverBand;
    if (!needsCross) {
      base = { wx: targetX, wy: targetY, jumpingRiver: false };
    } else {
      const bridgeX = chooseNearestBridgeX(x, targetX);
      const alignedWithBridge = Math.abs(x - bridgeX) <= ARENA.bridgeHalfWidth - 0.3;

      if (inRiverBand) {
        const exitY = targetTop ? ARENA.riverYMin - 0.3 : ARENA.riverYMax + 0.3;
        base = { wx: bridgeX, wy: exitY, jumpingRiver: false };
      } else if (!alignedWithBridge) {
        const entryY = unitTop ? ARENA.riverYMin - 0.35 : ARENA.riverYMax + 0.35;
        base = { wx: bridgeX, wy: entryY, jumpingRiver: false };
      } else {
        const acrossY = unitTop ? ARENA.riverYMax + 0.35 : ARENA.riverYMin - 0.35;
        base = { wx: bridgeX, wy: acrossY, jumpingRiver: false };
      }
    }
  }

  if (towers && towers.length > 0 && !base.jumpingRiver) {
    const steered = steerAroundBlockingTower(x, y, base.wx, base.wy, towers, unitRadius, targetTowerId);
    return { wx: steered.wx, wy: steered.wy, jumpingRiver: false };
  }

  return base;
}
