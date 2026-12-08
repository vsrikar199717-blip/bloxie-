import { useState, useMemo } from 'react';
import { StoryDisplayLightbox } from './StoryDisplayLightbox';
import { StoryWithRuler } from './StoryWithRuler';
import { MARK_ORDER, STATUS_LABELS, markLabel } from '../../utils/wordStatusLabels';
import { splitSentences } from '../../utils/sentences';
import type { PhonicsWord, WordSegment, WordStatus } from '../../types';
import type { ReadingAids } from '../../types/profile';
import './storyScreen.css';

interface StoryScreenProps {
  story: string;
  wordSetWords: string[];
  phonicsWords: PhonicsWord[];
  onNext: () => void;
  /** Step back to the last word of this set. */
  onGoBack: () => void;
  /** Finish the session early and go to the parent recap. */
  onEndSession: () => void;
  onPlayStoryWithHighlight: (
    text: string,
    onWordBoundary?: (charIndex: number) => void,
    onEnd?: () => void
  ) => void;
  onStopStory: () => void;
  readingAids: ReadingAids;
  visualPhonemeMarking: boolean;
  /** Record how a sentence went. Amy's ask: assess the words in context. */
  onMarkSentence: (sentence: string, status: WordStatus) => void;
  profileName: string;
  /** The child's chosen reading colour, same as every other reading panel. */
  bgColor?: string;
}

/**
 * One-word versions of the marks, for the sentence rows. Same ladder and
 * same icons as the word pills and the recap - just short enough that three
 * fit beside a sentence.
 */
const SENTENCE_MARK_SHORT: Record<(typeof MARK_ORDER)[number], string> = {
  independent: 'Alone',
  practice: 'A little help',
  support: 'Together',
};

/** Black circular control, sized to stay a comfortable touch target. */
function IconButton({
  onClick,
  label,
  children,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="w-10 h-10 md:w-11 md:h-11 rounded-full bg-white text-[#8A8378] border border-[#EFE6D8] grid place-items-center shadow-[0_2px_8px_rgba(60,50,20,.08)] transition hover:text-[#2B2A32] active:scale-95"
    >
      {children}
    </button>
  );
}

const iconProps = {
  className: 'w-5 h-5 md:w-6 md:h-6',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  viewBox: '0 0 24 24',
};

export function StoryScreen({
  story,
  wordSetWords,
  phonicsWords,
  onNext,
  onGoBack,
  onEndSession,
  onPlayStoryWithHighlight,
  onStopStory,
  readingAids,
  visualPhonemeMarking,
  onMarkSentence,
  profileName,
  bgColor,
}: StoryScreenProps) {
  const [hasPlayed, setHasPlayed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  /**
   * Sentence marking - Amy's request, and the gap it fills.
   *
   * The app assessed isolated words and then simply showed the story, so it
   * was collecting data on the skill Jake already had and none on the one he
   * was struggling with. Reading in context is where his difficulty lives.
   *
   * Kept to a strip under the story rather than a screen of its own: stories
   * here run one to four sentences, and the grown-up is already sitting with
   * the child. Marks live locally because a set's story is read once - moving
   * on unmounts this, and the marks are already persisted upward by then.
   */
  const sentences = useMemo(() => splitSentences(story), [story]);
  const [sentenceMarks, setSentenceMarks] = useState<Record<number, WordStatus>>({});

  const markSentence = (index: number, status: WordStatus) => {
    setSentenceMarks((prev) => ({ ...prev, [index]: status }));
    onMarkSentence(sentences[index], status);
  };

  // Build segment lookup map from phonics words only (not bonus/tricky)
  const segmentLookup = useMemo((): Map<string, WordSegment[]> => {
    const map = new Map<string, WordSegment[]>();
    for (const pw of phonicsWords) {
      if (pw.segments) {
        map.set(pw.word.toLowerCase(), pw.segments);
      }
    }
    return map;
  }, [phonicsWords]);

  const handlePlay = () => {
    setHasPlayed(true);
    setIsPlaying(true);
    onPlayStoryWithHighlight(story, undefined, () => setIsPlaying(false));
  };

  const handleStop = () => {
    onStopStory();
    setIsPlaying(false);
  };

  // Render the appropriate story display based on reading aids state
  const renderStoryDisplay = () => {
    if (readingAids.ruler) {
      return (
        <StoryWithRuler
          story={story}
          wordSetWords={wordSetWords}
          segmentLookup={segmentLookup}
          visualPhonemeMarking={visualPhonemeMarking}
        />
      );
    }

    return (
      <StoryDisplayLightbox
        story={story}
        wordSetWords={wordSetWords}
        lightboxOn={readingAids.lightbox}
        segmentLookup={segmentLookup}
        visualPhonemeMarking={visualPhonemeMarking}
      />
    );
  };

  return (
    <div
      className="h-full flex flex-col p-4 md:p-8"
      style={{ backgroundColor: bgColor }}
    >
      {/* Header */}
      <div className="story-header">
        <h2 className="font-display">Story time</h2>
        <p className="subtext">Read it together, then listen back.</p>
      </div>

      {/* Outer: scroll container - min-h-0 lets flex-1 shrink, overflow-y-auto enables scrolling */}
      {/* Inner: left-aligned wrapper - min-h-full so short stories stay vertically centred */}
      <div className="story-scroll flex-1 min-h-0 overflow-y-auto">
        <div className="flex items-center justify-start min-h-full py-2">
          {renderStoryDisplay()}
        </div>
      </div>

      {/* ---- How did the sentences go? ----
           Sits under the story, where the grown-up already is. One row per
           sentence, and stories here run one to four - so this stays a strip
           rather than becoming a screen. Each mark carries a one-word label:
           icons alone meant nothing until you hovered, and nobody hovers on a
           tablet. */}
      {/* A container, so rows lay out by the panel's width, not the
          screen's: on a tablet the reading panel is only half the screen. */}
      <div className="@container flex-shrink-0 pt-2">
        <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#8A6A4A] mb-1.5">
          Grown-up: how did {profileName} get on with each sentence?
        </p>
        {/* Frosted, not white. Flat white panels sat on the warm background as
            hard rectangles competing with the story above them - the kind of
            density that lost an ADHD reader in testing. A translucent blur lets
            the reading colour through, so the strip reads as part of the same
            screen rather than pasted onto it. */}
        <div className="flex flex-col gap-1.5">
          {sentences.map((sentence, i) => {
            const mark = sentenceMarks[i];
            return (
              <div
                key={i}
                className="flex flex-col @xl:flex-row @xl:items-center gap-1.5 @xl:gap-2 rounded-2xl bg-white/40 backdrop-blur-md border border-white/50 shadow-[0_1px_3px_rgba(90,70,40,.06)] px-3 py-2 transition-colors duration-300"
                // Once marked, the row takes on the mark's colour along its
                // edge, so a glance down the list shows what's done.
                style={mark ? { boxShadow: `inset 4px 0 0 ${STATUS_LABELS[mark].color}` } : undefined}
              >
                <span className="flex-1 min-w-0 text-sm text-[#2B2A32] @xl:truncate">{sentence}</span>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {MARK_ORDER.map((status) => {
                    const chosen = mark === status;
                    const { icon, color } = STATUS_LABELS[status];
                    return (
                      <button
                        key={status}
                        onClick={() => markSentence(i, status)}
                        aria-pressed={chosen}
                        title={markLabel(status, profileName)}
                        aria-label={`${sentence} – ${markLabel(status, profileName)}`}
                        className={`flex items-center gap-1.5 h-9 pl-2 pr-3 rounded-full text-[13px] font-bold border-2 transition-all duration-200 active:scale-95 ${
                          chosen
                            ? 'text-[#2B2A32] shadow-[0_4px_10px_-4px_rgba(0,0,0,0.25)]'
                            : mark
                              ? 'bg-white/40 border-transparent text-[#8A8378] opacity-70 hover:opacity-100'
                              : 'bg-white/70 border-white/80 text-[#5A5560] hover:border-[#F5851F]/40'
                        }`}
                        style={chosen ? { background: `${color}26`, borderColor: color } : undefined}
                      >
                        <span
                          // Re-mounts on choosing, so the icon pops once.
                          key={chosen ? 'on' : 'off'}
                          aria-hidden="true"
                          className={`text-base leading-none ${chosen ? 'motion-safe:animate-[partPop_0.45s_cubic-bezier(0.34,1.56,0.64,1)]' : ''}`}
                        >
                          {icon}
                        </span>
                        {SENTENCE_MARK_SHORT[status]}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Control bar - icon controls left, end session right. flex-shrink-0 keeps it always visible. */}
      <div className="flex items-center justify-between gap-3 flex-shrink-0 pt-2">
        {/* The play control carries a label - three identical unlabelled circles
            gave no clue which was which. The arrows stay small and quiet so the
            listen action is clearly the main one, same shape as the word
            panel's "Sound it out". */}
        <div className="flex items-center gap-3">
          <IconButton onClick={() => { onStopStory(); onGoBack(); }} label="Back to the last word">
            <svg {...iconProps}>
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </IconButton>

          <button
            onClick={isPlaying ? handleStop : handlePlay}
            className="flex items-center gap-2 rounded-full bg-[#F5851F] text-white px-5 py-2.5 text-sm md:text-base font-semibold shadow-[0_8px_20px_rgba(245,133,31,.30)] transition hover:bg-[#e0761a] active:scale-95"
          >
            {isPlaying ? (
              <>
                <svg {...iconProps} className="w-4 h-4">
                  <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none" />
                </svg>
                Stop
              </>
            ) : (
              <>
                <svg {...iconProps} className="w-4 h-4">
                  <path d="M20 11a8 8 0 10-2.3 6.3" />
                  <path d="M20 5v6h-6" />
                </svg>
                {hasPlayed ? 'Play it again' : 'Listen to the story'}
              </>
            )}
          </button>

          <IconButton onClick={() => { onStopStory(); onNext(); }} label="Next set">
            <svg {...iconProps}>
              <path d="M9 6l6 6-6 6" />
            </svg>
          </IconButton>
        </div>

        {/* Quieter than "Listen to the story" now that both are warm.
            Listening is the action this screen exists for; ending the session is
            the way out, and two equally loud orange pills made them compete -
            with the destructive-ish one shouting hardest. Frosted to match the
            sentence strip. */}
        <button
          onClick={() => { onStopStory(); onEndSession(); }}
          className="flex items-center gap-1.5 pl-5 pr-4 py-2.5 rounded-full bg-white/55 backdrop-blur-md border-2 border-[#F5851F]/35 text-[#B4651A] font-bold text-sm transition hover:bg-white/75 hover:border-[#F5851F]/60 active:scale-95"
        >
          End session
          <svg {...iconProps} className="w-4 h-4">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </div>
    </div>
  );
}
