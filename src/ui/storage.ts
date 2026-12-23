import { ALL_CARDS, DEFAULT_DECK, MAX_CARD_LEVEL, isValidDeck, type CardId } from '../data/cards';
import {
  createInitialProgression,
  type CollectionMap,
  type ProgressionState,
} from '../data/chests';
import type { BotDifficulty } from '../ai/bot';

const STORAGE_KEYS = {
  deck: 'thornthrone.deck.v1',
  name: 'thornthrone.name.v1',
  sound: 'thornthrone.sound.v1',
  music: 'thornthrone.music.v1',
  difficulty: 'thornthrone.difficulty.v1',
  progression: 'thornthrone.progression.v1',
  meta: 'thornthrone.meta.v1',
} as const;

export interface SavedPrefs {
  deck: CardId[];
  playerName: string;
  soundEnabled: boolean;
  musicEnabled: boolean;
  botDifficulty: BotDifficulty;
  progression: ProgressionState;
}

function sanitizeProgression(raw: unknown): ProgressionState {
  const base = createInitialProgression();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.coins === 'number' && Number.isFinite(obj.coins) && obj.coins >= 0) {
    base.coins = Math.floor(obj.coins);
  }
  if (typeof obj.vaultOpensWithoutMythic === 'number' && obj.vaultOpensWithoutMythic >= 0) {
    base.vaultOpensWithoutMythic = Math.floor(obj.vaultOpensWithoutMythic);
  }
  if (typeof obj.chestsOpened === 'number' && obj.chestsOpened >= 0) {
    base.chestsOpened = Math.floor(obj.chestsOpened);
  }
  if (typeof obj.wins === 'number' && obj.wins >= 0) {
    base.wins = Math.floor(obj.wins);
  }

  const rawCol = obj.collection as Record<string, unknown> | undefined;
  if (rawCol && typeof rawCol === 'object') {
    const col = base.collection as CollectionMap;
    for (const card of ALL_CARDS) {
      const item = rawCol[card.id] as Record<string, unknown> | undefined;
      if (item && typeof item === 'object') {
        const unlocked = card.starterUnlocked || item.unlocked === true;
        const level =
          typeof item.level === 'number' && Number.isFinite(item.level)
            ? Math.max(1, Math.min(MAX_CARD_LEVEL, Math.floor(item.level)))
            : 1;
        const copies =
          typeof item.copies === 'number' && Number.isFinite(item.copies)
            ? Math.max(0, Math.floor(item.copies))
            : 0;
        col[card.id] = { unlocked, level, copies };
      }
    }
  }

  return base;
}

export function loadPrefs(): SavedPrefs {
  let deck: CardId[] = [...DEFAULT_DECK];
  let playerName = 'Sunrider';
  let soundEnabled = true;
  let musicEnabled = true;
  let botDifficulty: BotDifficulty = 'medium';
  let progression = createInitialProgression();

  if (typeof localStorage === 'undefined') {
    return { deck, playerName, soundEnabled, musicEnabled, botDifficulty, progression };
  }

  try {
    const rawProg = localStorage.getItem(STORAGE_KEYS.progression);
    if (rawProg) {
      progression = sanitizeProgression(JSON.parse(rawProg) as unknown);
    }

    const rawDeck = localStorage.getItem(STORAGE_KEYS.deck);
    if (rawDeck) {
      const parsed = JSON.parse(rawDeck) as unknown;
      if (
        Array.isArray(parsed) &&
        isValidDeck(parsed as CardId[]) &&
        (parsed as CardId[]).every((id) => progression.collection[id]?.unlocked)
      ) {
        deck = [...(parsed as CardId[])];
      }
    }

    const rawName = localStorage.getItem(STORAGE_KEYS.name);
    if (rawName && rawName.trim().length > 0) {
      playerName = rawName.trim().slice(0, 18);
    }
    const rawSound = localStorage.getItem(STORAGE_KEYS.sound);
    if (rawSound !== null) {
      soundEnabled = rawSound === 'true';
    }
    const rawMusic = localStorage.getItem(STORAGE_KEYS.music);
    if (rawMusic !== null) {
      musicEnabled = rawMusic === 'true';
    }
    const rawDiff = localStorage.getItem(STORAGE_KEYS.difficulty);
    if (rawDiff === 'easy' || rawDiff === 'medium' || rawDiff === 'hard') {
      botDifficulty = rawDiff;
    }
  } catch {
    // Ignore storage read failures in restricted contexts
  }

  return { deck, playerName, soundEnabled, musicEnabled, botDifficulty, progression };
}

export function saveDeck(deck: readonly CardId[]): void {
  if (typeof localStorage === 'undefined' || !isValidDeck(deck)) return;
  try {
    localStorage.setItem(STORAGE_KEYS.deck, JSON.stringify(deck));
  } catch {
    // Ignore storage write failures
  }
}

export function saveProgression(progression: ProgressionState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.progression, JSON.stringify(progression));
  } catch {
    // Ignore storage write failures
  }
}

export function savePlayerName(name: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.name, name.trim().slice(0, 18));
  } catch {
    // Ignore storage write failures
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.sound, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage write failures
  }
}

export function saveMusicEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.music, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage write failures
  }
}

export function saveBotDifficulty(diff: BotDifficulty): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.difficulty, diff);
  } catch {
    // Ignore storage write failures
  }
}

export function readMetaStorage(): unknown {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.meta);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

export function writeMetaStorage(meta: unknown): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.meta, JSON.stringify(meta));
  } catch {
    // Ignore storage write failures
  }
}
