import { useCallback, useEffect, useMemo, useState } from 'react';
import { ReadingZone } from './ReadingZone/ReadingZone';
import { BuildingZone } from './BuildingZone/BuildingZone';
import { GuideContent } from './ParentGuide/GuideContent';
import { Walkthrough, type TourStep } from './Walkthrough';
import { PauseOverlay, ResumePrompt } from './ui/SessionModals';
import { useSession } from '../hooks/useSession';
import { useSpeech } from '../hooks/useSpeech';
import { useSound } from '../hooks/useSound';
import { usePartSystem, type PartTransform, type WordPosition } from '../hooks/usePartSystem';
import type { WordSet, WordStatus } from '../types';
import type {
  ChildProfile,
  PhonicsPhase,
  ReadingAids,
  SentenceAttempt,
  Theme,
  WordAttempt,
} from '../types/profile';
import { getDefaultReadingAids } from '../types/profile';
import { CONSTANTS } from '../utils/constants';
import {
  SNAPSHOT_VERSION,
  clearSnapshot,
  loadSnapshot,
  saveSnapshot,
} from '../utils/sessionPersistence';
import { clearBuild, loadBuild, saveBuild } from '../utils/buildPersistence';
import wordSetsData from '../data/wordSets.json';

interface SessionScreenProps {
  onFinish: () => void;
  onOpenSettings: () => void;
  onChangeTheme: () => void;
  activeProfile: ChildProfile | null;
  onUpdateReadingAids: (id: string, aids: ReadingAids) => void;
  onUpdatePhonemeMarking: (id: string, enabled: boolean) => void;
  onUpdateTheme?: (id: string, theme: Theme) => void;
  onUpdateProfile: (id: string, updates: Partial<Omit<ChildProfile, 'id' | 'createdAt'>>) => void;
  bgColor?: string;
}

/**
 * First-run tour over the real dashboard, told by Bloxie.
 *
 * Ordered as the loop actually runs - the child reads, the grown-up marks,
 * the part arrives, it goes on the creature - so the tour *is* the
 * explanation of the game, not a tour of the buttons. Help comes after the
 * loop, because it's what you reach for when the loop gets stuck.
 */
function tourSteps(name: string, isSmallScreen: boolean): TourStep[] {
  return [
    {
      target: 'word',
      title: `${name} reads the word`,
      body: 'Out loud, one word at a time. The lines underneath show each sound – “sh” is one sound, so it gets one line.',
    },
    {
      target: 'marks',
      title: 'Grown-up, this bit’s yours',
      body: 'After each word, tap how it went. Need to help? Tap “Let’s team up!” first – nothing here is ever “wrong”.',
    },
    {
      target: isSmallScreen ? 'tab-building' : 'build',
      title: 'Every read earns parts',
      body: isSmallScreen
        ? 'New parts wait in the Building tab. Pop over any time and drag them onto your creature!'
        : 'New parts land in the tray. Drag them onto your creature – reading and building, side by side!',
    },
    {
      target: 'soundout',
      title: 'Stuck on a word?',
      body: 'Tap the speaker to hear it, or “Sound it out” to hear each sound in turn. “Come back to it later” moves on, no fuss.',
    },
    {
      target: 'bloxie',
      title: 'And I’m always here',
      body: 'Tap me for tips on the word, the reading ruler, colours or a break. Ready? Let’s read!',
    },
  ];
}

// Shuffle array helper
function shuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// Per-profile localStorage progress tracking
const PROGRESS_STORAGE_KEY = 'robot-reading-progress';

interface ProfileProgress {
  shownSetIds: string[];
  lastSessionOrder: string[];  // IDs from the last session, to avoid same order
}

interface AllProgress {
  [profileId: string]: ProfileProgress;
}

function getAllProgress(): AllProgress {
  try {
    const stored = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      // Migrate from old format (flat shownSetIds) to per-profile
      if (parsed.shownSetIds && !Object.keys(parsed).some(k => typeof parsed[k] === 'object' && parsed[k]?.shownSetIds)) {
        return {};  // Discard old format, start fresh
      }
      return parsed;
    }
  } catch (e) {
    console.error('Failed to load progress:', e);
  }
  return {};
}

function getProfileProgress(profileId: string): ProfileProgress {
  const all = getAllProgress();
  return all[profileId] || { shownSetIds: [], lastSessionOrder: [] };
}

function saveProfileProgress(profileId: string, progress: ProfileProgress) {
  try {
    const all = getAllProgress();
    all[profileId] = progress;
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(all));
  } catch (e) {
    console.error('Failed to save progress:', e);
  }
}

/**
 * Build a session word set list that:
 * 1. Filters by the child's selected phases
 * 2. Prioritises unseen sets over previously shown ones
 * 3. Alternates between phases when multiple are selected
 * 4. Shuffles within each phase so order differs between sessions
 */
function buildSessionSets(
  allSets: WordSet[],
  includedPhases: PhonicsPhase[],
  profileId: string,
): WordSet[] {
  const progress = getProfileProgress(profileId);
  const MIN_SETS_PER_SESSION = 3;

  // 1. Filter by selected phases
  const phaseSets = allSets.filter(s => includedPhases.includes(s.phase as PhonicsPhase));

  if (phaseSets.length === 0) return shuffleArray(allSets);

  // 2. Split into unseen vs seen
  const shownIds = new Set(progress.shownSetIds);
  const unseen = phaseSets.filter(s => !shownIds.has(s.id));

  // If too few unseen, reset progress for this profile and use all
  let pool: WordSet[];
  if (unseen.length < MIN_SETS_PER_SESSION) {
    saveProfileProgress(profileId, { shownSetIds: [], lastSessionOrder: progress.lastSessionOrder });
    pool = phaseSets;
  } else {
    pool = unseen;
  }

  // 3. Group by phase and shuffle each group independently
  const byPhase = new Map<number, WordSet[]>();
  for (const s of pool) {
    const list = byPhase.get(s.phase) || [];
    list.push(s);
    byPhase.set(s.phase, list);
  }
  for (const [phase, sets] of byPhase) {
    byPhase.set(phase, shuffleArray(sets));
  }

  // 4. Interleave phases: round-robin across phases in ascending order
  const phases = [...byPhase.keys()].sort((a, b) => a - b);
  const result: WordSet[] = [];
  const indices = new Map<number, number>(phases.map(p => [p, 0]));
  let exhausted = 0;

  while (exhausted < phases.length) {
    for (const phase of phases) {
      const sets = byPhase.get(phase)!;
      const idx = indices.get(phase)!;
      if (idx < sets.length) {
        result.push(sets[idx]);
        indices.set(phase, idx + 1);
        if (idx + 1 >= sets.length) exhausted++;
      }
    }
  }

  // 5. Avoid identical ordering to last session
  //    If the first N IDs match the last session, rotate by a random offset
  const lastOrder = progress.lastSessionOrder;
  if (lastOrder.length > 0 && result.length > 1) {
    const matchCount = result.findIndex((s, i) => i >= lastOrder.length || s.id !== lastOrder[i]);
    if (matchCount > result.length / 2) {
      const offset = 1 + Math.floor(Math.random() * (result.length - 1));
      const rotated = [...result.slice(offset), ...result.slice(0, offset)];
      return rotated;
    }
  }

  return result;
}

function markSetComplete(profileId: string, setId: string, sessionOrder: string[]) {
  const progress = getProfileProgress(profileId);
  if (!progress.shownSetIds.includes(setId)) {
    progress.shownSetIds.push(setId);
  }
  progress.lastSessionOrder = sessionOrder;
  saveProfileProgress(profileId, progress);
}

export function SessionScreen({
  onFinish,
  onOpenSettings,
  onChangeTheme: _onChangeTheme,
  activeProfile,
  onUpdateReadingAids,
  onUpdatePhonemeMarking,
  onUpdateTheme,
  onUpdateProfile,
  bgColor = '#FFFFCC',
}: SessionScreenProps) {
  const [activeTab, setActiveTab] = useState<'reading' | 'building'>('reading');
  const {
    state,
    currentWord,
    currentTeachingTip,
    currentSegments,
    isCurrentWordBonus,
    currentPattern,
    currentWordSet,
    isSessionComplete,
    loadContent,
    restore,
    markWord,
    markSkipped,
    endPreBonusBreak,
    dismissBonusTransition,
    completeStory,
    goBack,
    endSession,
  } = useSession();

  const { speak, speakStoryWithHighlight, stop } = useSpeech();
  const { playObjectDrop, playDanceMusic, stopDanceMusic, setMuted } = useSound();

  // Read any interrupted session ONCE, during the first render, so the restored
  // build is in place before usePartSystem initialises. Reading it later would
  // mean mounting a fresh random character and then overwriting it.
  const [snapshot] = useState(() =>
    activeProfile ? loadSnapshot(activeProfile.id) : null
  );

  /**
   * The build from previous sessions, read once for the same reason as the
   * snapshot: it has to be in place before usePartSystem initialises.
   *
   * An interrupted session wins when both exist - its parts are the same build
   * plus whatever was earned before the interruption.
   */
  const [storedBuild] = useState(() =>
    activeProfile ? loadBuild(activeProfile.id) : null
  );

  /**
   * How each part is turned and sized. Owned here rather than in the building
   * zone so it can be saved with the rest of the build - the zone reports
   * changes up as they happen.
   */
  const [partTransforms, setPartTransforms] = useState<Record<string, PartTransform>>(
    () => storedBuild?.transforms ?? {}
  );
  const [showResumePrompt, setShowResumePrompt] = useState(!!snapshot);
  const [discardedSnapshot, setDiscardedSnapshot] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  // Parts belong to a character world, so the saved build's theme has to win
  // over the profile preference - otherwise a restored build's parts would be
  // dropped into a world they don't come from.
  const [currentTheme, setCurrentTheme] = useState<Theme>(
    snapshot?.theme ?? storedBuild?.theme ?? activeProfile?.preferredTheme ?? 'robot'
  );
  const {
    awardedParts,
    awardParts,
    onSetComplete,
    placePart,
    unplacePart,
    movePart,
    clearParts,
    resetPartSystem,
    getUpcomingForCurrentFamily,
    partsSnapshot,
  } = usePartSystem(currentTheme, snapshot?.parts ?? storedBuild?.parts);

  // Phones show reading and building as tabs, so a part earned while reading
  // lands somewhere the child can't see. The Building tab counts what's
  // arrived since they last looked. Derived, not stored: it can't drift.
  const [seenPartCount, setSeenPartCount] = useState(() => awardedParts.length);
  const unseenParts = activeTab === 'reading' ? Math.max(0, awardedParts.length - seenPartCount) : 0;
  const openBuildingTab = useCallback(() => {
    setActiveTab('building');
    setSeenPartCount(awardedParts.length);
  }, [awardedParts.length]);

  // First-run walkthrough over the real dashboard (replaces the old guide screen)
  const [tourDone, setTourDone] = useState(false);
  // Phones get the Building tab instead of a side-by-side tray, so the tour
  // points at a different place. Read once: the tour is a one-off.
  const [isSmallScreen] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  const showTour = !!activeProfile && !activeProfile.hasSeenSessionTour && !tourDone;
  const finishTour = useCallback(() => {
    setTourDone(true);
    if (activeProfile) onUpdateProfile(activeProfile.id, { hasSeenSessionTour: true });
  }, [activeProfile, onUpdateProfile]);

  const [isSoundMuted, setIsSoundMuted] = useState(false);
  // NOTE: Guide modal JSX was removed but the setter is still called by onOpenGuide
  // and the onOpenSettings handler. Left as a no-op until the Guide feature is
  // either restored or fully torn out - out of scope for the TS-error cleanup.
  const [showGuideModal, setShowGuideModal] = useState(false);

  // A resumed session keeps its original start time, so the recap still sees the
  // words read before the interruption.
  const [sessionStartTime, setSessionStartTime] = useState(
    () => snapshot?.startedAt ?? Date.now()
  );

  // Either re-enter the interrupted session, or build a fresh one.
  // IMPORTANT: only depend on phases and ID, NOT the full activeProfile object,
  // because toggling reading aids updates the profile and would reset the session.
  const profileId = activeProfile?.id ?? 'default';
  const includedPhases = activeProfile?.includedPhases;
  useEffect(() => {
    if (snapshot && !discardedSnapshot) {
      restore(snapshot.session);
      return;
    }
    const phases = includedPhases ?? [2];
    const sessionSets = buildSessionSets(
      wordSetsData.wordSets as WordSet[],
      phases,
      profileId,
    );
    loadContent(sessionSets);
  }, [loadContent, restore, profileId, includedPhases, snapshot, discardedSnapshot]);

  // Snapshot after every change, so an unexpected close loses nothing. Skipped
  // while the resume prompt is still up, because the parent has not yet chosen
  // whether this session continues - writing then could overwrite the very
  // snapshot they are being offered.
  useEffect(() => {
    if (!activeProfile || showResumePrompt) return;
    if (state.wordSets.length === 0) return;

    // A finished session is not something to resume into.
    if (isSessionComplete) {
      clearSnapshot();
      return;
    }

    saveSnapshot({
      version: SNAPSHOT_VERSION,
      profileId: activeProfile.id,
      savedAt: Date.now(),
      startedAt: sessionStartTime,
      theme: currentTheme,
      session: state,
      parts: partsSnapshot,
    });
  }, [
    activeProfile,
    showResumePrompt,
    isSessionComplete,
    state,
    partsSnapshot,
    currentTheme,
    sessionStartTime,
  ]);

  /**
   * Keep the build saved as it changes.
   *
   * Runs on every parts change rather than only at the end, because "log back
   * in and it's still there" has to survive the app being killed, not just a
   * tidy sign-out. Unlike the session snapshot this is never cleared on
   * finishing - the creation outlives the session that earned it.
   */
  useEffect(() => {
    if (!activeProfile || showResumePrompt) return;
    if (partsSnapshot.awardedParts.length === 0) return;
    saveBuild(activeProfile.id, currentTheme, partsSnapshot, partTransforms);
  }, [activeProfile, showResumePrompt, partsSnapshot, currentTheme, partTransforms]);

  const handleResumeSession = useCallback(() => {
    setShowResumePrompt(false);
  }, []);

  /**
   * Throw away the interrupted session and start a brand new one.
   *
   * The build deliberately survives. Declining to resume is a statement about
   * the reading - "we'll start today's words again" - not a decision to bin a
   * creation the child may have spent several sessions on. Starting over is
   * what the Start again button is for, and it says so.
   */
  const handleStartFresh = useCallback(() => {
    clearSnapshot();
    setDiscardedSnapshot(true);
    setShowResumePrompt(false);
    setSessionStartTime(Date.now());
  }, []);

  // Note: bonus transition is now triggered synchronously in the reducer
  // when MARK_WORD/MARK_SKIPPED advances to the bonus word position.

  // Determine word position for part awarding
  const getWordPosition = useCallback((): WordPosition => {
    return isCurrentWordBonus ? 'bonus' : 'phonics';
  }, [isCurrentWordBonus]);

  // Persist a word attempt to the profile's wordHistory
  const persistAttempt = useCallback((status: WordAttempt['status']) => {
    if (activeProfile && currentWordSet && currentWord) {
      const attempt: WordAttempt = {
        id: crypto.randomUUID(),
        word: currentWord,
        status,
        setId: currentWordSet.id,
        phase: currentWordSet.phase,
        timestamp: Date.now(),
      };
      const existing = activeProfile.wordHistory ?? [];
      onUpdateProfile(activeProfile.id, { wordHistory: [...existing, attempt] });
    }
  }, [activeProfile, currentWordSet, currentWord, onUpdateProfile]);

  /**
   * Record how a sentence went, alongside the word-level history.
   *
   * Kept in its own list rather than folded into wordHistory: a sentence is
   * not a word, and mixing them would quietly corrupt every count the recap
   * makes ("4 of 4 words read alone") the moment sentences started arriving.
   */
  const handleMarkSentence = useCallback((sentence: string, status: WordStatus) => {
    if (!activeProfile || !currentWordSet) return;
    const attempt: SentenceAttempt = {
      id: crypto.randomUUID(),
      sentence,
      status,
      setId: currentWordSet.id,
      phase: currentWordSet.phase,
      timestamp: Date.now(),
    };
    const existing = activeProfile.sentenceHistory ?? [];
    onUpdateProfile(activeProfile.id, { sentenceHistory: [...existing, attempt] });
  }, [activeProfile, currentWordSet, onUpdateProfile]);

  // Mark set complete if this is the last word
  const maybeMarkSetComplete = useCallback(() => {
    const totalWords = (currentWordSet?.phonicsWords.length ?? CONSTANTS.session.phonicsWordsPerSet) + CONSTANTS.session.bonusWordsPerSet;
    if (state.currentWordIndex >= totalWords - 1 && currentWordSet) {
      const profileId = activeProfile?.id ?? 'default';
      const sessionOrder = state.wordSets.map(s => s.id);
      markSetComplete(profileId, currentWordSet.id, sessionOrder);
    }
  }, [currentWordSet, state.currentWordIndex, activeProfile, state.wordSets]);

  // Handle correct word - award parts based on position
  const handleCorrect = useCallback((status: WordStatus) => {
    stop(); // Cancel any in-progress speech
    const position = getWordPosition();
    // Reaching for the unaided read pays more; nothing pays zero.
    const paths = awardParts(position, CONSTANTS.session.partsByStatus[status] ?? 1);

    // Play sound for each part dropped
    paths.forEach((_, i) => {
      setTimeout(() => {
        playObjectDrop();
      }, i * CONSTANTS.session.objectDropDelayMs);
    });

    markWord(status);
    persistAttempt(status);
    maybeMarkSetComplete();
  }, [stop, getWordPosition, awardParts, playObjectDrop, markWord, persistAttempt, maybeMarkSetComplete]);

  // Handle skip - no objects, reward as-is, but flag word as skipped
  const handleSkip = useCallback(() => {
    stop(); // Cancel any in-progress speech
    markSkipped();
    persistAttempt('skipped');
    maybeMarkSetComplete();
  }, [stop, markSkipped, persistAttempt, maybeMarkSetComplete]);

  // Handle story complete - mark set complete in part system
  const handleCompleteStory = useCallback(() => {
    stop(); // Cancel any in-progress story TTS
    onSetComplete();
    completeStory();
  }, [stop, onSetComplete, completeStory]);

  // Finish session (screenshot is handled in BuildingZone)
  const handleFinish = useCallback(() => {
    clearSnapshot();
    onFinish();
  }, [onFinish]);

  // End session early - show parent review summary instead of exiting
  const handleEndSession = useCallback(() => {
    endSession();
    setActiveTab('reading');
  }, [endSession]);

  // Pausing stops any speech mid-flow; nothing else needs to halt, because
  // reading is untimed.
  const handlePause = useCallback(() => {
    stop();
    setIsPaused(true);
  }, [stop]);

  const handleFinishFromPause = useCallback(() => {
    setIsPaused(false);
    handleEndSession();
  }, [handleEndSession]);

  /**
   * "Start again" - the one place a build is meant to be destroyed. The child
   * asked for a new character, so the saved one goes with it; leaving it on
   * disk would resurrect the old build on the next visit.
   */
  const handleResetModel = useCallback(() => {
    resetPartSystem();
    setPartTransforms({});
    if (activeProfile) clearBuild(activeProfile.id);
  }, [resetPartSystem, activeProfile]);

  const handleChangeTheme = useCallback((newTheme: Theme) => {
    setCurrentTheme(newTheme);
    clearParts(); // Clear building zone when switching themes
    setPartTransforms({}); // transforms belong to parts that are going away
    // Parts are specific to a world, so the saved build cannot come along.
    // Clearing explicitly matters: the save effect skips empty builds, so
    // without this the previous world's build would sit there and reappear.
    if (activeProfile) clearBuild(activeProfile.id);
    if (activeProfile && onUpdateTheme) {
      onUpdateTheme(activeProfile.id, newTheme);
    }
  }, [activeProfile, onUpdateTheme, clearParts]);

  const handleToggleMute = useCallback((muted: boolean) => {
    setIsSoundMuted(muted);
    setMuted(muted);
    if (muted) {
      stopDanceMusic();
    }
  }, [setMuted, stopDanceMusic]);

  // Handle reading aids update
  const handleUpdateReadingAids = useCallback(
    (aids: ReadingAids) => {
      if (activeProfile) {
        onUpdateReadingAids(activeProfile.id, aids);
      }
    },
    [activeProfile, onUpdateReadingAids]
  );

  /**
   * Reading colour changed from Bloxie's help menu.
   *
   * Saved to the profile, not to the session: the colour is a standing
   * preference for this child, so it survives finishing and is still there
   * tomorrow. Same field the pick-a-colour screen writes.
   */
  const handleChangeReadingColor = useCallback(
    (hex: string) => {
      if (activeProfile) {
        onUpdateProfile(activeProfile.id, { readingColor: hex });
      }
    },
    [activeProfile, onUpdateProfile]
  );

  // Get current reading aids from profile or use defaults
  const readingAids = activeProfile?.readingAids || getDefaultReadingAids();
  const visualPhonemeMarking = activeProfile?.visualPhonemeMarking ?? true;

  const handleTogglePhonemeMarking = useCallback(() => {
    if (activeProfile) {
      onUpdatePhonemeMarking(activeProfile.id, !visualPhonemeMarking);
    }
  }, [activeProfile, visualPhonemeMarking, onUpdatePhonemeMarking]);

  const profileName = activeProfile?.name ?? 'Learner';

  // Session summary: filter wordHistory to this session's attempts
  const sessionAttempts = useMemo(() => {
    return (activeProfile?.wordHistory ?? []).filter(a => a.timestamp >= sessionStartTime);
  }, [activeProfile?.wordHistory, sessionStartTime]);

  /** Sentences marked this session - the recap reports them separately. */
  const sessionSentences = useMemo(() => {
    return (activeProfile?.sentenceHistory ?? []).filter(a => a.timestamp >= sessionStartTime);
  }, [activeProfile?.sentenceHistory, sessionStartTime]);

  // Light gamification, derived from real attempts - never invented numbers.
  //  · Stars  = every word read this session. Nothing is ever "wrong", so every
  //             attempt earns one, including the ones still finding the way.
  //  · Streak = the current run of words read, helped or not. Only "come back
  //             to it later" pauses it. Getting help used to reset it to 0,
  //             which made having help a loss - a failure state by another
  //             name, and a reason for a grown-up to avoid offering it.
  const gameStats = useMemo(() => {
    let streak = 0;
    for (let i = sessionAttempts.length - 1; i >= 0; i--) {
      if (sessionAttempts[i].status === 'skipped') break;
      streak++;
    }
    return { stars: sessionAttempts.length, streak };
  }, [sessionAttempts]);

  /**
   * Words offered as stickers in the studio.
   *
   * Words read alone come first: a mug carrying a word your child cracked
   * without help is the one worth keeping. Deduped, because the same word
   * appearing three times in the tray is clutter, not choice.
   */
  const stickerWords = useMemo(() => {
    const independent = sessionAttempts.filter(a => a.status === 'independent').map(a => a.word);
    const rest = sessionAttempts.filter(a => a.status !== 'independent').map(a => a.word);
    return [...new Set([...independent, ...rest])];
  }, [sessionAttempts]);

  // Update a specific WordAttempt status by id (for tap-to-cycle correction)
  const handleUpdateWordStatus = useCallback((attemptId: string, newStatus: WordAttempt['status']) => {
    if (!activeProfile) return;
    const updated = (activeProfile.wordHistory ?? []).map(a =>
      a.id === attemptId ? { ...a, status: newStatus } : a
    );
    onUpdateProfile(activeProfile.id, { wordHistory: updated });
  }, [activeProfile, onUpdateProfile]);

  // Persist a practice-round attempt (from SessionSummary micro-session)
  const handlePersistPracticeAttempt = useCallback((word: string, status: WordAttempt['status'], setId: string, phase: number) => {
    if (!activeProfile) return;
    const attempt: WordAttempt = {
      id: crypto.randomUUID(),
      word,
      status,
      setId,
      phase,
      timestamp: Date.now(),
    };
    const existing = activeProfile.wordHistory ?? [];
    onUpdateProfile(activeProfile.id, { wordHistory: [...existing, attempt] });

    /**
     * The comeback bonus.
     *
     * Ahmed's point stands: if every outcome pays the same, there is no reason
     * to reach for the harder, unaided read. His proposed fix - pay less when
     * a child had help - was not built, for three reasons. The parent does the
     * marking, so tying the reward to the mark gives them a reason to report
     * "did it alone" when it wasn't, and parent reports are the only data this
     * app has. It also contradicts Harriet in the same round, where a
     * six-year-old already finds needing help embarrassing. And it argues
     * against the Zone of Proximal Development, which says the assisted read
     * is where the learning happens.
     *
     * So the extra reward goes to *growth* rather than status: a word that
     * needed help earlier and is read alone now pays a bonus. It rewards
     * exactly the behaviour Ahmed wants - pushing for the unaided read - and
     * no child is ever paid less for having been helped.
     */
    const cameBack =
      status === 'independent' &&
      existing.some(
        a =>
          a.word === word &&
          a.timestamp >= sessionStartTime &&
          (a.status === 'practice' || a.status === 'skipped'),
      );

    if (cameBack) {
      const paths = awardParts('bonus');
      paths.forEach((_, i) => {
        setTimeout(() => playObjectDrop(), i * CONSTANTS.session.objectDropDelayMs);
      });
    }
  }, [activeProfile, onUpdateProfile, sessionStartTime, awardParts, playObjectDrop]);

  return (
    // pb-24 on mobile keeps content clear of the floating pill tab bar
    <div className="h-screen flex flex-col pb-24 md:pb-0 md:flex-row md:gap-2 md:p-2">
      {/* Reading Zone */}
      <div
        className={`min-h-0 min-w-0 md:flex-[55] md:rounded-[36px] md:overflow-hidden ${activeTab === 'reading' ? 'flex-1' : 'hidden md:block'}`}
        style={{ background: bgColor }}
      >
        <ReadingZone
          currentWord={currentWord}
          currentTeachingTip={currentTeachingTip}
          currentSegments={currentSegments}
          isCurrentWordBonus={isCurrentWordBonus}
          currentPattern={currentPattern}
          currentWordSet={currentWordSet}
          currentWordIndex={state.currentWordIndex}
          totalWordsInSet={(currentWordSet?.phonicsWords.length ?? 0) + CONSTANTS.session.bonusWordsPerSet}
          visualPhonemeMarking={visualPhonemeMarking}
          isShowingStory={state.isShowingStory}
          isShowingPreBonusBreak={state.isShowingPreBonusBreak}
          isShowingBonusTransition={state.isShowingBonusTransition}
          isSessionComplete={isSessionComplete}
          readingAids={readingAids}
          onCorrect={handleCorrect}
          onSkip={handleSkip}
          onGoBack={goBack}
          onEndSession={handleEndSession}
          onCompleteStory={handleCompleteStory}
          onEndPreBonusBreak={endPreBonusBreak}
          onDismissBonusTransition={dismissBonusTransition}
          onMarkSentence={handleMarkSentence}
          onSpeak={speak}
          onSpeakStoryWithHighlight={speakStoryWithHighlight}
          onStopStory={stop}
          profileName={profileName}
          sessionAttempts={sessionAttempts}
          sessionSentences={sessionSentences}
          wordSets={state.wordSets}
          onExitSession={handleFinish}
          onUpdateWordStatus={handleUpdateWordStatus}
          onPersistPracticeAttempt={handlePersistPracticeAttempt}
          onUpdateReadingAids={handleUpdateReadingAids}
          onChangeReadingColor={handleChangeReadingColor}
          onTogglePhonemeMarking={handleTogglePhonemeMarking}
          theme={currentTheme}
          onChangeTheme={handleChangeTheme}
          onOpenSettings={onOpenSettings}
          onPause={handlePause}
          bgColor={bgColor}
        />
      </div>

      {/* Building Zone */}
      {/* 55/45 in the reading panel's favour, matching CONSTANTS.layout - the
          split was the other way round, which is why long words like "mushroom"
          ran out of room first. The build scene loses least from being narrower;
          the word can't shrink much before it stops being readable. */}
      <div className={`min-h-0 min-w-0 md:flex-[45] md:rounded-[19px] bg-[#F2F2F2] ${activeTab === 'building' ? 'flex-1' : 'hidden md:block'}`}>
        <BuildingZone
          theme={currentTheme}
          parts={awardedParts}
          onPartMove={movePart}
          onPartPlace={placePart}
          onPartUnplace={unplacePart}
          onPlayDanceMusic={playDanceMusic}
          onStopDanceMusic={stopDanceMusic}
          onResetModel={handleResetModel}
          isSoundMuted={isSoundMuted}
          onToggleMute={handleToggleMute}
          upcomingParts={getUpcomingForCurrentFamily()}
          stars={gameStats.stars}
          streak={gameStats.streak}
          initialTransforms={partTransforms}
          onTransformsChange={setPartTransforms}
          isSessionComplete={isSessionComplete}
          childName={profileName}
          profileId={profileId}
          sessionWords={stickerWords}
        />
      </div>

      {isPaused && (
        <PauseOverlay
          profileName={profileName}
          wordsRead={state.totalWordsAttempted}
          onResume={() => setIsPaused(false)}
          onFinish={handleFinishFromPause}
        />
      )}

      {showResumePrompt && snapshot && (
        <ResumePrompt
          profileName={profileName}
          wordsRead={snapshot.session.totalWordsAttempted}
          partsEarned={snapshot.parts.awardedParts.length}
          onResume={handleResumeSession}
          onStartFresh={handleStartFresh}
        />
      )}

      {/* First-run walkthrough on the real dashboard */}
      {showTour && !showResumePrompt && (
        <Walkthrough steps={tourSteps(profileName, isSmallScreen)} onDone={finishTour} />
      )}

      {/* Parent Guide Modal */}
      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] overflow-hidden shadow-2xl flex flex-col">
            <GuideContent mode="modal" onComplete={() => setShowGuideModal(false)} />
          </div>
        </div>
      )}

      {/* Floating pill tab bar - small screens only */}
      <div className="md:hidden fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,420px)]">
        <div className="relative flex bg-white rounded-full p-1.5 shadow-[0_10px_30px_rgba(0,0,0,0.18)]">
          {/* Sliding black selector. The shine sweeps across it on every tab
              change - keyed on activeTab so the animation replays each time. */}
          <span
            aria-hidden="true"
            className="absolute top-1.5 bottom-1.5 left-1.5 w-[calc(50%-0.375rem)] rounded-full bg-black border-2 border-[#F5851F] overflow-hidden transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              transform: activeTab === 'building' ? 'translateX(100%)' : 'translateX(0)',
            }}
          >
            <span key={activeTab} className="nav-shine" />
          </span>

          <button
            onClick={() => setActiveTab('reading')}
            aria-pressed={activeTab === 'reading'}
            className="relative z-10 flex-1 h-14 flex flex-col items-center justify-center gap-0.5 rounded-full"
          >
            <img
              src="/assets/icons/book.svg"
              alt=""
              className={`w-6 h-6 object-contain transition-transform duration-300 ${
                activeTab === 'reading' ? 'scale-110' : 'scale-100 opacity-80'
              }`}
            />
            <span
              className={`text-[11px] font-bold leading-none transition-colors duration-300 ${
                activeTab === 'reading' ? 'text-white' : 'text-[#8A8378]'
              }`}
            >
              Reading
            </span>
          </button>

          <button
            data-tour="tab-building"
            onClick={openBuildingTab}
            aria-pressed={activeTab === 'building'}
            className="relative z-10 flex-1 h-14 flex flex-col items-center justify-center gap-0.5 rounded-full"
          >
            <img
              src="/assets/icons/block.svg"
              alt=""
              className={`w-6 h-6 object-contain transition-transform duration-300 ${
                activeTab === 'building' ? 'scale-110' : 'scale-100 opacity-80'
              }`}
            />
            <span
              className={`text-[11px] font-bold leading-none transition-colors duration-300 ${
                activeTab === 'building' ? 'text-white' : 'text-[#8A8378]'
              }`}
            >
              Building
            </span>
            {unseenParts > 0 && (
              <span
                key={unseenParts}
                aria-label={`${unseenParts} new ${unseenParts === 1 ? 'part' : 'parts'}`}
                className="absolute top-0.5 right-[18%] min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#F5851F] text-white text-[12px] font-bold grid place-items-center border-2 border-white shadow-[0_3px_8px_rgba(245,133,31,.45)] motion-safe:animate-[badgeBounce_0.45s_ease]"
              >
                +{unseenParts}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
