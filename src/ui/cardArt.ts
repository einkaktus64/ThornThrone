import { CARDS, type CardId } from '../data/cards';
import type { ChestTierId } from '../data/chests';

export function getCrownEmblemSvg(): string {
  return `
    <svg viewBox="0 0 120 72" class="emblem-svg" aria-hidden="true">
      <defs>
        <linearGradient id="crownGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FDE047" />
          <stop offset="100%" stop-color="#D97706" />
        </linearGradient>
      </defs>
      <path d="M22 58 L98 14" stroke="#3E8E41" stroke-width="8" stroke-linecap="round" />
      <path d="M98 58 L22 14" stroke="#3E8E41" stroke-width="8" stroke-linecap="round" />
      <path d="M26 52 L20 22 L42 36 L60 12 L78 36 L100 22 L94 52 Z"
        fill="url(#crownGold)" stroke="#5C2D0C" stroke-width="3.5" stroke-linejoin="round" />
      <rect x="26" y="50" width="68" height="10" rx="4" fill="#B45309" stroke="#5C2D0C" stroke-width="3" />
      <circle cx="60" cy="36" r="5" fill="#2563EB" stroke="#FFFBEB" stroke-width="1.5" />
      <circle cx="40" cy="40" r="3.5" fill="#EA580C" />
      <circle cx="80" cy="40" r="3.5" fill="#EA580C" />
    </svg>
  `;
}

export function getSapDropSvg(): string {
  return `
    <svg viewBox="0 0 24 24" class="sap-svg" aria-hidden="true">
      <path d="M12 2 C12 2 5 10.5 5 15.2 C5 19.1 8.1 22 12 22 C15.9 22 19 19.1 19 15.2 C19 10.5 12 2 12 2 Z"
        fill="#10B981" stroke="#064E3B" stroke-width="1.8" />
      <path d="M9.5 14.5 C9.5 16.5 10.6 18 12.2 18.4" stroke="#A7F3D0" stroke-width="1.6" stroke-linecap="round" fill="none" />
    </svg>
  `;
}

export function getCoinSvg(className = 'coin-svg'): string {
  return `
    <svg viewBox="0 0 24 24" class="${className}" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#F59E0B" stroke="#78350F" stroke-width="2" />
      <circle cx="12" cy="12" r="6.5" fill="#FDE047" stroke="#B45309" stroke-width="1.2" />
      <path d="M12 8 L14 12 L12 16 L10 12 Z" fill="#B45309" />
    </svg>
  `;
}

export function getChestSvg(tier: ChestTierId, opened = false, className = 'chest-svg'): string {
  const palette =
    tier === 'wooden'
      ? { body: '#A16207', trim: '#78350F', band: '#94A3B8', gem: '#34D399', glow: '#FDE047' }
      : tier === 'gold'
        ? { body: '#D97706', trim: '#92400E', band: '#FDE047', gem: '#38BDF8', glow: '#FEF08A' }
        : { body: '#9F1239', trim: '#4C0519', band: '#FB7185', gem: '#FDE047', glow: '#FDA4AF' };

  return `
    <svg viewBox="0 0 88 76" class="${className}" aria-hidden="true">
      ${
        opened
          ? `
            <polygon points="18,34 6,4 82,4 70,34" fill="${palette.glow}" opacity="0.34" />
            <polygon points="26,34 20,2 68,2 62,34" fill="#FFFBEB" opacity="0.48" />
            <path d="M12 34 L17 11 Q44 3 71 11 L76 34 Z" fill="${palette.trim}" stroke="#2B1B0E" stroke-width="3" stroke-linejoin="round" />
            <path d="M22 10 L26 28 M66 10 L62 28" stroke="${palette.band}" stroke-width="4" stroke-linecap="round" />
            <ellipse cx="44" cy="34" rx="25" ry="7.5" fill="#1F1209" stroke="#2B1B0E" stroke-width="2.5" />
            <ellipse cx="44" cy="34" rx="21" ry="5.5" fill="${palette.glow}" opacity="0.92" />
            <rect x="12" y="34" width="64" height="34" rx="7" fill="${palette.body}" stroke="#2B1B0E" stroke-width="3" />
            <rect x="22" y="34" width="8" height="34" rx="2" fill="${palette.band}" stroke="#2B1B0E" stroke-width="2" />
            <rect x="58" y="34" width="8" height="34" rx="2" fill="${palette.band}" stroke="#2B1B0E" stroke-width="2" />
            <rect x="38" y="39" width="12" height="12" rx="3" fill="${palette.gem}" stroke="#2B1B0E" stroke-width="2" />
            <circle cx="44" cy="45" r="2.2" fill="#FFFBEB" />
          `
          : `
            <ellipse cx="44" cy="67" rx="28" ry="4.5" fill="#2B1B0E" opacity="0.22" />
            <rect x="12" y="30" width="64" height="35" rx="7" fill="${palette.body}" stroke="#2B1B0E" stroke-width="3" />
            <path d="M12 32 Q44 12 76 32 L76 38 L12 38 Z" fill="${palette.trim}" stroke="#2B1B0E" stroke-width="3" stroke-linejoin="round" />
            <rect x="22" y="25" width="8" height="40" rx="2.5" fill="${palette.band}" stroke="#2B1B0E" stroke-width="2" />
            <rect x="58" y="25" width="8" height="40" rx="2.5" fill="${palette.band}" stroke="#2B1B0E" stroke-width="2" />
            <rect x="37" y="32" width="14" height="14" rx="3.5" fill="${palette.gem}" stroke="#2B1B0E" stroke-width="2.2" />
            <circle cx="44" cy="39" r="2.5" fill="#FFFBEB" />
          `
      }
    </svg>
  `;
}

function getChestPalette(tier: ChestTierId) {
  return tier === 'wooden'
    ? { body: '#A16207', trim: '#78350F', band: '#94A3B8', gem: '#34D399', glow: '#FDE047', crack: '#FEF08A' }
    : tier === 'gold'
      ? { body: '#D97706', trim: '#92400E', band: '#FDE047', gem: '#38BDF8', glow: '#FEF08A', crack: '#7DD3FC' }
      : { body: '#9F1239', trim: '#4C0519', band: '#FB7185', gem: '#FDE047', glow: '#FDA4AF', crack: '#FDE047' };
}

export function getChestBaseSvg(tier: ChestTierId, opened = false, className = 'chest-part-svg'): string {
  const palette = getChestPalette(tier);
  return `
    <svg viewBox="0 0 88 76" class="${className}" aria-hidden="true">
      <ellipse cx="44" cy="67" rx="28" ry="4.5" fill="#1F1209" opacity="0.32" />
      ${
        opened
          ? `
            <ellipse cx="44" cy="34" rx="26" ry="8" fill="#1F1209" stroke="#2B1B0E" stroke-width="2.5" />
            <ellipse cx="44" cy="34" rx="21" ry="5.5" fill="${palette.glow}" opacity="0.95" />
          `
          : `
            <ellipse cx="44" cy="34" rx="25" ry="5.5" fill="#1F1209" />
          `
      }
      <rect x="12" y="34" width="64" height="34" rx="7" fill="${palette.body}" stroke="#2B1B0E" stroke-width="3" />
      <rect x="22" y="34" width="8" height="34" rx="2" fill="${palette.band}" stroke="#2B1B0E" stroke-width="2" />
      <rect x="58" y="34" width="8" height="34" rx="2" fill="${palette.band}" stroke="#2B1B0E" stroke-width="2" />
      <rect x="37" y="37" width="14" height="14" rx="3.5" fill="${palette.gem}" stroke="#2B1B0E" stroke-width="2.2" />
      <circle cx="44" cy="44" r="2.5" fill="#FFFBEB" />
    </svg>
  `;
}

export function getChestLidSvg(tier: ChestTierId, className = 'chest-part-svg'): string {
  const palette = getChestPalette(tier);
  return `
    <svg viewBox="0 0 88 76" class="${className}" aria-hidden="true">
      <path d="M12 32 Q44 9 76 32 L76 39 L12 39 Z" fill="${palette.trim}" stroke="#2B1B0E" stroke-width="3" stroke-linejoin="round" />
      <path d="M18 31 Q44 15 70 31" fill="none" stroke="${palette.glow}" stroke-width="2" opacity="0.38" />
      <rect x="22" y="23" width="8" height="16" rx="2.5" fill="${palette.band}" stroke="#2B1B0E" stroke-width="2" />
      <rect x="58" y="23" width="8" height="16" rx="2.5" fill="${palette.band}" stroke="#2B1B0E" stroke-width="2" />
      <rect x="39" y="28" width="10" height="10" rx="2.5" fill="${palette.band}" stroke="#2B1B0E" stroke-width="2" />
    </svg>
  `;
}

export function getChestCracksSvg(tier: ChestTierId, level: 1 | 2 | 3, className = 'chest-cracks-svg'): string {
  const palette = getChestPalette(tier);
  const paths: string[] = [];
  if (level >= 1) {
    paths.push(
      `<path d="M44 26 L41 34 L47 40 L43 49" fill="none" stroke="${palette.crack}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />`,
      `<path d="M44 26 L41 34 L47 40 L43 49" fill="none" stroke="#FFFFFF" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" />`,
    );
  }
  if (level >= 2) {
    paths.push(
      `<path d="M24 28 L31 35 L27 46 L33 56" fill="none" stroke="${palette.crack}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />`,
      `<path d="M64 29 L57 37 L62 47 L55 57" fill="none" stroke="${palette.crack}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />`,
      `<path d="M24 28 L31 35 L27 46 L33 56 M64 29 L57 37 L62 47 L55 57" fill="none" stroke="#FFFFFF" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" />`,
    );
  }
  if (level >= 3) {
    paths.push(
      `<path d="M13 36 L25 36 L34 32 L44 37 L54 32 L63 36 L75 36" fill="none" stroke="${palette.crack}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />`,
      `<path d="M44 16 L40 26 L48 31 M30 62 L38 52 L44 58 L52 51 L59 61" fill="none" stroke="${palette.crack}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />`,
      `<path d="M13 36 L25 36 L34 32 L44 37 L54 32 L63 36 L75 36" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />`,
    );
  }
  return `
    <svg viewBox="0 0 88 76" class="${className}" aria-hidden="true">
      ${paths.join('')}
    </svg>
  `;
}

export function getCardBackSvg(): string {
  return `
    <svg viewBox="0 0 120 160" class="card-back-svg" aria-hidden="true">
      <rect x="6" y="6" width="108" height="148" rx="14" fill="#3B2314" stroke="#F59E0B" stroke-width="4" />
      <rect x="14" y="14" width="92" height="132" rx="9" fill="#5C361C" stroke="#FDE68A" stroke-width="2" stroke-dasharray="6 4" />
      <g opacity="0.22" stroke="#FDE68A" stroke-width="2">
        <line x1="22" y1="22" x2="98" y2="138" />
        <line x1="98" y1="22" x2="22" y2="138" />
      </g>
      <circle cx="60" cy="80" r="30" fill="#2B180A" stroke="#F59E0B" stroke-width="3" />
      <path d="M40 94 L37 68 L51 79 L60 58 L69 79 L83 68 L80 94 Z"
        fill="#FBBF24" stroke="#432814" stroke-width="2.5" stroke-linejoin="round" />
      <rect x="40" y="92" width="40" height="8" rx="3" fill="#B45309" stroke="#432814" stroke-width="2" />
      <circle cx="60" cy="80" r="4" fill="#10B981" stroke="#FFFBEB" stroke-width="1.2" />
    </svg>
  `;
}

export function getCardArtSvg(cardId: CardId): string {
  const accent = CARDS[cardId].accentColor;
  let glyph = '';

  switch (cardId) {
    case 'thorn_squire':
      glyph = `
        <circle cx="32" cy="34" r="16" fill="#3E8E41" stroke="#2B1B0E" stroke-width="2.5"/>
        <path d="M22 20 Q32 10 42 20" fill="#2563EB" stroke="#2B1B0E" stroke-width="2"/>
        <rect x="11" y="25" width="9" height="18" rx="3" fill="#B45309" stroke="#2B1B0E" stroke-width="2"/>
        <circle cx="28" cy="33" r="2.2" fill="#1E293B"/><circle cx="36" cy="33" r="2.2" fill="#1E293B"/>
      `;
      break;
    case 'needle_archers':
      glyph = `
        <circle cx="24" cy="36" r="11" fill="#2E9E76" stroke="#2B1B0E" stroke-width="2.2"/>
        <circle cx="40" cy="32" r="11" fill="#2E9E76" stroke="#2B1B0E" stroke-width="2.2"/>
        <path d="M13 33 A11 11 0 0 1 35 33 Z" fill="#2563EB"/>
        <path d="M29 29 A11 11 0 0 1 51 29 Z" fill="#2563EB"/>
        <path d="M46 18 Q54 32 46 46" fill="none" stroke="#92400E" stroke-width="2.5"/>
      `;
      break;
    case 'boulder_cactus':
      glyph = `
        <rect x="14" y="16" width="36" height="34" rx="10" fill="#6D8C54" stroke="#2B1B0E" stroke-width="2.5"/>
        <rect x="9" y="24" width="9" height="18" rx="3" fill="#94A3B8" stroke="#2B1B0E" stroke-width="2"/>
        <rect x="46" y="24" width="9" height="18" rx="3" fill="#94A3B8" stroke="#2B1B0E" stroke-width="2"/>
        <circle cx="26" cy="32" r="2.5" fill="#1E293B"/><circle cx="38" cy="32" r="2.5" fill="#1E293B"/>
      `;
      break;
    case 'sand_fleas':
      glyph = `
        <ellipse cx="22" cy="38" rx="8" ry="6" fill="#D99B43" stroke="#2B1B0E" stroke-width="2"/>
        <ellipse cx="41" cy="36" rx="8" ry="6" fill="#D99B43" stroke="#2B1B0E" stroke-width="2"/>
        <ellipse cx="32" cy="24" rx="8" ry="6" fill="#E6AD55" stroke="#2B1B0E" stroke-width="2"/>
      `;
      break;
    case 'gale_vulture':
      glyph = `
        <path d="M8 26 L32 34 L56 26 L44 38 L20 38 Z" fill="#7A5440" stroke="#2B1B0E" stroke-width="2.2"/>
        <circle cx="32" cy="32" r="10" fill="#8C624A" stroke="#2B1B0E" stroke-width="2.2"/>
        <polygon points="29,36 35,36 32,44" fill="#FACC15" stroke="#2B1B0E" stroke-width="1.5"/>
      `;
      break;
    case 'fire_blossom':
      glyph = `
        <circle cx="32" cy="18" r="7" fill="#FB923C"/><circle cx="44" cy="25" r="7" fill="#FB923C"/>
        <circle cx="44" cy="39" r="7" fill="#FB923C"/><circle cx="32" cy="46" r="7" fill="#FB923C"/>
        <circle cx="20" cy="39" r="7" fill="#FB923C"/><circle cx="20" cy="25" r="7" fill="#FB923C"/>
        <circle cx="32" cy="32" r="12" fill="#DC2626" stroke="#2B1B0E" stroke-width="2.2"/>
        <circle cx="32" cy="32" r="5" fill="#FEF08A"/>
      `;
      break;
    case 'dash_lizard':
      glyph = `
        <ellipse cx="32" cy="34" rx="13" ry="17" fill="#EA7E2A" stroke="#2B1B0E" stroke-width="2.4"/>
        <rect x="29" y="18" width="6" height="24" rx="3" fill="#2563EB"/>
        <circle cx="26" cy="27" r="2.2" fill="#1E293B"/><circle cx="38" cy="27" r="2.2" fill="#1E293B"/>
      `;
      break;
    case 'glow_beetles':
      glyph = `
        <ellipse cx="20" cy="28" rx="9" ry="5" fill="#BAE6FD" opacity="0.85"/>
        <ellipse cx="44" cy="28" rx="9" ry="5" fill="#BAE6FD" opacity="0.85"/>
        <circle cx="24" cy="36" r="8" fill="#14B8A6" stroke="#2B1B0E" stroke-width="2"/>
        <circle cx="40" cy="36" r="8" fill="#14B8A6" stroke="#2B1B0E" stroke-width="2"/>
        <circle cx="32" cy="24" r="8" fill="#2DD4BF" stroke="#2B1B0E" stroke-width="2"/>
      `;
      break;
    case 'shell_snail':
      glyph = `
        <circle cx="32" cy="34" r="16" fill="#A47148" stroke="#2B1B0E" stroke-width="2.5"/>
        <path d="M32 34 m-9 0 a9 9 0 1 1 14 7" fill="none" stroke="#FEF3C7" stroke-width="3" stroke-linecap="round"/>
        <circle cx="32" cy="18" r="4" fill="#2563EB"/>
      `;
      break;
    case 'scorpion_hunter':
      glyph = `
        <circle cx="19" cy="22" r="6" fill="#C53030" stroke="#2B1B0E" stroke-width="2"/>
        <circle cx="45" cy="22" r="6" fill="#C53030" stroke="#2B1B0E" stroke-width="2"/>
        <ellipse cx="32" cy="36" rx="13" ry="14" fill="#9B2C2C" stroke="#2B1B0E" stroke-width="2.4"/>
        <circle cx="32" cy="46" r="5" fill="#2563EB"/>
      `;
      break;
    case 'thorn_launcher':
      glyph = `
        <circle cx="32" cy="34" r="17" fill="#8B5A2B" stroke="#2B1B0E" stroke-width="2.4"/>
        <circle cx="32" cy="34" r="10" fill="#2563EB"/>
        <rect x="29" y="14" width="6" height="24" rx="2" fill="#334155" stroke="#0F172A" stroke-width="1.5"/>
      `;
      break;
    case 'root_nest':
      glyph = `
        <circle cx="32" cy="34" r="18" fill="#7C5A34" stroke="#2B1B0E" stroke-width="2.4"/>
        <circle cx="32" cy="34" r="10" fill="#291D12"/>
        <circle cx="28" cy="35" r="3.5" fill="#60A5FA"/><circle cx="36" cy="32" r="3.2" fill="#60A5FA"/>
      `;
      break;
    case 'meteor_cactus':
      glyph = `
        <circle cx="32" cy="34" r="15" fill="#EA580C" stroke="#7C2D12" stroke-width="2.5"/>
        <circle cx="32" cy="34" r="10" fill="#3E8E41" stroke="#2B1B0E" stroke-width="2"/>
        <path d="M16 14 L24 22 M46 16 L38 24" stroke="#FDBA74" stroke-width="3" stroke-linecap="round"/>
      `;
      break;
    case 'needle_rain':
      glyph = `
        <path d="M18 16 L14 34 M32 14 L28 38 M46 18 L42 36 M24 28 L20 48 M40 28 L36 48"
          stroke="#4D7C0F" stroke-width="4" stroke-linecap="round"/>
      `;
      break;
    case 'desert_bolt':
      glyph = `
        <polygon points="36,12 20,34 31,34 27,52 44,29 33,29"
          fill="#38BDF8" stroke="#0C4A6E" stroke-width="2.2" stroke-linejoin="round"/>
      `;
      break;
    case 'oasis_spring':
      glyph = `
        <ellipse cx="32" cy="38" rx="18" ry="10" fill="#06B6D4" stroke="#164E63" stroke-width="2.2"/>
        <path d="M32 16 C32 16 25 25 25 29 A7 7 0 0 0 39 29 C39 25 32 16 32 16 Z"
          fill="#67E8F9" stroke="#155E75" stroke-width="2"/>
      `;
      break;

    // === 16 NEW DESERT CARDS ===
    case 'pebble_pups':
      glyph = `
        <circle cx="22" cy="38" r="8" fill="#A68A64" stroke="#2B1B0E" stroke-width="2"/>
        <circle cx="42" cy="38" r="8" fill="#A68A64" stroke="#2B1B0E" stroke-width="2"/>
        <circle cx="32" cy="24" r="9" fill="#B89B74" stroke="#2B1B0E" stroke-width="2.2"/>
        <path d="M25 22 L39 22" stroke="#5C4033" stroke-width="2.5"/>
        <circle cx="29" cy="26" r="1.7" fill="#1E293B"/><circle cx="35" cy="26" r="1.7" fill="#1E293B"/>
      `;
      break;
    case 'cactus_guard':
      glyph = `
        <circle cx="23" cy="35" r="11" fill="#2F7A4D" stroke="#2B1B0E" stroke-width="2.2"/>
        <circle cx="41" cy="33" r="11" fill="#2F7A4D" stroke="#2B1B0E" stroke-width="2.2"/>
        <line x1="15" y1="15" x2="15" y2="47" stroke="#78350F" stroke-width="3" stroke-linecap="round"/>
        <polygon points="15,10 11,18 19,18" fill="#CBD5E1" stroke="#2B1B0E" stroke-width="1.5"/>
        <rect x="35" y="25" width="12" height="14" rx="3" fill="#2563EB" stroke="#2B1B0E" stroke-width="1.8"/>
      `;
      break;
    case 'dune_slingers':
      glyph = `
        <circle cx="23" cy="36" r="10" fill="#B87A3D" stroke="#2B1B0E" stroke-width="2.2"/>
        <circle cx="40" cy="33" r="10" fill="#C98A4B" stroke="#2B1B0E" stroke-width="2.2"/>
        <path d="M16 29 L30 29" stroke="#FDE047" stroke-width="3" stroke-linecap="round"/>
        <path d="M33 26 L47 26" stroke="#FDE047" stroke-width="3" stroke-linecap="round"/>
        <circle cx="49" cy="18" r="4" fill="#94A3B8" stroke="#2B1B0E" stroke-width="1.8"/>
      `;
      break;
    case 'sun_totem':
      glyph = `
        <polygon points="24,50 28,16 36,16 40,50" fill="#CA8A04" stroke="#2B1B0E" stroke-width="2.3"/>
        <circle cx="32" cy="21" r="9" fill="#FDE047" stroke="#2B1B0E" stroke-width="2.2"/>
        <circle cx="32" cy="21" r="4" fill="#EA580C"/>
      `;
      break;
    case 'barrel_roller':
      glyph = `
        <rect x="14" y="20" width="36" height="24" rx="8" fill="#92400E" stroke="#2B1B0E" stroke-width="2.5"/>
        <line x1="23" y1="20" x2="23" y2="44" stroke="#CBD5E1" stroke-width="3"/>
        <line x1="41" y1="20" x2="41" y2="44" stroke="#CBD5E1" stroke-width="3"/>
        <polygon points="10,27 14,24 14,30" fill="#4D7C0F"/><polygon points="54,35 50,32 50,38" fill="#4D7C0F"/>
      `;
      break;
    case 'quicksand_trap':
      glyph = `
        <ellipse cx="32" cy="34" rx="20" ry="14" fill="#D97706" stroke="#78350F" stroke-width="2.2"/>
        <ellipse cx="32" cy="34" rx="13" ry="8" fill="#B45309"/>
        <ellipse cx="32" cy="34" rx="6" ry="3.5" fill="#451A03"/>
      `;
      break;
    case 'camel_lancer':
      glyph = `
        <ellipse cx="30" cy="36" rx="14" ry="12" fill="#D97706" stroke="#2B1B0E" stroke-width="2.4"/>
        <circle cx="34" cy="22" r="8" fill="#3E8E41" stroke="#2B1B0E" stroke-width="2.2"/>
        <line x1="14" y1="26" x2="54" y2="16" stroke="#CBD5E1" stroke-width="3.5" stroke-linecap="round"/>
        <polygon points="56,15 47,14 49,21" fill="#FDE047" stroke="#2B1B0E" stroke-width="1.5"/>
      `;
      break;
    case 'vulture_flock':
      glyph = `
        <path d="M10 38 L22 42 L34 38 L22 45 Z" fill="#6D4C3D" stroke="#2B1B0E" stroke-width="1.8"/>
        <path d="M30 38 L42 42 L54 38 L42 45 Z" fill="#6D4C3D" stroke="#2B1B0E" stroke-width="1.8"/>
        <path d="M16 20 L32 27 L48 20 L38 30 L26 30 Z" fill="#8C624A" stroke="#2B1B0E" stroke-width="2"/>
        <circle cx="32" cy="25" r="5.5" fill="#A16207" stroke="#2B1B0E" stroke-width="1.8"/>
      `;
      break;
    case 'sunbeam_prism':
      glyph = `
        <circle cx="32" cy="40" r="14" fill="#4C1D95" stroke="#2B1B0E" stroke-width="2.4"/>
        <polygon points="32,12 44,36 20,36" fill="#A855F7" stroke="#2B1B0E" stroke-width="2.2"/>
        <circle cx="32" cy="28" r="4.5" fill="#FDE047"/>
      `;
      break;
    case 'sandworm':
      glyph = `
        <path d="M18 46 Q20 20 32 16 Q44 20 46 46 Z" fill="#9333EA" stroke="#2B1B0E" stroke-width="2.4"/>
        <circle cx="32" cy="24" r="6" fill="#3B0764" stroke="#FDE047" stroke-width="1.8"/>
        <ellipse cx="32" cy="47" rx="18" ry="5" fill="#D97706" stroke="#78350F" stroke-width="1.8"/>
      `;
      break;
    case 'mirage_weaver':
      glyph = `
        <polygon points="18,48 32,16 46,48" fill="#4F46E5" stroke="#2B1B0E" stroke-width="2.3"/>
        <circle cx="32" cy="24" r="9" fill="#3E8E41" stroke="#2B1B0E" stroke-width="2"/>
        <circle cx="48" cy="20" r="5.5" fill="#38BDF8" stroke="#1E3A8A" stroke-width="1.8"/>
      `;
      break;
    case 'canyon_cannon':
      glyph = `
        <circle cx="20" cy="42" r="8" fill="#78350F" stroke="#2B1B0E" stroke-width="2.2"/>
        <circle cx="44" cy="42" r="8" fill="#78350F" stroke="#2B1B0E" stroke-width="2.2"/>
        <rect x="18" y="20" width="28" height="18" rx="6" fill="#475569" stroke="#0F172A" stroke-width="2.4"/>
        <circle cx="48" cy="29" r="5" fill="#0F172A"/>
      `;
      break;
    case 'pharaoh_saguaro':
      glyph = `
        <rect x="18" y="18" width="28" height="32" rx="12" fill="#2E7D32" stroke="#2B1B0E" stroke-width="2.5"/>
        <polygon points="20,20 26,10 32,16 38,10 44,20" fill="#FACC15" stroke="#78350F" stroke-width="2"/>
        <circle cx="27" cy="30" r="2.5" fill="#FEF08A"/><circle cx="37" cy="30" r="2.5" fill="#FEF08A"/>
        <rect x="44" y="22" width="8" height="22" rx="3" fill="#E11D48" stroke="#2B1B0E" stroke-width="2"/>
      `;
      break;
    case 'solar_phoenix':
      glyph = `
        <path d="M8 24 Q20 14 32 30 Q44 14 56 24 L42 42 L32 36 L22 42 Z" fill="#F43F5E" stroke="#2B1B0E" stroke-width="2.2"/>
        <circle cx="32" cy="26" r="8" fill="#FB923C" stroke="#2B1B0E" stroke-width="2"/>
        <polygon points="29,29 35,29 32,37" fill="#FDE047" stroke="#2B1B0E" stroke-width="1.4"/>
      `;
      break;
    case 'thorn_colossus':
      glyph = `
        <polygon points="32,12 48,22 46,46 18,46 16,22" fill="#9F1239" stroke="#2B1B0E" stroke-width="2.5"/>
        <polygon points="10,28 16,24 16,32" fill="#FDE047"/><polygon points="54,28 48,24 48,32" fill="#FDE047"/>
        <circle cx="26" cy="29" r="2.8" fill="#FEF08A"/><circle cx="38" cy="29" r="2.8" fill="#FEF08A"/>
      `;
      break;
    case 'sands_of_time':
      glyph = `
        <polygon points="20,14 44,14 32,32" fill="#FDE047" stroke="#78350F" stroke-width="2.2"/>
        <polygon points="20,50 44,50 32,32" fill="#FB7185" stroke="#78350F" stroke-width="2.2"/>
        <line x1="18" y1="14" x2="46" y2="14" stroke="#432814" stroke-width="3" stroke-linecap="round"/>
        <line x1="18" y1="50" x2="46" y2="50" stroke="#432814" stroke-width="3" stroke-linecap="round"/>
      `;
      break;
  }

  return `
    <svg viewBox="0 0 64 64" class="card-svg" aria-hidden="true">
      <rect x="2" y="2" width="60" height="60" rx="12" fill="${accent}22" />
      ${glyph}
    </svg>
  `;
}
