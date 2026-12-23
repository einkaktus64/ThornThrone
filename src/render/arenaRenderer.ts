import { ARENA, CARDS, type CardId } from '../data/cards';
import { getValidPlacementRects, isPlacementValid, mirrorY } from '../sim/arena';
import type { ProjectileState, SimState, SpellZoneState, TeamId, TowerState, UnitState } from '../sim/types';
import type { EffectsPool } from './particles';

export interface DragPreviewState {
  cardId: CardId;
  worldX: number;
  worldY: number;
  valid: boolean;
}

export interface ArenaBanner {
  text: string;
  subtext?: string;
  color: string;
  alpha: number;
}

export interface ArenaThemePalette {
  id: string;
  bgOuter: string;
  tileA: string;
  tileB: string;
  laneTint: string;
  lineTint: string;
  bankColor: string;
  riverA: string;
  riverB: string;
  bridgeWood: string;
  bridgeTrim: string;
  rippleColor: string;
}

export interface TowerSkinPalette {
  baseColor: string;
  baseStroke: string;
  trimColor: string;
  crestColor: string;
  crownColor: string;
  canopyColor: string;
}

export interface ActiveEmoteBubble {
  symbol: string;
  label: string;
  alpha: number;
  team: TeamId;
}

export interface RenderOptions {
  viewerTeam: TeamId;
  timeSec: number;
  effects?: EffectsPool;
  dragPreview?: DragPreviewState | null;
  showPlacementZones?: CardId | null;
  banner?: ArenaBanner | null;
  arenaTheme?: ArenaThemePalette;
  playerTowerSkin?: TowerSkinPalette;
  emoteBubble?: ActiveEmoteBubble | null;
}

const TEAM_COLORS = {
  0: {
    primary: '#2563EB',
    light: '#60A5FA',
    dark: '#1D4ED8',
    trim: '#DBEAFE',
  },
  1: {
    primary: '#D95D24',
    light: '#FB923C',
    dark: '#9A3412',
    trim: '#FFEDD5',
  },
} as const;

export function getDisplayTeamPalette(entityTeam: TeamId, viewerTeam: TeamId) {
  const isAlly = entityTeam === viewerTeam;
  return isAlly ? TEAM_COLORS[0] : TEAM_COLORS[1];
}

export function toDisplayY(worldY: number, viewerTeam: TeamId): number {
  return viewerTeam === 1 ? mirrorY(worldY) : worldY;
}

export function toWorldY(displayY: number, viewerTeam: TeamId): number {
  return viewerTeam === 1 ? mirrorY(displayY) : displayY;
}

export function renderArena(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: SimState,
  options: RenderOptions,
): void {
  const {
    viewerTeam,
    timeSec,
    effects,
    dragPreview,
    showPlacementZones,
    banner,
    arenaTheme,
    playerTowerSkin,
    emoteBubble,
  } = options;
  const tile = Math.min(width / ARENA.width, height / ARENA.height);
  const offsetX = (width - ARENA.width * tile) * 0.5;
  const offsetY = (height - ARENA.height * tile) * 0.5;

  ctx.save();
  ctx.fillStyle = arenaTheme?.bgOuter ?? '#B88446';
  ctx.fillRect(0, 0, width, height);

  let shakeX = 0;
  let shakeY = 0;
  if (effects && effects.trauma > 0 && !effects.reducedMotion) {
    const mag = effects.trauma * effects.trauma * tile * 0.28;
    shakeX = (Math.sin(timeSec * 53) * 0.6 + Math.cos(timeSec * 37) * 0.4) * mag;
    shakeY = (Math.cos(timeSec * 47) * 0.6 + Math.sin(timeSec * 61) * 0.4) * mag;
  }

  ctx.translate(offsetX + shakeX, offsetY + shakeY);
  ctx.scale(tile, tile);

  drawDesertTerrain(ctx, timeSec, state, arenaTheme);

  const activeCardId = dragPreview?.cardId ?? showPlacementZones ?? null;
  if (activeCardId) {
    drawPlacementOverlay(ctx, state, viewerTeam, activeCardId);
  }

  for (const z of state.spellZones) {
    drawSpellZone(ctx, z, viewerTeam, timeSec);
  }

  const drawList: Array<{ sortY: number; draw: () => void }> = [];

  for (const t of state.towers) {
    const dy = toDisplayY(t.y, viewerTeam);
    drawList.push({
      sortY: dy,
      draw: () => drawTower(ctx, t, viewerTeam, timeSec, state, t.team === viewerTeam ? playerTowerSkin : undefined),
    });
  }

  for (const u of state.units) {
    const dy = toDisplayY(u.y, viewerTeam);
    const layerBias = u.isFlying && u.eggTimer <= 0 ? 40 : 0;
    drawList.push({
      sortY: dy + layerBias,
      draw: () => drawUnit(ctx, u, viewerTeam, timeSec, state),
    });
  }

  drawList.sort((a, b) => a.sortY - b.sortY);
  for (const item of drawList) {
    item.draw();
  }

  for (const p of state.projectiles) {
    drawProjectile(ctx, p, viewerTeam);
  }

  if (effects) {
    drawEffects(ctx, effects, viewerTeam);
  }

  if (dragPreview) {
    drawDragPreview(ctx, state, viewerTeam, dragPreview);
  }

  if (emoteBubble && emoteBubble.alpha > 0.02) {
    drawEmoteBubble(ctx, emoteBubble, viewerTeam);
  }

  if (banner && banner.alpha > 0.02) {
    drawCenterBanner(ctx, banner);
  }

  ctx.restore();
}

let cachedTerrainCanvas: HTMLCanvasElement | null = null;
let cachedTerrainThemeId = '';

const DEFAULT_THEME: ArenaThemePalette = {
  id: 'sunbaked_oasis',
  bgOuter: '#B88446',
  tileA: '#E8C98F',
  tileB: '#E1BD7E',
  laneTint: 'rgba(168, 114, 58, 0.28)',
  lineTint: 'rgba(130, 88, 43, 0.25)',
  bankColor: '#C49A5E',
  riverA: '#2F8A99',
  riverB: '#46AAB8',
  bridgeWood: '#9C6434',
  bridgeTrim: '#6B421E',
  rippleColor: 'rgba(220, 248, 255, 0.35)',
};

function ensureTerrainCache(theme: ArenaThemePalette): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedTerrainCanvas && cachedTerrainThemeId === theme.id) return cachedTerrainCanvas;

  const scale = 32;
  const off = document.createElement('canvas');
  off.width = ARENA.width * scale;
  off.height = ARENA.height * scale;
  const tctx = off.getContext('2d');
  if (!tctx) return null;

  tctx.scale(scale, scale);

  for (let row = 0; row < ARENA.height; row++) {
    for (let col = 0; col < ARENA.width; col++) {
      const even = (row + col) % 2 === 0;
      tctx.fillStyle = even ? theme.tileA : theme.tileB;
      tctx.fillRect(col, row, 1.02, 1.02);
    }
  }

  tctx.fillStyle = theme.laneTint;
  tctx.fillRect(2.6, 3.5, 1.8, 25);
  tctx.fillRect(13.6, 3.5, 1.8, 25);
  tctx.fillRect(3.5, 3.0, 11.0, 1.2);
  tctx.fillRect(3.5, 27.8, 11.0, 1.2);

  tctx.strokeStyle = theme.lineTint;
  tctx.lineWidth = 0.06;
  tctx.setLineDash([0.3, 0.3]);
  tctx.beginPath();
  tctx.moveTo(0.4, 16);
  tctx.lineTo(17.6, 16);
  tctx.stroke();
  tctx.setLineDash([]);

  tctx.fillStyle = theme.lineTint;
  const rockSpots = [
    [0.8, 2.2],
    [17.1, 4.1],
    [0.9, 12.2],
    [17.0, 13.0],
    [0.8, 19.2],
    [17.1, 20.4],
    [1.1, 29.5],
    [16.8, 29.2],
  ];
  for (const [rx, ry] of rockSpots) {
    tctx.beginPath();
    tctx.ellipse(rx, ry, 0.28, 0.18, 0.3, 0, Math.PI * 2);
    tctx.fill();
  }

  tctx.fillStyle = theme.bankColor;
  tctx.fillRect(0, ARENA.riverYMin - 0.18, ARENA.width, 0.18);
  tctx.fillRect(0, ARENA.riverYMax, ARENA.width, 0.18);

  const riverGrad = tctx.createLinearGradient(0, ARENA.riverYMin, 0, ARENA.riverYMax);
  riverGrad.addColorStop(0, theme.riverA);
  riverGrad.addColorStop(0.5, theme.riverB);
  riverGrad.addColorStop(1, theme.riverA);
  tctx.fillStyle = riverGrad;
  tctx.fillRect(0, ARENA.riverYMin, ARENA.width, ARENA.riverYMax - ARENA.riverYMin);

  cachedTerrainCanvas = off;
  cachedTerrainThemeId = theme.id;
  return off;
}

function drawDesertTerrain(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  state: SimState,
  arenaTheme?: ArenaThemePalette,
): void {
  const theme = arenaTheme ?? DEFAULT_THEME;
  const cached = ensureTerrainCache(theme);
  if (cached) {
    ctx.drawImage(cached, 0, 0, ARENA.width, ARENA.height);
  }

  if (state.phase === 'overtime') {
    const pulse = 0.14 + Math.sin(timeSec * 5) * 0.06;
    ctx.strokeStyle = `rgba(234, 88, 12, ${pulse + 0.2})`;
    ctx.lineWidth = 0.35;
    ctx.strokeRect(0.18, 0.18, ARENA.width - 0.36, ARENA.height - 0.36);
  }

  ctx.strokeStyle = theme.rippleColor;
  ctx.lineWidth = 0.08;
  for (let i = 0; i < 9; i++) {
    const rx = ((i * 2.3 + timeSec * 0.7) % (ARENA.width + 1)) - 0.5;
    const ry = ARENA.riverYMin + 0.5 + (i % 2) * 0.9;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + 0.8, ry);
    ctx.stroke();
  }

  drawBridge(ctx, ARENA.leftBridgeX, theme);
  drawBridge(ctx, ARENA.rightBridgeX, theme);
}

function drawBridge(ctx: CanvasRenderingContext2D, centerX: number, theme: ArenaThemePalette): void {
  const x0 = centerX - ARENA.bridgeHalfWidth;
  const w = ARENA.bridgeWidth;
  const y0 = ARENA.riverYMin - 0.15;
  const h = ARENA.riverYMax - ARENA.riverYMin + 0.3;

  ctx.fillStyle = 'rgba(20, 42, 48, 0.28)';
  ctx.fillRect(x0 + 0.1, y0 + 0.15, w, h);

  ctx.fillStyle = theme.bridgeWood;
  ctx.fillRect(x0, y0, w, h);

  ctx.strokeStyle = theme.bridgeTrim;
  ctx.lineWidth = 0.06;
  for (let py = y0 + 0.25; py < y0 + h; py += 0.32) {
    ctx.beginPath();
    ctx.moveTo(x0, py);
    ctx.lineTo(x0 + w, py);
    ctx.stroke();
  }

  ctx.fillStyle = theme.bridgeTrim;
  ctx.fillRect(x0 - 0.08, y0, 0.16, h);
  ctx.fillRect(x0 + w - 0.08, y0, 0.16, h);
}

function drawPlacementOverlay(
  ctx: CanvasRenderingContext2D,
  state: SimState,
  viewerTeam: TeamId,
  cardId: CardId,
): void {
  const card = CARDS[cardId];
  if ((card.kind === 'spell' && !card.ownSideOnly) || card.canDeployAnywhere) {
    ctx.fillStyle = 'rgba(42, 157, 143, 0.08)';
    ctx.fillRect(0, 0, ARENA.width, ARENA.height);
    return;
  }

  ctx.save();
  ctx.fillStyle = 'rgba(217, 56, 41, 0.26)';
  ctx.fillRect(0, 0, ARENA.width, ARENA.height);

  const rects = getValidPlacementRects(state, viewerTeam, cardId);
  for (const r of rects) {
    const dy1 = toDisplayY(r.yMin, viewerTeam);
    const dy2 = toDisplayY(r.yMax, viewerTeam);
    const top = Math.min(dy1, dy2);
    const bottom = Math.max(dy1, dy2);

    ctx.fillStyle = 'rgba(232, 201, 143, 0.72)';
    ctx.fillRect(r.xMin, top, r.xMax - r.xMin, bottom - top);

    ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
    ctx.fillRect(r.xMin, top, r.xMax - r.xMin, bottom - top);

    ctx.strokeStyle = 'rgba(21, 128, 61, 0.75)';
    ctx.lineWidth = 0.12;
    ctx.setLineDash([0.35, 0.25]);
    ctx.strokeRect(r.xMin, top, r.xMax - r.xMin, bottom - top);
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawDragPreview(
  ctx: CanvasRenderingContext2D,
  state: SimState,
  viewerTeam: TeamId,
  preview: DragPreviewState,
): void {
  const card = CARDS[preview.cardId];
  const dy = toDisplayY(preview.worldY, viewerTeam);
  const valid = isPlacementValid(state, viewerTeam, preview.cardId, preview.worldX, preview.worldY);
  const ringRadius = card.spellRadius ?? (card.range > 0 ? card.range : card.radius + 0.6);

  ctx.save();
  ctx.beginPath();
  ctx.arc(preview.worldX, dy, ringRadius, 0, Math.PI * 2);
  ctx.fillStyle = valid ? 'rgba(37, 99, 235, 0.14)' : 'rgba(220, 38, 38, 0.22)';
  ctx.fill();
  ctx.lineWidth = 0.12;
  ctx.strokeStyle = valid ? '#1D4ED8' : '#DC2626';
  ctx.setLineDash([0.3, 0.2]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Highlight targets in spell splash radius
  if (card.kind === 'spell' && card.spellRadius) {
    const targetTeam: TeamId = card.id === 'oasis_spring' ? viewerTeam : viewerTeam === 0 ? 1 : 0;
    for (const u of state.units) {
      if (u.hp <= 0 || u.team !== targetTeam) continue;
      if (card.id === 'oasis_spring' && u.kind !== 'troop') continue;
      if (Math.hypot(u.x - preview.worldX, u.y - preview.worldY) <= card.spellRadius + u.radius) {
        const udy = toDisplayY(u.y, viewerTeam);
        ctx.beginPath();
        ctx.arc(u.x, udy, u.radius + 0.18, 0, Math.PI * 2);
        ctx.strokeStyle = card.id === 'oasis_spring' ? '#34D399' : '#FACC15';
        ctx.lineWidth = 0.12;
        ctx.stroke();
      }
    }
    if (card.id !== 'oasis_spring') {
      for (const t of state.towers) {
        if (t.hp <= 0 || t.team !== targetTeam) continue;
        if (Math.hypot(t.x - preview.worldX, t.y - preview.worldY) <= card.spellRadius + t.radius) {
          const tdy = toDisplayY(t.y, viewerTeam);
          ctx.beginPath();
          ctx.arc(t.x, tdy, t.radius + 0.2, 0, Math.PI * 2);
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 0.14;
          ctx.stroke();
        }
      }
    }
  }

  // Multi-unit spawn preview circles
  const count = card.kind === 'spell' ? 1 : card.count;
  for (let i = 0; i < count; i++) {
    let ox = 0;
    let oy = 0;
    if (count === 2) ox = i === 0 ? -0.55 : 0.55;
    else if (count === 3) {
      const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
      ox = Math.cos(a) * 0.65;
      oy = Math.sin(a) * 0.65;
    } else if (count >= 5 && i > 0) {
      const a = ((i - 1) * Math.PI * 2) / (count - 1);
      ox = Math.cos(a) * 0.85;
      oy = Math.sin(a) * 0.85;
    }
    ctx.beginPath();
    ctx.arc(preview.worldX + ox, dy + oy, card.kind === 'spell' ? 0.42 : Math.max(0.32, card.radius * 0.92), 0, Math.PI * 2);
    ctx.fillStyle = valid ? 'rgba(16, 185, 129, 0.78)' : 'rgba(220, 38, 38, 0.82)';
    ctx.fill();
    ctx.strokeStyle = '#FFFBEB';
    ctx.lineWidth = 0.09;
    ctx.stroke();
  }

  // Clear unmistakable valid / invalid icon marker at cursor center
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 0.12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (valid) {
    ctx.moveTo(preview.worldX - 0.18, dy + 0.02);
    ctx.lineTo(preview.worldX - 0.04, dy + 0.18);
    ctx.lineTo(preview.worldX + 0.22, dy - 0.16);
  } else {
    ctx.moveTo(preview.worldX - 0.2, dy - 0.2);
    ctx.lineTo(preview.worldX + 0.2, dy + 0.2);
    ctx.moveTo(preview.worldX + 0.2, dy - 0.2);
    ctx.lineTo(preview.worldX - 0.2, dy + 0.2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawTower(
  ctx: CanvasRenderingContext2D,
  tower: TowerState,
  viewerTeam: TeamId,
  timeSec: number,
  state: SimState,
  skin?: TowerSkinPalette,
): void {
  const dy = toDisplayY(tower.y, viewerTeam);
  const pal = getDisplayTeamPalette(tower.team, viewerTeam);
  const isThrone = tower.lane === 'throne';

  if (tower.hp <= 0) {
    ctx.save();
    ctx.translate(tower.x, dy);
    ctx.fillStyle = '#9C7A52';
    ctx.beginPath();
    ctx.arc(0, 0, tower.radius * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#735636';
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      ctx.fillRect(Math.cos(a) * tower.radius * 0.4 - 0.2, Math.sin(a) * tower.radius * 0.4 - 0.15, 0.42, 0.3);
    }
    ctx.restore();
    return;
  }

  const baseColor = skin?.baseColor ?? '#C99E67';
  const baseStroke = skin?.baseStroke ?? '#593A1E';
  const trimColor = skin?.trimColor ?? '#78350F';
  const crestColor = skin?.crestColor ?? '#EAB308';
  const crownColor = skin?.crownColor ?? '#F59E0B';
  const canopyColor = skin?.canopyColor ?? '#3B8E44';

  ctx.save();
  ctx.translate(tower.x, dy);

  ctx.fillStyle = 'rgba(65, 38, 16, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0.12, 0.22, tower.radius * 1.04, tower.radius * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = tower.hitFlashTimer > 0 ? '#FFFFFF' : baseColor;
  ctx.strokeStyle = baseStroke;
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.roundRect(-tower.radius * 0.95, -tower.radius * 0.9, tower.radius * 1.9, tower.radius * 1.8, 0.35);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = tower.hitFlashTimer > 0 ? '#FFFBEB' : pal.primary;
  ctx.beginPath();
  ctx.roundRect(-tower.radius * 0.72, -tower.radius * 0.72, tower.radius * 1.44, tower.radius * 1.44, 0.28);
  ctx.fill();

  // Compute aim angle toward current target if any
  let aimAngle = tower.team === viewerTeam ? -Math.PI / 2 : Math.PI / 2;
  if (tower.targetId) {
    const tgt = state.units.find((u) => u.id === tower.targetId);
    if (tgt) {
      const tdy = toDisplayY(tgt.y, viewerTeam);
      aimAngle = Math.atan2(tdy - dy, tgt.x - tower.x);
    }
  }

  if (isThrone) {
    ctx.fillStyle = crownColor;
    ctx.beginPath();
    ctx.moveTo(-0.7, -0.2);
    ctx.lineTo(-0.45, -0.85);
    ctx.lineTo(0, -0.45);
    ctx.lineTo(0.45, -0.85);
    ctx.lineTo(0.7, -0.2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = trimColor;
    ctx.lineWidth = 0.08;
    ctx.stroke();

    if (tower.active) {
      ctx.save();
      ctx.rotate(aimAngle);
      ctx.fillStyle = '#334155';
      ctx.fillRect(0.2, -0.18, 0.95, 0.36);
      ctx.strokeRect(0.2, -0.18, 0.95, 0.36);
      ctx.restore();
    }

    ctx.fillStyle = tower.active ? canopyColor : '#588157';
    ctx.beginPath();
    ctx.arc(0, 0.18, 0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (tower.active) {
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(-0.22, 0.12, 0.11, 0, Math.PI * 2);
      ctx.arc(0.22, 0.12, 0.11, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(-0.32, 0.14);
      ctx.lineTo(-0.1, 0.14);
      ctx.moveTo(0.1, 0.14);
      ctx.lineTo(0.32, 0.14);
      ctx.stroke();
      ctx.save();
      ctx.translate(0.55, -0.55 - ((timeSec * 0.4) % 0.45));
      ctx.scale(1 / 28, 1 / 28);
      ctx.fillStyle = '#FFFBEB';
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.fillText('z', 0, 0);
      ctx.restore();
    }
  } else {
    ctx.fillStyle = crestColor;
    ctx.beginPath();
    ctx.arc(0, 0, tower.radius * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.rotate(aimAngle);
    ctx.fillStyle = trimColor;
    ctx.fillRect(0.15, -0.1, 0.55, 0.2);
    ctx.restore();
    ctx.fillStyle = canopyColor;
    ctx.beginPath();
    ctx.arc(0, -0.05 + Math.sin(timeSec * 3 + tower.x) * 0.03, 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1E3A1E';
    ctx.lineWidth = 0.07;
    ctx.stroke();
  }

  drawHpBar(
    ctx,
    0,
    -tower.radius - 0.44,
    isThrone ? 2.7 : 2.15,
    0.26,
    tower.hp / tower.maxHp,
    pal.light,
    `${Math.ceil(tower.hp)}`,
    tower.maxHp,
  );
  ctx.restore();
}

function drawUnit(
  ctx: CanvasRenderingContext2D,
  unit: UnitState,
  viewerTeam: TeamId,
  timeSec: number,
  state: SimState,
): void {
  const dy = toDisplayY(unit.y, viewerTeam);
  const pal = getDisplayTeamPalette(unit.team, viewerTeam);

  // Underground Sandworm tunneling mound
  if (unit.burrowTimer > 0) {
    const pulse = 0.7 + Math.sin(timeSec * 16) * 0.2;
    ctx.save();
    ctx.translate(unit.x, dy);
    ctx.fillStyle = 'rgba(180, 120, 50, 0.72)';
    ctx.beginPath();
    ctx.ellipse(0, 0, unit.radius * 1.15 * pulse, unit.radius * 0.7 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 0.09;
    ctx.setLineDash([0.2, 0.15]);
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.2, unit.splashRadius), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    return;
  }

  // Sunbeam Prism live heat laser ray
  if (unit.cardId === 'sunbeam_prism' && unit.targetId && unit.deployTimer <= 0 && unit.stunTimer <= 0) {
    const targetEntity =
      state.units.find((other) => other.id === unit.targetId && other.hp > 0) ??
      state.towers.find((t) => t.id === unit.targetId && t.hp > 0);
    if (targetEntity) {
      const tdy = toDisplayY(targetEntity.y, viewerTeam);
      const beamWidth = 0.09 + unit.rampStacks * 0.035;
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.lineWidth = beamWidth * 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(unit.x, dy - 0.35);
      ctx.lineTo(targetEntity.x, tdy);
      ctx.stroke();

      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = beamWidth;
      ctx.beginPath();
      ctx.moveTo(unit.x, dy - 0.35);
      ctx.lineTo(targetEntity.x, tdy);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Phoenix Egg rebirth state
  if (unit.eggTimer > 0) {
    ctx.save();
    ctx.translate(unit.x, dy);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, unit.radius + 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = unit.hitFlashTimer > 0 ? '#FFFFFF' : '#F43F5E';
    ctx.strokeStyle = '#4C0519';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.ellipse(0, 0, unit.radius * 0.72, unit.radius * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(0, 0.1, unit.radius * 0.35, 0, Math.PI * 2);
    ctx.fill();
    drawHpBar(ctx, 0, -unit.radius - 0.32, 1.15, 0.18, unit.hp / unit.maxHp, '#FB7185', undefined, unit.maxHp);
    ctx.restore();
    return;
  }

  const isDeploy = unit.deployTimer > 0;
  const bob = unit.isFlying
    ? Math.sin(timeSec * 8 + unit.x) * 0.1
    : Math.sin(timeSec * 10 + unit.x + unit.y) * (Math.hypot(unit.vx, unit.vy) > 0.1 ? 0.05 : 0);
  const jumpArc = unit.isJumpingRiver ? 0.38 : 0;
  const flyLift = (unit.isFlying ? 0.45 : 0) + jumpArc;

  ctx.save();
  ctx.translate(unit.x, dy);

  ctx.fillStyle = 'rgba(55, 32, 14, 0.26)';
  ctx.beginPath();
  ctx.ellipse(0, 0.18, unit.radius * 0.95, unit.radius * 0.58, 0, 0, Math.PI * 2);
  ctx.fill();

  if (unit.isCharged) {
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 0.12;
    ctx.beginPath();
    ctx.arc(0, 0, unit.radius + 0.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (unit.slowTimer > 0) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    ctx.arc(0, 0.05, unit.radius + 0.16, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (unit.hasteTimer > 0) {
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)';
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    ctx.arc(0, 0.05, unit.radius + 0.25, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (isDeploy) {
    const progress = 1 - Math.min(1, unit.deployTimer);
    ctx.beginPath();
    ctx.arc(0, 0, unit.radius + 0.24, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 251, 235, 0.5)';
    ctx.lineWidth = 0.12;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, unit.radius + 0.24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
    ctx.strokeStyle = pal.light;
    ctx.lineWidth = 0.14;
    ctx.stroke();
  }

  // Directional lunge & squash-stretch on attack, recoil squash on hit
  let aimAngle = unit.team === viewerTeam ? -Math.PI / 2 : Math.PI / 2;
  if (unit.targetId) {
    const tgt =
      state.units.find((other) => other.id === unit.targetId) ??
      state.towers.find((t) => t.id === unit.targetId);
    if (tgt) {
      aimAngle = Math.atan2(toDisplayY(tgt.y, viewerTeam) - dy, tgt.x - unit.x);
    }
  }

  let lungeX = 0;
  let lungeY = 0;
  let scaleX = 1;
  let scaleY = 1;
  if (unit.attackAnimTimer > 0) {
    const amt = Math.min(1, unit.attackAnimTimer * 5.2);
    const lunge = Math.sin(amt * Math.PI) * (unit.range <= 1.8 ? 0.26 : 0.11);
    lungeX = Math.cos(aimAngle) * lunge;
    lungeY = Math.sin(aimAngle) * lunge;
    scaleX = 1 + amt * 0.2;
    scaleY = 1 - amt * 0.1;
  }
  if (unit.hitFlashTimer > 0) {
    scaleX *= 1.14;
    scaleY *= 0.86;
  }

  ctx.save();
  ctx.translate(lungeX, -flyLift + bob + lungeY);
  if (isDeploy) {
    ctx.globalAlpha = 0.72;
  }

  ctx.scale(scaleX, scaleY);

  const flash = unit.hitFlashTimer > 0;
  drawUnitArt(ctx, unit, pal, flash, timeSec);

  // Subtle melee slash arc during attack swing
  if (unit.attackAnimTimer > 0 && unit.range <= 2.1 && unit.kind === 'troop') {
    const slashAlpha = Math.min(1, unit.attackAnimTimer * 5);
    ctx.save();
    ctx.rotate(aimAngle);
    ctx.strokeStyle = `rgba(255, 251, 235, ${slashAlpha * 0.9})`;
    ctx.lineWidth = 0.13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(unit.radius * 0.75, 0, unit.radius * 0.72, -0.75, 0.75);
    ctx.stroke();
    ctx.restore();
  }

  if (unit.stunTimer > 0) {
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.arc(0, -unit.radius - 0.15, 0.28, timeSec * 12, timeSec * 12 + Math.PI * 1.4);
    ctx.stroke();
  }
  ctx.restore();

  if (unit.hp < unit.maxHp || unit.kind === 'building' || unit.maxHp >= 1000) {
    drawHpBar(
      ctx,
      0,
      -unit.radius - flyLift - 0.36,
      Math.max(0.95, unit.radius * 2.1),
      0.18,
      unit.hp / unit.maxHp,
      pal.light,
      undefined,
      unit.maxHp,
    );
  }

  if (isDeploy) {
    ctx.save();
    ctx.scale(1 / 24, 1 / 24);
    ctx.fillStyle = '#FFFBEB';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 3;
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const txt = unit.deployTimer.toFixed(1);
    ctx.strokeText(txt, 0, 1);
    ctx.fillText(txt, 0, 1);
    ctx.restore();
  }

  ctx.restore();
}

function drawUnitArt(
  ctx: CanvasRenderingContext2D,
  unit: UnitState,
  pal: (typeof TEAM_COLORS)[0 | 1],
  flash: boolean,
  timeSec: number,
): void {
  const r = unit.radius;
  ctx.strokeStyle = '#2B1B0E';
  ctx.lineWidth = 0.08;

  switch (unit.cardId) {
    case 'thorn_squire': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#3E8E41';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, -r * 0.45, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#A16207';
      ctx.fillRect(-r * 0.95, -r * 0.35, r * 0.38, r * 0.8);
      ctx.strokeRect(-r * 0.95, -r * 0.35, r * 0.38, r * 0.8);
      drawCuteEyes(ctx, 0, -0.05, 0.14);
      break;
    }
    case 'needle_archers': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#2E9E76';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, -0.08, r * 0.72, Math.PI, 0);
      ctx.fill();
      drawCuteEyes(ctx, 0, 0.02, 0.12);
      break;
    }
    case 'boulder_cactus': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#6D8C54';
      ctx.beginPath();
      ctx.roundRect(-r * 0.95, -r * 0.9, r * 1.9, r * 1.8, 0.35);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(-r * 1.05, -r * 0.45, r * 0.35, r * 0.85);
      ctx.fillRect(r * 0.7, -r * 0.45, r * 0.35, r * 0.85);
      ctx.fillStyle = pal.primary;
      ctx.fillRect(-r * 0.45, -r * 0.85, r * 0.9, 0.25);
      drawCuteEyes(ctx, 0, -0.05, 0.18);
      break;
    }
    case 'sand_fleas': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#D99B43';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.1, r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, 0.05, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'gale_vulture': {
      const wing = Math.sin(timeSec * 14) * 0.28;
      ctx.fillStyle = flash ? '#FFFFFF' : '#7A5440';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-r * 1.55, -0.2 + wing);
      ctx.lineTo(-r * 0.7, 0.35);
      ctx.closePath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r * 1.55, -0.2 + wing);
      ctx.lineTo(r * 0.7, 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, -0.1, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(-0.12, 0.18);
      ctx.lineTo(0.12, 0.18);
      ctx.lineTo(0, 0.42);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'fire_blossom': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#F97316';
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + timeSec * 1.5;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58, r * 0.38, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.light;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'dash_lizard': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#EA7E2A';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.82, r * 1.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.fillRect(-0.1, -r * 0.9, 0.2, r * 1.3);
      drawCuteEyes(ctx, 0, -0.1, 0.14);
      break;
    }
    case 'glow_beetles': {
      const buzz = Math.sin(timeSec * 24) * 0.18;
      ctx.fillStyle = 'rgba(224, 242, 254, 0.8)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.65, buzz, r * 0.55, r * 0.28, -0.4, 0, Math.PI * 2);
      ctx.ellipse(r * 0.65, buzz, r * 0.55, r * 0.28, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = flash ? '#FFFFFF' : '#14B8A6';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, 0.05, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'shell_snail': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#A47148';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = pal.trim;
      ctx.lineWidth = 0.09;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, 0, Math.PI * 1.6);
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, -r * 0.78, 0.16, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'scorpion_hunter': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#9B2C2C';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.85, r * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#C53030';
      ctx.beginPath();
      ctx.arc(-r * 0.75, -r * 0.55, r * 0.34, 0, Math.PI * 2);
      ctx.arc(r * 0.75, -r * 0.55, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, r * 0.65, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      drawCuteEyes(ctx, 0, -0.1, 0.14);
      break;
    }
    case 'thorn_launcher': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#8B5A2B';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.fillRect(-0.15, -r * 0.95, 0.3, r * 1.15);
      break;
    }
    case 'root_nest': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#7C5A34';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#291D12';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
      ctx.fill();
      const pulse = 0.85 + Math.sin(timeSec * 5) * 0.15;
      ctx.fillStyle = pal.light;
      ctx.beginPath();
      ctx.arc(-0.18, 0.06, 0.18 * pulse, 0, Math.PI * 2);
      ctx.arc(0.2, -0.08, 0.16 * pulse, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'pebble_pups': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#A68A64';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.fillRect(-r * 0.7, -0.1, r * 1.4, 0.18);
      drawCuteEyes(ctx, 0, 0.08, 0.11);
      break;
    }
    case 'cactus_guard': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#2F7A4D';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.fillRect(-r * 0.9, -r * 0.3, r * 0.4, r * 0.85);
      ctx.strokeRect(-r * 0.9, -r * 0.3, r * 0.4, r * 0.85);
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 0.09;
      ctx.beginPath();
      ctx.moveTo(r * 0.75, r * 0.6);
      ctx.lineTo(r * 0.75, -r * 1.25);
      ctx.stroke();
      drawCuteEyes(ctx, 0, -0.05, 0.13);
      break;
    }
    case 'dune_slingers': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#B87A3D';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.fillRect(-r * 0.65, -r * 0.55, r * 1.3, 0.24);
      drawCuteEyes(ctx, 0, 0.02, 0.12);
      break;
    }
    case 'sun_totem': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#CA8A04';
      ctx.beginPath();
      ctx.roundRect(-r * 0.75, -r * 0.85, r * 1.5, r * 1.7, 0.28);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'camel_lancer': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#D97706';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.85, r * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3E8E41';
      ctx.beginPath();
      ctx.arc(0, -0.15, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.fillRect(r * 0.3, -r * 1.25, 0.14, r * 1.4);
      drawCuteEyes(ctx, 0, -0.18, 0.13);
      break;
    }
    case 'vulture_flock': {
      const flap = Math.sin(timeSec * 15) * 0.25;
      ctx.fillStyle = flash ? '#FFFFFF' : '#6D4C3D';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-r * 1.45, -0.15 + flap);
      ctx.lineTo(-r * 0.6, 0.3);
      ctx.closePath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r * 1.45, -0.15 + flap);
      ctx.lineTo(r * 0.6, 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, -0.08, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'sunbeam_prism': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#4C1D95';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.95);
      ctx.lineTo(r * 0.72, r * 0.55);
      ctx.lineTo(-r * 0.72, r * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'sandworm': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#9333EA';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3B0764';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.light;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'mirage_weaver': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#4F46E5';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, -r * 0.25, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(r * 0.75, -0.25, 0.18, 0, Math.PI * 2);
      ctx.fill();
      drawCuteEyes(ctx, 0, 0.02, 0.12);
      break;
    }
    case 'canyon_cannon': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#475569';
      ctx.beginPath();
      ctx.roundRect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7, 0.28);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#78350F';
      ctx.fillRect(-r * 1.02, -0.22, 0.24, 0.55);
      ctx.fillRect(r * 0.78, -0.22, 0.24, 0.55);
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'pharaoh_saguaro': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#2E7D32';
      ctx.beginPath();
      ctx.roundRect(-r * 0.9, -r * 0.95, r * 1.8, r * 1.9, 0.42);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, -r * 0.55);
      ctx.lineTo(-r * 0.35, -r * 1.08);
      ctx.lineTo(0, -r * 0.7);
      ctx.lineTo(r * 0.35, -r * 1.08);
      ctx.lineTo(r * 0.6, -r * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.fillRect(r * 0.72, -r * 0.45, 0.28, r * 1.1);
      drawCuteEyes(ctx, 0, 0.05, 0.19);
      break;
    }
    case 'solar_phoenix': {
      const wing = Math.sin(timeSec * 14) * 0.32;
      ctx.fillStyle = flash ? '#FFFFFF' : '#F43F5E';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-r * 1.65, -0.25 + wing);
      ctx.lineTo(-r * 0.65, 0.42);
      ctx.closePath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r * 1.65, -0.25 + wing);
      ctx.lineTo(r * 0.65, 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FB923C';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, -0.12, r * 0.38, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'thorn_colossus': {
      ctx.fillStyle = flash ? '#FFFFFF' : '#9F1239';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92, 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
      drawCuteEyes(ctx, 0, -0.05, 0.18);
      break;
    }
    default: {
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawCuteEyes(ctx: CanvasRenderingContext2D, cx: number, cy: number, spacing: number): void {
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(cx - spacing, cy, 0.075, 0, Math.PI * 2);
  ctx.arc(cx + spacing, cy, 0.075, 0, Math.PI * 2);
  ctx.fill();
}

function drawHpBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  fillColor: string,
  label?: string,
  maxHp = 1000,
): void {
  const clamped = Math.max(0, Math.min(1, ratio));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.fillRect(x - w * 0.5, y, w, h);
  ctx.fillStyle = fillColor;
  ctx.fillRect(x - w * 0.5 + 0.03, y + 0.03, (w - 0.06) * clamped, h - 0.06);

  // Segment ticks every 500 HP on towers/tanks
  if (maxHp >= 1000) {
    const segments = Math.floor(maxHp / 500);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    for (let s = 1; s < segments; s++) {
      const tx = x - w * 0.5 + (w * s) / segments;
      ctx.fillRect(tx - 0.015, y + 0.02, 0.03, h - 0.04);
    }
  }

  if (label) {
    ctx.save();
    ctx.translate(x, y - 0.08);
    ctx.scale(1 / 28, 1 / 28);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 3.5;
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.strokeText(label, 0, 0);
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
}

function drawProjectile(ctx: CanvasRenderingContext2D, p: ProjectileState, viewerTeam: TeamId): void {
  const dy = toDisplayY(p.y, viewerTeam);
  const pal = getDisplayTeamPalette(p.team, viewerTeam);
  ctx.save();
  ctx.translate(p.x, dy);
  if (p.splashRadius > 0) {
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.arc(0, 0, 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(0, 0, 0.12, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = pal.light;
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.arc(0, 0, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawSpellZone(ctx: CanvasRenderingContext2D, z: SpellZoneState, viewerTeam: TeamId, timeSec: number): void {
  const dy = toDisplayY(z.y, viewerTeam);
  const alpha = Math.max(0, Math.min(1, z.remaining / Math.max(0.01, z.duration)));
  ctx.save();
  ctx.translate(z.x, dy);

  if (z.kind === 'heal') {
    ctx.fillStyle = `rgba(27, 154, 170, ${0.22 * alpha + 0.08})`;
    ctx.beginPath();
    ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.75 * alpha})`;
    ctx.lineWidth = 0.12;
    ctx.stroke();
    const ripple = (timeSec * 1.5) % 1;
    ctx.beginPath();
    ctx.arc(0, 0, z.radius * ripple, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(167, 243, 208, ${(1 - ripple) * 0.6})`;
    ctx.lineWidth = 0.08;
    ctx.stroke();
  } else if (z.kind === 'quicksand') {
    ctx.fillStyle = `rgba(180, 83, 9, ${0.28 * alpha + 0.12})`;
    ctx.beginPath();
    ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(217, 119, 6, ${0.8 * alpha})`;
    ctx.lineWidth = 0.12;
    ctx.stroke();
    ctx.rotate(timeSec * 3.5);
    ctx.strokeStyle = `rgba(120, 53, 15, ${0.6 * alpha})`;
    ctx.setLineDash([0.5, 0.35]);
    ctx.beginPath();
    ctx.arc(0, 0, z.radius * 0.6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (z.kind === 'time_storm') {
    ctx.fillStyle = `rgba(244, 63, 94, ${0.2 * alpha + 0.08})`;
    ctx.beginPath();
    ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(250, 204, 21, ${0.85 * alpha})`;
    ctx.lineWidth = 0.14;
    ctx.stroke();
    ctx.rotate(-timeSec * 4);
    ctx.strokeStyle = `rgba(251, 113, 133, ${0.7 * alpha})`;
    ctx.setLineDash([0.6, 0.4]);
    ctx.beginPath();
    ctx.arc(0, 0, z.radius * 0.65, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (z.kind === 'barrel') {
    ctx.fillStyle = 'rgba(43, 24, 10, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 0.15, 0.72, 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(timeSec * 12);
    ctx.fillStyle = '#92400E';
    ctx.strokeStyle = '#2B1B0E';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.roundRect(-0.55, -0.45, 1.1, 0.9, 0.22);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(-0.25, -0.45, 0.12, 0.9);
    ctx.fillRect(0.13, -0.45, 0.12, 0.9);
  } else {
    const color =
      z.cardId === 'desert_bolt'
        ? `rgba(56, 189, 248, ${0.45 * alpha})`
        : z.cardId === 'needle_rain'
          ? `rgba(101, 163, 13, ${0.35 * alpha})`
          : `rgba(234, 88, 12, ${0.48 * alpha})`;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, z.radius * (1.05 - 0.15 * alpha), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 251, 235, ${0.7 * alpha})`;
    ctx.lineWidth = 0.12;
    ctx.stroke();

    if (z.cardId === 'desert_bolt') {
      ctx.strokeStyle = `rgba(224, 242, 254, ${alpha})`;
      ctx.lineWidth = 0.22;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0.2, -z.radius - 2.6);
      ctx.lineTo(-0.45, -z.radius - 0.9);
      ctx.lineTo(0.35, -0.8);
      ctx.lineTo(0, 0.2);
      ctx.stroke();
    } else if (z.cardId === 'needle_rain') {
      ctx.strokeStyle = `rgba(190, 242, 100, ${0.85 * alpha})`;
      ctx.lineWidth = 0.1;
      for (let i = 0; i < 6; i++) {
        const nx = Math.cos(i * 1.3 + timeSec) * z.radius * 0.6;
        const ny = Math.sin(i * 2.1) * z.radius * 0.45 - (alpha * 1.6);
        ctx.beginPath();
        ctx.moveTo(nx, ny - 0.65);
        ctx.lineTo(nx - 0.15, ny + 0.1);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawEffects(ctx: CanvasRenderingContext2D, effects: EffectsPool, viewerTeam: TeamId): void {
  // Death pop ghosts
  for (const g of effects.deathGhosts) {
    if (!g.active) continue;
    const t = 1 - g.life / g.maxLife;
    const dy = toDisplayY(g.y, viewerTeam);
    ctx.save();
    ctx.translate(g.x, dy - t * 0.45);
    ctx.rotate(g.dir * t * 0.9);
    const s = Math.max(0.05, 1 - t * 0.72);
    ctx.scale(s, s);
    ctx.globalAlpha = Math.max(0, (1 - t) * 0.72);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = g.color;
    ctx.lineWidth = 0.14;
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  for (const p of effects.particles) {
    if (!p.active) continue;
    const t = 1 - p.life / p.maxLife;
    const dy = toDisplayY(p.y, viewerTeam);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - t);
    ctx.translate(p.x, dy);

    if (p.kind === 'ring') {
      const r = p.size + (p.endSize - p.size) * t;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 0.14 * (1 - t * 0.6);
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(0.05, r), 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.kind === 'debris') {
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.secondary ?? '#2B1B0E';
      ctx.lineWidth = 0.04;
      ctx.fillRect(-p.size, -p.size * 0.7, p.size * 2, p.size * 1.4);
      ctx.strokeRect(-p.size, -p.size * 0.7, p.size * 2, p.size * 1.4);
    } else if (p.kind === 'spine') {
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(p.size * 1.3, 0);
      ctx.lineTo(-p.size * 0.7, -p.size * 0.35);
      ctx.lineTo(-p.size * 0.7, p.size * 0.35);
      ctx.closePath();
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.rotate(p.rotation);
      const s = p.size * (1 - t * 0.4);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.6);
      ctx.lineTo(s * 0.4, -s * 0.4);
      ctx.lineTo(s * 1.6, 0);
      ctx.lineTo(s * 0.4, s * 0.4);
      ctx.lineTo(0, s * 1.6);
      ctx.lineTo(-s * 0.4, s * 0.4);
      ctx.lineTo(-s * 1.6, 0);
      ctx.lineTo(-s * 0.4, -s * 0.4);
      ctx.closePath();
      ctx.fill();
    } else if (p.kind === 'smoke') {
      const s = p.size + (p.endSize - p.size) * t;
      ctx.globalAlpha = Math.max(0, (1 - t) * 0.55);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, s, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * (1 - t * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Flying crowns from destroyed towers arcing to the top score HUD
  for (const c of effects.flyingCrowns) {
    if (!c.active) continue;
    const t = Math.min(1, Math.max(0, 1 - c.life / c.maxLife));
    const ease = t * t * (3 - 2 * t);
    const inv = 1 - ease;
    const sy = toDisplayY(c.startY, viewerTeam);
    const cx = inv * inv * c.startX + 2 * inv * ease * c.ctrlX + ease * ease * c.endX;
    const cy = inv * inv * sy + 2 * inv * ease * c.ctrlY + ease * ease * c.endY;
    const scale = 1.45 - 0.55 * ease + Math.sin(ease * Math.PI) * 0.45;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.sin(ease * Math.PI * 2) * 0.25);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.moveTo(-0.55, 0.35);
    ctx.lineTo(-0.62, -0.3);
    ctx.lineTo(-0.22, 0.0);
    ctx.lineTo(0, -0.48);
    ctx.lineTo(0.22, 0.0);
    ctx.lineTo(0.62, -0.3);
    ctx.lineTo(0.55, 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.arc(0, 0.08, 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const t of effects.texts) {
    if (!t.active) continue;
    const progress = 1 - t.life / t.maxLife;
    const pop = progress < 0.2 ? 0.75 + (progress / 0.2) * 0.45 : 1.2 - (progress - 0.2) * 0.25;
    const dy = toDisplayY(t.y, viewerTeam);
    ctx.save();
    ctx.translate(t.x, dy);
    ctx.scale((1 / 25) * t.scale * pop, (1 / 25) * t.scale * pop);
    ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
    ctx.font = '800 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.8;
    ctx.strokeStyle = '#1E293B';
    ctx.strokeText(t.text, 0, 0);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, 0, 0);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawCenterBanner(ctx: CanvasRenderingContext2D, banner: ArenaBanner): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, banner.alpha));
  ctx.translate(ARENA.width / 2, ARENA.height / 2 - 2.4);
  ctx.scale(1 / 24, 1 / 24);

  ctx.fillStyle = 'rgba(43, 24, 10, 0.85)';
  ctx.strokeStyle = banner.color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-145, -30, 290, banner.subtext ? 62 : 44, 14);
  ctx.fill();
  ctx.stroke();

  ctx.font = '800 22px "Bricolage Grotesque", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = banner.color;
  ctx.fillText(banner.text, 0, banner.subtext ? -9 : 0);

  if (banner.subtext) {
    ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#FFFBEB';
    ctx.fillText(banner.subtext, 0, 14);
  }
  ctx.restore();
}

function drawEmoteBubble(ctx: CanvasRenderingContext2D, emote: ActiveEmoteBubble, viewerTeam: TeamId): void {
  const isAlly = emote.team === viewerTeam;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, emote.alpha));
  ctx.translate(ARENA.width / 2, isAlly ? ARENA.height - 6.8 : 6.8);
  ctx.scale(1 / 22, 1 / 22);

  ctx.fillStyle = '#FFF8EB';
  ctx.strokeStyle = '#432814';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-64, -28, 128, 48, 16);
  ctx.fill();
  ctx.stroke();

  ctx.font = '700 20px "Bricolage Grotesque", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#29180B';
  ctx.fillText(`${emote.symbol} ${emote.label}`, 0, -4);
  ctx.restore();
}
