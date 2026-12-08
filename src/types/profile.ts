import type { WordStatus } from './index';

export type YearGroup = 'Reception' | 'Year1' | 'Year2';
/** Ages we can make a year-group suggestion for. */
export type ChildAge = 4 | 5 | 6 | 7;
export type PhonicsPhase = 2 | 3 | 4 | 5;
export type Theme = 'robot' | 'mystical' | 'monster';

// Legacy type for migration
export type ReadingAge =
  | 'age4-5'
  | 'age5-6'
  | 'age6-7'
  | 'age7-8'
  | 'age8-9'
  | 'age9-10'
  | 'age10-11';

export interface ReadingAids {
  lightbox: boolean;
  ruler: boolean;
}

export interface WordAttempt {
  id: string;
  word: string;
  status: WordStatus | 'skipped';
  setId: string;
  phase: number;
  timestamp: number;
}

/**
 * How a sentence went, as judged by the grown-up.
 *
 * Amy's observation: Jake reads individual words fine but "finds it hard when
 * they're in a sentence". Until now the app only ever assessed isolated words
 * and simply displayed the story - so it was measuring the skill he already
 * had and recording nothing about the one he was struggling with.
 *
 * Same three marks as words, deliberately. A child reading in context is doing
 * the same thing with more load, not a different activity, and one vocabulary
 * keeps the recap speaking a single language.
 */
export interface SentenceAttempt {
  id: string;
  sentence: string;
  status: WordStatus;
  setId: string;
  phase: number;
  timestamp: number;
}

export interface ChildProfile {
  id: string;
  name: string;

  /**
   * Age in years, as given by the grown-up at setup. Used to suggest a year
   * group - it can't decide one, because UK year groups overlap by age.
   * Optional: profiles created before this was asked for won't have it.
   */
  age?: ChildAge;

  // Year and phase selection
  yearGroup: YearGroup;
  phonicsPhase: PhonicsPhase;
  includedPhases: PhonicsPhase[];

  // Timestamps
  createdAt: string;
  lastPlayed: string;

  // Theme preference
  preferredTheme?: Theme;

  /** Reading background colour, chosen once before the first game (hex). */
  readingColor?: string;

  // Progress tracking
  progress?: {
    completedSetIds: string[];
  };

  // Word-level assessment history
  wordHistory?: WordAttempt[];

  /** Sentence-level assessment - how the same words went in context. */
  sentenceHistory?: SentenceAttempt[];

  // WORKSTREAM A: Reading aids
  readingAids: ReadingAids;

  // WORKSTREAM B: Phonics features
  enabledSounds: string[];
  parentOverride: boolean;
  visualPhonemeMarking: boolean;

  // Parent guide
  hasSeenParentGuide: boolean;

  /**
   * Whether Bloxie's in-session tour has run. Separate from hasSeenParentGuide
   * on purpose: "How to play" used to set that flag on its way out, so the tour
   * that explains the actual buttons never got to show.
   */
  hasSeenSessionTour?: boolean;
}

export interface AppStorage {
  profiles: ChildProfile[];
  activeProfileId: string | null;
  hasSeenPrivacyNotice: boolean;
}

export const YEAR_GROUP_LABELS: Record<YearGroup, { label: string; ageRange: string }> = {
  Reception: { label: 'Reception', ageRange: 'age 4-5' },
  Year1: { label: 'Year 1', ageRange: 'age 5-6' },
  Year2: { label: 'Year 2', ageRange: 'age 6-7' },
};

export const AGE_OPTIONS: ChildAge[] = [4, 5, 6, 7];

/**
 * Suggests the most likely year group for an age.
 *
 * This is a hint, never a rule. UK year groups overlap by age (Reception 4-5,
 * Year 1 5-6, Year 2 6-7), so a 5-year-old could be in either of the first two
 * depending on their birth month and the time of year. The grown-up can always
 * pick a different card.
 */
export function recommendYearGroupForAge(age: ChildAge): YearGroup {
  if (age <= 4) return 'Reception';
  if (age === 5) return 'Year1';
  return 'Year2';
}

/** The phases a Reception class works through across the school year. */
export type ReceptionPhase = 2 | 3 | 4;

/**
 * Suggests which phase a Reception class is most likely on right now.
 *
 * Reception works through the phases across the year: Phase 2 in the autumn
 * term, Phase 3 in spring, Phase 4 in summer. Like the year-group suggestion,
 * this is a hint, never a rule - schools pace it differently, so the grown-up
 * still picks.
 */
export function recommendReceptionPhase(date: Date = new Date()): ReceptionPhase {
  const month = date.getMonth(); // 0 = January
  if (month >= 8) return 2; // September–December: autumn term
  if (month <= 2) return 3; // January–March: spring term
  return 4; // April–August: summer term
}

export const PHASE_INFO: Record<PhonicsPhase, { title: string; description: string }> = {
  2: { title: 'Starting sounds', description: 'First letter sounds: s, a, t, p, i, n…' },
  3: { title: 'More sounds', description: 'Two letters, one sound: ch, sh, ai, ee, igh…' },
  4: { title: 'Blending words', description: 'No new sounds – words like: spot, crash, jump…' },
  5: { title: 'Spelling patterns', description: 'New ways to spell known sounds: a-e, i-e, ay, ea…' },
};

export const THEME_LABELS: Record<Theme, { label: string; emoji: string }> = {
  robot: { label: 'Robot', emoji: '🤖' },
  mystical: { label: 'Mystical', emoji: '🦄' },
  monster: { label: 'Monster', emoji: '👾' },
};

// Default values for new profiles
export function getDefaultReadingAids(): ReadingAids {
  return {
    lightbox: false,
    ruler: false,
  };
}

export function getDefaultProfileValues(yearGroup: YearGroup): Partial<ChildProfile> {
  switch (yearGroup) {
    case 'Reception':
      return {
        yearGroup: 'Reception',
        phonicsPhase: 2,
        includedPhases: [2],
        readingAids: getDefaultReadingAids(),
        enabledSounds: [],
        parentOverride: false,
        visualPhonemeMarking: true,
        hasSeenParentGuide: false,
      };
    case 'Year1':
      return {
        yearGroup: 'Year1',
        phonicsPhase: 5,
        includedPhases: [5],
        readingAids: getDefaultReadingAids(),
        enabledSounds: [],
        parentOverride: false,
        visualPhonemeMarking: true,
        hasSeenParentGuide: false,
      };
    case 'Year2':
      return {
        yearGroup: 'Year2',
        phonicsPhase: 5,
        includedPhases: [2, 3, 4, 5],
        readingAids: getDefaultReadingAids(),
        enabledSounds: [],
        parentOverride: false,
        visualPhonemeMarking: true,
        hasSeenParentGuide: false,
      };
  }
}
