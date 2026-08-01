import { useEffect } from 'react';
import { LabWordPanel } from './LabWordPanel';
import { LabBonusCard } from './LabBonusCard';
import { StoryScreen } from './StoryScreen';
import { SessionSummary } from './SessionSummary';
import type { WordSet, WordSegment, WordStatus } from '../../types';
import type { ReadingAids, SentenceAttempt, WordAttempt, Theme } from '../../types/profile';

interface ReadingZoneProps {
  currentWord: string | undefined;
  currentTeachingTip: string | undefined;
  currentSegments: WordSegment[] | undefined;
  isCurrentWordBonus: boolean;
  currentPattern: string | undefined;
  currentWordSet: WordSet | undefined;
  currentWordIndex: number;
  totalWordsInSet: number;
  visualPhonemeMarking: boolean;
  isShowingStory: boolean;
  isShowingPreBonusBreak: boolean;
  isShowingBonusTransition: boolean;
  isSessionComplete: boolean;
  readingAids: ReadingAids;
  onCorrect: (status: WordStatus) => void;
  onSkip: () => void;
  onGoBack: () => void;
  /** Finish early - hands over to the parent recap. Lives in the reading panel. */
  onEndSession: () => void;
  onCompleteStory: () => void;
  onEndPreBonusBreak: () => void;
  onDismissBonusTransition: () => void;
  /** Record how a sentence went - assessment in context, not just isolated words. */
  onMarkSentence: (sentence: string, status: WordStatus) => void;
  onSpeak: (text: string) => void;
  onSpeakStoryWithHighlight: (
    text: string,
    onWordBoundary?: (charIndex: number) => void,
    onEnd?: () => void
  ) => void;
  onStopStory: () => void;
  profileName: string;
  // Session summary props
  sessionAttempts: WordAttempt[];
  /** Sentence marks from this session - reported apart from the word counts. */
  sessionSentences: SentenceAttempt[];
  wordSets: WordSet[];
  onExitSession: () => void;
  onUpdateWordStatus: (attemptId: string, newStatus: WordAttempt['status']) => void;
  onPersistPracticeAttempt: (word: string, status: WordAttempt['status'], setId: string, phase: number) => void;
  // Mobile reading aids callbacks
  onUpdateReadingAids: (aids: ReadingAids) => void;
  onChangeReadingColor: (hex: string) => void;
  onTogglePhonemeMarking: () => void;
  theme?: Theme;
  onChangeTheme?: (theme: Theme) => void;
  onOpenSettings?: () => void;
  onPause?: () => void;
  bgColor?: string;
}

export function ReadingZone({
  currentWord,
  currentTeachingTip,
  currentSegments,
  isCurrentWordBonus,
  currentPattern,
  currentWordSet,
  currentWordIndex,
  totalWordsInSet,
  visualPhonemeMarking,
  isShowingStory,
  isShowingPreBonusBreak,
  isShowingBonusTransition,
  isSessionComplete,
  readingAids,
  onCorrect,
  onSkip,
  onGoBack,
  onEndSession,
  onCompleteStory,
  onEndPreBonusBreak,
  onDismissBonusTransition,
  onMarkSentence,
  onSpeak,
  onSpeakStoryWithHighlight,
  onStopStory,
  profileName,
  sessionAttempts,
  sessionSentences,
  wordSets,
  onExitSession,
  onUpdateWordStatus,
  onPersistPracticeAttempt,
  onUpdateReadingAids,
  onChangeReadingColor,
  onTogglePhonemeMarking,
  theme,
  onChangeTheme,
  onOpenSettings,
  onPause,
  bgColor,
}: ReadingZoneProps) {
  // Auto-advance from pre-bonus break to bonus transition after a brief pause
  useEffect(() => {
    if (isShowingPreBonusBreak) {
      const timer = setTimeout(() => {
        onEndPreBonusBreak();
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [isShowingPreBonusBreak, onEndPreBonusBreak]);

  // Pre-bonus break: brief visual before the bonus transition
  if (isShowingPreBonusBreak) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-5xl animate-bounce">⭐</div>
      </div>
    );
  }

  // Bonus intro - inline card in the reading panel (not a separate screen)
  if (isShowingBonusTransition) {
    return <LabBonusCard onComplete={onDismissBonusTransition} bgColor={bgColor} />;
  }

  // Session complete state - show summary with word-level breakdown
  if (isSessionComplete) {
    return (
      <SessionSummary
        sessionAttempts={sessionAttempts}
        sessionSentences={sessionSentences}
        profileName={profileName}
        wordSets={wordSets}
        readingAids={readingAids}
        visualPhonemeMarking={visualPhonemeMarking}
        onExitSession={onExitSession}
        onUpdateWordStatus={onUpdateWordStatus}
        onCorrect={onCorrect}
        onSkip={onSkip}
        onSpeak={onSpeak}
        onPersistPracticeAttempt={onPersistPracticeAttempt}
      />
    );
  }

  // Story mode
  if (isShowingStory && currentWordSet) {
    const wordSetWords = [
      ...currentWordSet.phonicsWords.map(pw => pw.word),
      currentWordSet.bonusWord.word,
    ];

    return (
      <div className="h-full relative">
        <StoryScreen
          story={currentWordSet.story}
          wordSetWords={wordSetWords}
          phonicsWords={currentWordSet.phonicsWords}
          onNext={onCompleteStory}
          onGoBack={onGoBack}
          onEndSession={onEndSession}
          onPlayStoryWithHighlight={onSpeakStoryWithHighlight}
          onStopStory={onStopStory}
          readingAids={readingAids}
          visualPhonemeMarking={visualPhonemeMarking}
          onMarkSentence={onMarkSentence}
          profileName={profileName}
          bgColor={bgColor}
        />
      </div>
    );
  }

  // Word mode
  if (currentWord && currentTeachingTip) {
    return (
      <div className="h-full relative">
        <LabWordPanel
          word={currentWord}
          teachingTip={currentTeachingTip}
          segments={currentSegments}
          isBonus={isCurrentWordBonus}
          pattern={currentPattern}
          wordNumber={currentWordIndex + 1}
          totalWords={totalWordsInSet}
          readingAids={readingAids}
          visualPhonemeMarking={visualPhonemeMarking}
          onCorrect={onCorrect}
          onSkip={onSkip}
          onGoBack={onGoBack}
          onEndSession={onEndSession}
          onUpdateReadingAids={onUpdateReadingAids}
          onChangeReadingColor={onChangeReadingColor}
          onTogglePhonemeMarking={onTogglePhonemeMarking}
          onSpeak={() => onSpeak(currentWord)}
          profileName={profileName}
          theme={theme}
          onChangeTheme={onChangeTheme}
          onOpenSettings={onOpenSettings}
          onPause={onPause}
          bgColor={bgColor}
        />
      </div>
    );
  }

  // Loading/empty state
  return (
    <div className="h-full flex items-center justify-center">
      <div className="text-2xl text-gray-500">Loading...</div>
    </div>
  );
}
