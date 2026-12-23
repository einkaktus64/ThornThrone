import type { BotDifficulty } from '../ai/bot';
import type { CardId } from './cards';

export type BotPlayStyle = 'balanced' | 'aggressive' | 'control' | 'swarm' | 'siege';

export interface BotProfile {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly playStyle: BotPlayStyle;
  readonly deck: readonly CardId[];
  readonly minTrophies: number;
}

export const BOT_PROFILES: readonly BotProfile[] = [
  {
    id: 'dune_rookie',
    name: 'Pip the Sprout',
    title: 'Oasis Rookie',
    playStyle: 'balanced',
    minTrophies: 0,
    deck: ['thorn_squire', 'needle_archers', 'sand_fleas', 'fire_blossom', 'boulder_cactus', 'thorn_launcher', 'desert_bolt', 'meteor_cactus'],
  },
  {
    id: 'rusty_hopper',
    name: 'Sirocco Kid',
    title: 'Sand Sprinter',
    playStyle: 'swarm',
    minTrophies: 0,
    deck: ['sand_fleas', 'pebble_pups', 'needle_archers', 'dune_slingers', 'cactus_guard', 'sun_totem', 'needle_rain', 'desert_bolt'],
  },
  {
    id: 'canyon_raider',
    name: 'Vex Ironspine',
    title: 'Canyon Raider',
    playStyle: 'aggressive',
    minTrophies: 40,
    deck: ['dash_lizard', 'camel_lancer', 'vulture_flock', 'dune_slingers', 'barrel_roller', 'quicksand_trap', 'sand_fleas', 'desert_bolt'],
  },
  {
    id: 'mirage_keeper',
    name: 'Zara Mirage',
    title: 'Storm Mystic',
    playStyle: 'control',
    minTrophies: 120,
    deck: ['mirage_weaver', 'sunbeam_prism', 'oasis_spring', 'shell_snail', 'gale_vulture', 'needle_rain', 'quicksand_trap', 'desert_bolt'],
  },
  {
    id: 'iron_bastion',
    name: 'Gorgon Saguaro',
    title: 'Siege Mason',
    playStyle: 'siege',
    minTrophies: 220,
    deck: ['boulder_cactus', 'canyon_cannon', 'root_nest', 'thorn_launcher', 'fire_blossom', 'cactus_guard', 'meteor_cactus', 'desert_bolt'],
  },
  {
    id: 'dusk_assassin',
    name: 'Kael Sandfang',
    title: 'Dusk Stalker',
    playStyle: 'aggressive',
    minTrophies: 320,
    deck: ['sandworm', 'scorpion_hunter', 'camel_lancer', 'glow_beetles', 'barrel_roller', 'dune_slingers', 'quicksand_trap', 'desert_bolt'],
  },
  {
    id: 'solar_regent',
    name: 'Aurelia Sol',
    title: 'Solar Regent',
    playStyle: 'control',
    minTrophies: 420,
    deck: ['pharaoh_saguaro', 'solar_phoenix', 'mirage_weaver', 'sunbeam_prism', 'dune_slingers', 'sands_of_time', 'pebble_pups', 'oasis_spring'],
  },
  {
    id: 'obsidian_tyrant',
    name: 'Malakor Spine',
    title: 'Citadel Warlord',
    playStyle: 'siege',
    minTrophies: 540,
    deck: ['thorn_colossus', 'solar_phoenix', 'canyon_cannon', 'root_nest', 'sunbeam_prism', 'barrel_roller', 'sands_of_time', 'needle_archers'],
  },
];

export function getBotDifficultyForTrophies(trophies: number, fallback: BotDifficulty = 'medium'): BotDifficulty {
  if (trophies < 90) return 'easy';
  if (trophies < 260) return 'medium';
  if (trophies >= 260) return 'hard';
  return fallback;
}

export function getPlayStyleLabel(style: BotPlayStyle): string {
  switch (style) {
    case 'aggressive':
      return 'Rush';
    case 'control':
      return 'Control';
    case 'swarm':
      return 'Swarm';
    case 'siege':
      return 'Siege';
    default:
      return 'Balanced';
  }
}

export function pickBotProfileForTrophies(trophies: number, seed: number): BotProfile {
  const safeTrophies = Math.max(0, Math.floor(trophies));
  const pool = BOT_PROFILES.filter((p) => safeTrophies >= p.minTrophies);
  const effectivePool = pool.length > 0 ? pool : [BOT_PROFILES[0]];
  const idx = Math.abs(Math.floor(seed)) % effectivePool.length;
  return effectivePool[idx];
}
