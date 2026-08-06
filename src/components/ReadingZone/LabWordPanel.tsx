import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ReadingGuide } from '../ui/ReadingGuide';
import { BloxieCharacter } from '../ui/BloxieCharacter';
import { STATUS_LABELS, markLabel } from '../../utils/wordStatusLabels';
import { READING_COLORS } from '../../utils/readingColors';
import { getBritishVoice } from '../../utils/phonemeSpeech';
import type { WordSegment, WordStatus } from '../../types';
import type { ReadingAids, Theme } from '../../types/profile';

/**
 * LabWordPanel - reading panel, redesigned for more reading space.
 *
 * Layout: theme avatar + game progress path on top · big word centre with
 * ‹ › word nav · black "how it went" pills bottom-left · Bloxie encouragement
 * mascot bottom-right. Wired to the real session data, so story/bonus/summary/
 * aids still route through ReadingZone. Lightbox removed (kept ruler + tip).
 */

interface LabWordPanelProps {
  word: string;
  teachingTip: string;
  segments?: WordSegment[];
  isBonus: boolean;
  pattern?: string;
  wordNumber: number;
  totalWords: number;
  readingAids: ReadingAids;
  visualPhonemeMarking: boolean;
  onCorrect: (status: WordStatus) => void;
  onSkip: () => void;
  onGoBack: () => void;
  onEndSession: () => void;
  onUpdateReadingAids: (aids: ReadingAids) => void;
  onTogglePhonemeMarking: () => void;
  /** Change the reading background mid-session, from Bloxie's help menu. */
  onChangeReadingColor: (hex: string) => void;
  onSpeak: () => void;
  profileName: string;
  theme?: Theme;
  onChangeTheme?: (theme: Theme) => void;
  onOpenSettings?: () => void;
  onPause?: () => void;
  bgColor?: string;
}

const THEMES: Theme[] = ['robot', 'mystical', 'monster'];

/**
 * Whether this device has ever marked a word, which is how we know to stop
 * demonstrating the marking pills.
 *
 * Deliberately per-device rather than per-profile: it is the GROWN-UP who needs
 * teaching here, and the same grown-up marks for every child in the house. A
 * parent who has learnt the interface with one child should not be shown the
 * cue again when a sibling starts.
 *
 * Wrapped in try/catch because localStorage throws outright in Safari private
 * browsing, and a first-run hint is never worth taking the reading session down
 * with it. Failing to read is treated as "never marked": showing the cue twice
 * is harmless, hiding it from someone who needs it is not.
 */
const MARK_CUE_KEY = 'robotreading.hasMarkedAWord';

function hasMarkedBefore(): boolean {
  try {
    return window.localStorage.getItem(MARK_CUE_KEY) === 'true';
  } catch {
    return false;
  }
}

function rememberMarked(): void {
  try {
    window.localStorage.setItem(MARK_CUE_KEY, 'true');
  } catch {
    /* Cue shows again next time; the session carries on regardless. */
  }
}

export function LabWordPanel({
  word,
  teachingTip,
  segments,
  isBonus,
  wordNumber,
  totalWords,
  readingAids,
  visualPhonemeMarking,
  onCorrect,
  onSkip,
  onEndSession,
  onUpdateReadingAids,
  onTogglePhonemeMarking,
  onChangeReadingColor,
  onSpeak,
  profileName,
  theme = 'robot',
  onChangeTheme,
  onOpenSettings,
  onPause,
  bgColor = '#FBF1BE',
}: LabWordPanelProps) {
  const [bubble, setBubble] = useState(`Hey ${profileName}!`);

  /** Demonstrate the marking pills until the grown-up taps one - then stop. */
  const [showMarkCue, setShowMarkCue] = useState(() => !hasMarkedBefore());

  const dismissMarkCue = useCallback(() => {
    setShowMarkCue((wasShowing) => {
      if (wasShowing) rememberMarked();
      return false;
    });
  }, []);

  /**
   * Help mode.
   *
   * The three marking pills used to sit there permanently, and the grown-up
   * chose one whenever they liked. That made the mark a free judgement - which
   * is why tiering the reward on it was unsafe, and why "did it together" was
   * as easy to tap as "did it alone" no matter what happened.
   *
   * Now the word is asked first and marked second: read it, or ask for a hand.
   * Taking the hand is what unlocks the two helped outcomes, so the mark
   * follows the path actually taken rather than being picked from a menu.
   * Nothing here is a failure state - every route still earns parts.
   *
   * Stored as *which word* we're helping with, not a bare boolean, so a new
   * word resets it for free - no effect, no chance of help mode leaking across
   * words if a reset is ever missed.
   */
  const [helpingWord, setHelpingWord] = useState<string | null>(null);
  const helping = helpingWord === word;

  // Bloxie's helper menu: 'menu' is the list, the others are its sub-views.
  const [helpOpen, setHelpOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [helpView, setHelpView] = useState<'menu' | 'tip'>('menu');

  const closeHelp = useCallback(() => {
    setHelpOpen(false);
    setHelpView('menu');
  }, []);

  const pickTheme = (t: Theme) => {
    if (t !== theme) onChangeTheme?.(t);
    closeHelp();
  };

  const graphemes: string[] =
    segments && segments.length > 0 ? segments.map((s) => s.chars) : word.split('');

  /**
   * Measure the word as it actually renders, so the sound marks and the ruler
   * cover the WHOLE word.
   *
   * They used to guess from the character count (26px per grapheme, 46px per
   * letter for the ruler), but the word is set in OpenDyslexic at a fluid
   * clamp(48px,18cqw,120px) with letter-spacing - so the guess only ever
   * matched at one panel width and fell short of the word everywhere else.
   * Measuring the real grapheme boxes keeps them aligned at every size.
   *
   * Re-measures on resize (ResizeObserver, since the size is container-driven)
   * and once the webfont lands - the first paint is in the fallback font, which
   * is a different width.
   */
  const wordRef = useRef<HTMLDivElement>(null);
  const wordStageRef = useRef<HTMLDivElement>(null);
  const [wordFontSize, setWordFontSize] = useState(48);
  const [wordBox, setWordBox] = useState<{ width: number; marks: { left: number; width: number }[] }>({
    width: 0,
    marks: [],
  });

  const graphemeKey = graphemes.join('\u0000');

  // Start at the normal fluid size, then shrink only when the rendered word
  // is wider than the reading stage. Measuring the actual OpenDyslexic glyphs
  // is more reliable than guessing from character count (wide letters and
  // letter-spacing make similarly sized words very different widths).
  useLayoutEffect(() => {
    const stage = wordStageRef.current;
    const el = wordRef.current;
    if (!stage || !el) return;

    /**
     * Measure the word's true width, not its scrollWidth.
     *
     * This is what let long words ("mushroom", "cartoon") spill out of both
     * sides of the panel. The row is `justify-center`, so when it overflows it
     * does so *symmetrically* - and `scrollWidth` only counts overflow on the
     * end side, because start-side overflow isn't scrollable. It therefore
     * under-reported the real width by about half the overflow, the shrink
     * factor came out far too weak, and the word stayed too big.
     *
     * Laying it out unconstrained (`max-content`, left-aligned, no max-width)
     * for the duration of the measurement gives the honest number. The styles
     * are inline overrides and are cleared immediately, so the classes take
     * back over and nothing paints in this state.
     */
    const naturalWidthAt = (size: number) => {
      el.style.fontSize = `${size}px`;
      el.style.justifyContent = 'flex-start';
      el.style.maxWidth = 'none';
      el.style.width = 'max-content';
      const w = el.getBoundingClientRect().width;
      el.style.width = '';
      el.style.maxWidth = '';
      el.style.justifyContent = '';
      return w;
    };

    const fitWord = () => {
      // A little more breathing room than the old 16px: at these sizes a glyph
      // touching the panel edge reads as clipped even when it isn't.
      const available = Math.max(stage.clientWidth - 32, 1);
      const baseSize = Math.min(120, Math.max(48, stage.clientWidth * 0.18));

      let size = baseSize;
      let natural = naturalWidthAt(size);

      // Scale down, then verify. One pass is arithmetic on a proportional
      // assumption; letter-spacing and per-grapheme padding don't scale
      // perfectly linearly, so a couple of correction passes actually land it.
      for (let i = 0; i < 4 && natural > available; i++) {
        size = Math.max(24, Math.floor(size * (available / natural) * 0.98));
        natural = naturalWidthAt(size);
      }

      el.style.fontSize = `${size}px`;
      setWordFontSize(size);
    };

    fitWord();
    const ro = new ResizeObserver(fitWord);
    ro.observe(stage);
    document.fonts?.ready.then(fitWord).catch(() => {});

    return () => ro.disconnect();
  }, [graphemeKey]);

  useLayoutEffect(() => {
    const el = wordRef.current;
    if (!el) return;

    const measure = () => {
      const box = el.getBoundingClientRect();
      const marks = Array.from(el.children).map((child) => {
        const r = child.getBoundingClientRect();
        return { left: r.left - box.left, width: r.width };
      });
      setWordBox({ width: box.width, marks });
    };

    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(el);
    document.fonts?.ready.then(measure).catch(() => {});

    return () => ro.disconnect();
  }, [graphemeKey]);

  /**
   * Say the whole word, slowly.
   *
   * This used to walk the word sound by sound before saying it whole. That is
   * dropped: the speech engine cannot be trusted to say a single grapheme as a
   * SOUND rather than a letter name, and the respellings needed to force it
   * ("sss" for s) only work per-voice and per-device. Worse, the sounds it
   * produced came from the word data, which is wrong often enough to matter -
   * "undo" is segmented u/n/d/o, so it sounded out as "uh-nnn-duh-oh", which
   * does not blend into the word the child is looking at.
   *
   * A wrong sound taught confidently is worse than no sound at all. Hearing the
   * whole word is something the engine does reliably, so that is what this does
   * until the sounds can come from recordings rather than a synthesiser.
   */
  const sayWord = useCallback(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;

    synth.cancel();

    const voice = getBritishVoice();

    // Chrome drops an utterance queued in the same tick as cancel()
    window.setTimeout(() => {
      const whole = new SpeechSynthesisUtterance(word);
      whole.lang = 'en-GB';
      if (voice) whole.voice = voice;
      // Slower than conversation, so a child can hear the word's shape and
      // copy it, but not so slow that it distorts into something else.
      whole.rate = 0.7;
      synth.speak(whole);
    }, 60);
  }, [word]);

  const mark = (status: WordStatus) => {
    setBubble(
      status === 'independent'
        ? 'Blast off! 🚀'
        : status === 'support'
          ? 'Brilliant teamwork! 🙌'
          : 'You got there! ⭐'
    );
    setHelpingWord(null);
    dismissMarkCue();
    onCorrect(status);
  };

  const nodes = Math.max(totalWords, 1);

  return (
    <div
      className="h-full relative flex flex-col p-5 md:p-6 text-[#2B2A32] overflow-hidden"
      style={{ background: bgColor }}
    >
      {/* Help mode has to be *visible*, or the two new buttons look like they
          changed for no reason. A warm wash over the whole panel says "we're
          doing this together now" without stopping anything - no modal, no
          overlay to dismiss, the word never moves. Amber rather than a cool
          tint or a grey scrim: this is company, not an error state. */}
      {helping && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 animate-[fadeIn_0.35s_ease] bg-[radial-gradient(110%_85%_at_50%_45%,rgba(245,133,31,.30),rgba(245,133,31,.12)_58%,rgba(245,133,31,.05)_85%)]"
          />
          {/* A drawn edge around the panel, not just a tint.
              The wash alone was too easy to miss - a grown-up glancing down
              could not tell the mode had changed, which is the whole job. The
              border states it outright while staying warm and rounded rather
              than reading as an error box. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-1.5 md:inset-2 z-30 rounded-[26px] border-[3px] border-[#F5851F]/55 shadow-[inset_0_0_28px_rgba(245,133,31,.16)] animate-[fadeIn_0.35s_ease]"
          />
        </>
      )}
      {/* ---- Top: worlds · pause · settings · progress path · end session ----
           These grown-up controls sit out here rather than inside Bloxie's
           menu: burying them left the menu crowded, and Bloxie's job is help
           with the reading - the aids - not app settings. */}
      <div className="flex items-start gap-3">
        {/* Worlds and settings: two separate buttons, stacked vertically, both
            always visible. Settings used to hide inside the worlds popover,
            which meant a grown-up had to open the child's world picker to reach
            it. Its own icon, directly under the world, keeps them apart. */}
        <div className="flex-shrink-0 flex flex-col gap-2">
          {/* Change your world */}
          {onChangeTheme && (
            <div className="relative">
              {themeOpen && <div className="fixed inset-0 z-30" onClick={() => setThemeOpen(false)} />}
              <button
                onClick={() => setThemeOpen((o) => !o)}
                data-tour="theme"
                aria-label="Change your world"
                aria-expanded={themeOpen}
                className="relative z-40 w-10 h-10 rounded-full bg-white shadow-[0_4px_12px_rgba(60,50,20,.14)] grid place-items-center overflow-hidden border-2 border-black/5 hover:border-[#F5851F]/40 transition active:scale-95"
              >
                <img src={`/assets/themes/${theme}.gif`} alt="" className="w-8 h-8 object-contain" />
              </button>
              {themeOpen && (
                <div className="font-display absolute z-40 top-full left-0 mt-2 p-2 bg-white rounded-2xl shadow-[0_14px_36px_rgba(43,42,50,.24)] border border-black/5">
                  <div className="flex gap-2">
                    {THEMES.map((t) => (
                      <button
                        key={t}
                        onClick={() => { pickTheme(t); setThemeOpen(false); }}
                        aria-label={`Choose ${t}`}
                        className="w-11 h-11 rounded-xl grid place-items-center overflow-hidden border-2 transition active:scale-95"
                        style={
                          t === theme
                            ? { background: '#1c1c1c', borderColor: '#1c1c1c' }
                            : { background: '#fff', borderColor: '#ececec' }
                        }
                      >
                        <img src={`/assets/themes/${t}.gif`} alt="" className="w-9 h-9 object-contain" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Settings - its own control, under the world */}
          {onOpenSettings && (
            <button
              onClick={onOpenSettings}
              aria-label="Settings"
              title="Settings"
              className="w-10 h-10 rounded-full bg-white shadow-[0_4px_12px_rgba(60,50,20,.14)] grid place-items-center text-base border-2 border-black/5 hover:border-[#F5851F]/40 transition active:scale-95"
            >
              ⚙️
            </button>
          )}
        </div>

        {/* Progress path - numbered steps, so a child can see how far along the
            set they are rather than just how many dots are left. */}
        <div className="flex-1 flex justify-start items-center h-10">
          <div className="relative flex items-center justify-between w-full max-w-[320px]">
            <div
              className="absolute left-3 right-3 h-[2px] bg-[#F0C98B] rounded"
              style={{ top: '50%', transform: 'translateY(-50%)' }}
            />
            {Array.from({ length: nodes }).map((_, i) => {
              const done = i < wordNumber - 1;
              const current = i === wordNumber - 1;
              return (
                <div
                  key={i}
                  className="relative z-10 w-7 h-7 rounded-full grid place-items-center text-xs font-bold transition-all"
                  style={{
                    background: current ? '#F5851F' : '#fff',
                    color: current ? '#fff' : done ? '#F5851F' : '#C9BCA8',
                    border: current ? 'none' : `2px solid ${done ? '#F5851F' : '#EFE3D0'}`,
                    boxShadow: current ? '0 0 0 4px rgba(245,133,31,.20)' : 'none',
                  }}
                >
                  {i + 1}
                </div>
              );
            })}
          </div>
        </div>

        {/* End session - lives in the reading panel, matching the story screen */}
        <button
          onClick={onEndSession}
          className="flex-shrink-0 flex items-center gap-1.5 pl-5 pr-4 py-2.5 rounded-full bg-[#F5851F] text-white font-bold text-sm shadow-[0_6px_16px_rgba(245,133,31,0.32)] transition hover:bg-[#e0761a] active:scale-95"
        >
          End session
          <Chevron className="w-4 h-4" />
        </button>
      </div>

      {/* Lightbox: darken everything so the only thing a child can see is the
          word. The overlay sits above the panel's chrome but below the word
          stage, which is lifted to z-20 and glows. */}
      {readingAids.lightbox && (
        <div
          className="absolute inset-0 z-10 bg-[#0B0A14]/80 pointer-events-none animate-[fadeIn_0.25s_ease]"
          aria-hidden="true"
        />
      )}

      {/* ---- Middle: word stage ----
           containerType makes cqw below resolve against THIS panel, not the
           viewport. The panel is only ~45% of an iPad's width, so a vw-based
           word size overflowed it. */}
      <div
        ref={wordStageRef}
        className={`flex-1 flex flex-col items-center justify-center relative min-h-0 ${
          readingAids.lightbox ? 'z-20' : ''
        }`}
        style={{ containerType: 'inline-size' }}
      >
        {isBonus && (
          <span className="mb-3 bg-[#FFE9A8] text-[#8a6100] rounded-full px-3.5 py-1.5 text-xs font-bold">
            ⭐ Bonus word!
          </span>
        )}

        {/* Bloxie leaves his corner and comes to stand by the word.
            He *is* the mode indicator - a character arriving says "we're doing
            this together" better than a banner, and he's the one element here
            aimed at the child rather than the grown-up, which is why he can sit
            near the word when parent-facing text can't.

            Absolutely positioned so the word never moves (its size is measured
            from the DOM, and reflowing it would shift the sound marks), and
            pointer-events-none so he can never swallow a tap meant for a
            grapheme. He arrives once and then stays still - no looping idle
            animation beside a word a child is trying to decode - and the
            travel is skipped entirely under prefers-reduced-motion. */}
        {helping && (
          <div className="pointer-events-none absolute left-0 bottom-0 z-10 flex items-end gap-1.5 animate-[bloxie-arrive_0.45s_cubic-bezier(.22,1,.36,1)] motion-reduce:animate-[fadeIn_0.2s_ease]">
            <BloxieCharacter className="w-14 h-14 md:w-16 md:h-16 drop-shadow-[0_6px_14px_rgba(60,50,20,.18)]" />
            <div className="mb-3 bg-white rounded-2xl px-3 py-1.5 text-xs md:text-sm font-semibold shadow-[0_6px_16px_rgba(60,50,20,.16)] whitespace-nowrap">
              We've got this! 💪
            </div>
          </div>
        )}

        <button
          onClick={onSpeak}
          aria-label="Hear the word"
          data-tour="hear"
          className="w-12 h-12 md:w-14 md:h-14 rounded-full bg-white text-[#F5851F] shadow-[0_6px_18px_rgba(60,50,20,.12)] grid place-items-center active:scale-90 transition mb-4"
        >
          <SpeakerIcon className="w-5 h-5 md:w-6 md:h-6" />
        </button>

        <div
          ref={wordRef}
          data-tour="word"
          className="font-display flex max-w-full justify-center transition-colors duration-300"
          style={{
            fontSize: wordFontSize,
            letterSpacing: '0.05em',
            lineHeight: 1,
            gap: '0.06em',
            // Lightbox: the word turns bright and glows against the dimmed panel
            color: readingAids.lightbox ? '#FFFDF3' : undefined,
            textShadow: readingAids.lightbox
              ? '0 0 18px rgba(255,247,214,0.85), 0 0 46px rgba(255,214,120,0.55)'
              : undefined,
          }}
        >
          {/* Still split per grapheme rather than rendered as one string: the
              sound marks underneath measure these boxes to line themselves up.
              The lit-letter highlight that used to ride the per-sound audio is
              gone with it - nothing lights up when the whole word is spoken. */}
          {graphemes.map((g, i) => (
            <span key={i} className="shrink-0" style={{ padding: '0 0.04em' }}>
              {g}
            </span>
          ))}
        </div>

        {/* One bar per grapheme, sitting under the grapheme it belongs to and
            exactly as wide - so the marks span the whole word. */}
        {visualPhonemeMarking && (
          <div className="relative mt-3 h-2" style={{ width: wordBox.width }}>
            {wordBox.marks.map((m, i) => (
              <span
                key={i}
                className="absolute top-0 h-2 rounded-md"
                style={{
                  left: m.left,
                  width: m.width,
                  // Warm tones only: blue/teal raise visual stress for dyslexic
                  // readers, so the sound marks use the panel's orange.
                  // No lit state any more - the marks show how the word splits,
                  // they no longer track audio that plays sound by sound.
                  background: '#F0B37E',
                }}
              />
            ))}
          </div>
        )}

        {readingAids.ruler && (
          <div className="mt-3">
            <ReadingGuide width={`${wordBox.width}px`} />
          </div>
        )}

        {/* The two things to reach for when the reading stalls, side by side.
            The ‹ › word-nav circles that used to flank "Say the word" are gone -
            the "how did it go" pills are what move the session along.

            One row rather than a stack: stacking them left a band of dead space
            either side of the button and pushed the grown-up's guidance further
            down the panel. Hierarchy is carried by weight and colour, not by
            vertical order, so nothing is lost by sitting them together. */}
        <div className="mt-7 md:mt-9 flex flex-row flex-wrap items-center justify-center gap-3 md:gap-4">
          <button
            onClick={sayWord}
            data-tour="soundout"
            className={`flex items-center gap-2 rounded-full bg-[#F5851F] text-white px-6 py-3 text-sm md:text-base font-semibold shadow-[0_8px_20px_rgba(245,133,31,.32)] transition hover:bg-[#e0761a] active:scale-95 ${
              // In help mode this is the thing to reach for, so it grows a ring
              // rather than starting to move. A pulsing button beside a word a
              // child is decoding is exactly the wrong place for motion.
              helping ? 'ring-[3px] ring-[#F5851F]/35 ring-offset-2 ring-offset-transparent scale-[1.04]' : ''
            }`}
          >
            <SpeakerIcon className="w-4 h-4" />
            Say the word
          </button>

          {/* Move on without this word.
              This control existed only in a component nothing imported, so in
              the evaluated build there was no way to pass on a word at all -
              the feedback that it "wasn't very obvious" was generous.

              Sits to the right of "Say the word" and stays deliberately quieter
              than it: passing is the second thing to reach for, after hearing
              the word. The wording is the shared one, so a word skipped here
              appears in the recap under exactly the same heading. */}
          <button
            onClick={onSkip}
            data-tour="skip"
            className="flex items-center gap-1.5 rounded-full border-2 border-[#2B2A32]/15 bg-white/70 text-[#6B6675] px-4 py-2 text-sm font-semibold transition hover:border-[#2B2A32]/30 hover:text-[#2B2A32] active:scale-95"
          >
            <span aria-hidden="true">{STATUS_LABELS.skipped.icon}</span>
            {STATUS_LABELS.skipped.label}
          </button>
        </div>
      </div>

      {/* ---- Bottom: grown-up marking pills (left) + Bloxie helper (right) ----
           Kept above the lightbox overlay: the grown-up still has to mark the
           word and reach Bloxie's menu (to turn the lightbox back off). */}
      <div className={`flex items-end justify-between gap-4 ${readingAids.lightbox ? 'relative z-20' : ''}`}>
        {/* "How did it go?" - adventure framing, best outcome first. Nothing here
            is a failure: the compass is a journey still in progress. */}
        {/* Cream fill + hard black border, as before - the flat white pills read
            as disabled against the warm panel. Wording and order stay as the
            help ladder: on my own · a clue · together. */}
        <div data-tour="marks" className="flex flex-col items-start gap-2">
          {/* In-context guidance for the grown-up.
              Ahmed's point: the parent's only job was to judge at the end. The
              advice for helping with this exact word already existed - it was
              just buried two taps inside Bloxie's menu, where nobody looks
              mid-read. Surfaced here, next to the pills, because that is the
              grown-up's corner of the screen; putting it near the word would
              add exactly the clutter that lost a reader in testing. */}
          {/* Quiet by default, and the full tip in help mode - this is the
              moment the grown-up actually needs it, and Ahmed's point was that
              it was buried where nobody looks mid-read. */}
          {teachingTip && (
            <p
              className={`max-w-[300px] leading-snug transition-all duration-300 ${
                helping
                  ? 'text-[13px] text-[#6B6675] bg-white/60 backdrop-blur-sm rounded-xl px-3 py-2'
                  : 'text-[12px] text-[#8A8378]'
              }`}
            >
              <span className="font-bold text-[#6B6675]">Try this: </span>
              {teachingTip}
            </p>
          )}

          {/* Two buttons, never three.
              Before help: did they read it, or do they want a hand? After help:
              did they get it that time, or did you read it together? The third
              outcome is never a choice, because it isn't one - it's whichever
              road you took. Two at a time is also two fewer things on screen
              than the old permanent row of pills. */}
          {/* Names what the pills are for.
              The animation shows they can be tapped; this says who taps them
              and why, which the movement alone cannot. Goes when the cue goes.

              "How did they do?" rather than naming the reader. Any label -
              "parent", "grown-up" - either excludes someone (the first person
              to test this was the child's grandmother) or reads as jargon. The
              "they" does the work instead: it can only mean the child, so the
              question can only be addressed to whoever is sitting with them,
              whoever that is. */}
          {showMarkCue && !helping && (
            <p className="mark-hint text-[12px] font-bold text-[#6B6675] flex items-center gap-1.5">
              <span aria-hidden="true">👇</span>
              How did they do?
            </p>
          )}

          {!helping ? (
            <>
              <MarkButton
                icon={STATUS_LABELS.independent.icon}
                label="Nailed it!"
                cue={showMarkCue}
                onClick={() => mark('independent')}
              />
              {/* Never "needs help". The wording never says anything is lacking
                  in the child - Henry (6) already finds needing help
                  embarrassing. "Team up" is an invitation, and it's the only
                  one of these that describes what the grown-up is about to do
                  rather than how the child just did. */}
              <MarkButton
                icon="🤝"
                label="Let's team up!"
                quiet
                cue={showMarkCue}
                cueLate
                onClick={() => {
                  dismissMarkCue();
                  setHelpingWord(word);
                }}
              />
            </>
          ) : (
            <>
              <MarkButton
                icon={STATUS_LABELS.practice.icon}
                label="You got it!"
                onClick={() => mark('practice')}
              />
              <MarkButton
                icon={STATUS_LABELS.support.icon}
                label={markLabel('support', profileName)}
                quiet
                onClick={() => mark('support')}
              />
            </>
          )}
        </div>

        {/* Bloxie - ask him for help with the reading: the tip and the aids.
            Pause sits beside him, since taking a break is the other thing a
            child asks for mid-word. */}
        <div className="relative flex items-end gap-2 flex-shrink-0">
          {helpOpen && (
            <div className="fixed inset-0 z-30" onClick={closeHelp} />
          )}

          {/* Take a break - next to Bloxie, not buried in the top row */}
          {onPause && (
            <button
              onClick={onPause}
              aria-label="Want to take a break"
              title="Take a break"
              className="mb-1 w-11 h-11 rounded-full bg-white shadow-[0_4px_12px_rgba(60,50,20,.14)] grid place-items-center text-base border-2 border-black/5 hover:border-[#F5851F]/40 transition active:scale-95"
            >
              ⏸️
            </button>
          )}

          {/* Bloxie, with his bubble stacked above him so it reads as speech
              rather than a label sitting next to him. */}
          <div className="relative flex flex-col items-center">
            {/* Idle encouragement, only while he's not being asked for help */}
            {bubble && !helpOpen && !helping && (
              <div className="mb-2 bg-white rounded-2xl px-3 py-2 text-sm font-semibold shadow-[0_6px_16px_rgba(60,50,20,.14)] whitespace-nowrap animate-[fadeIn_0.3s_ease]">
                {bubble}
              </div>
            )}

            {/* Hidden outright while he's standing by the word - an empty
                bordered box reads as something broken, not as a vacated seat.
                The menu below stays mounted, so nothing else moves. */}
            <button
            onClick={() => (helpOpen ? closeHelp() : setHelpOpen(true))}
            data-tour="bloxie"
            aria-label="Ask Bloxie for help"
            aria-expanded={helpOpen}
            className={`relative z-40 w-24 h-24 rounded-2xl bg-white shadow-[0_8px_20px_rgba(60,50,20,.16)] grid place-items-center border-2 transition active:scale-95 ${
              helping ? 'hidden' : ''
            } ${
              helpOpen ? 'border-[#F5851F]' : 'border-[#F5851F]/70 hover:border-[#F5851F]'
            }`}
          >
              {/* While he's standing by the word, his seat is visibly empty -
                  that's what makes "he came over" read as movement rather than
                  a second Bloxie appearing. The button stays in place and
                  tappable so the aids menu never goes missing. */}
              <BloxieCharacter
                className={`w-20 h-20 transition-opacity duration-300 ${helping ? 'opacity-0' : 'opacity-100'}`}
              />
              {/* Kids won't know he's tappable unless we say so */}
              {!helping && (
                <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap bg-[#F5851F] text-white text-[11px] font-bold px-2.5 py-1 rounded-md shadow-[0_3px_8px_rgba(245,133,31,.4)]">
                  Help?
                </span>
              )}
            </button>
          </div>

          {/* Helper menu - opens upward, stays inside the reading panel */}
          {helpOpen && (
            <div className="font-display absolute z-40 bottom-full right-0 mb-3 w-[290px] bg-white rounded-2xl shadow-[0_18px_44px_rgba(43,42,50,.28)] border border-black/5 overflow-hidden">
              {helpView === 'menu' && (
                <div className="p-3">
                  {/* Left-aligned. OpenDyslexic throughout (set on the menu
                      container), so it matches the rest of the app. */}
                  <div className="px-2 pt-1 pb-3 text-[26px] leading-[1.15] font-bold text-[#2B2A32]">
                    Need a hand?
                  </div>

                  <div className="flex flex-col gap-1">
                    <HelpItem icon="💡" label="Break it down" onClick={() => setHelpView('tip')} />
                  </div>

                  {/* Reading aids sit right here, always visible. They're the
                      whole point of asking Bloxie for help, so they shouldn't be
                      a tap (or a screen) away. The grown-up controls that used to
                      crowd this menu now live along the top of the panel. */}
                  <div className="mt-3 pt-3 border-t border-black/5">
                    <div className="px-3 pb-2 text-[13px] font-bold text-[#8A8594] tracking-wide">
                      READING AIDS
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <AidToggle
                        icon="📏"
                        label="Ruler"
                        active={readingAids.ruler}
                        onClick={() => onUpdateReadingAids({ ...readingAids, ruler: !readingAids.ruler })}
                      />
                      <AidToggle
                        icon="🔦"
                        label="Lightbox"
                        active={readingAids.lightbox}
                        onClick={() => onUpdateReadingAids({ ...readingAids, lightbox: !readingAids.lightbox })}
                      />
                      <AidToggle
                        icon="Aa"
                        label="Sound marks"
                        active={visualPhonemeMarking}
                        onClick={onTogglePhonemeMarking}
                      />
                    </div>

                    {/* Reading colour, changeable here rather than only on the
                        screen shown once before the first session - which had
                        promised "you can change it any time" with no way to.
                        It belongs with the other aids: the background colour is
                        a reading aid, not decoration.

                        Swatches, not a colour wheel: five warm backgrounds with
                        evidence behind them beat an arbitrary hex, and tapping
                        one applies it instantly so the effect is visible on the
                        word behind this menu. */}
                    <div className="mt-3 pt-3 border-t border-black/5">
                      <div className="px-3 pb-2 text-[13px] font-bold text-[#8A8594] tracking-wide">
                        READING COLOUR
                      </div>
                      <div className="px-3 pb-1 flex gap-2">
                        {READING_COLORS.map(col => {
                          const chosen = col.hex.toLowerCase() === bgColor.toLowerCase();
                          return (
                            <button
                              key={col.hex}
                              onClick={() => onChangeReadingColor(col.hex)}
                              aria-label={col.name}
                              aria-pressed={chosen}
                              title={col.name}
                              className="w-9 h-9 rounded-xl transition active:scale-95"
                              style={{
                                background: col.hex,
                                boxShadow: chosen
                                  ? '0 0 0 3px #2B2A32'
                                  : '0 0 0 1px rgba(43,42,50,.12)',
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {helpView === 'tip' && (
                <div className="p-4">
                  <HelpBack onClick={() => setHelpView('menu')} />
                  <div className="flex items-center gap-2 text-[#F5851F] mb-1.5 text-sm font-semibold">
                    <span>💡</span> Tips for grown-ups
                  </div>
                  <div className="text-[15px] text-gray-700 leading-relaxed">{teachingTip}</div>
                </div>
              )}

            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * One of the two outcome buttons in the grown-up's corner.
 *
 * `quiet` is the second option in each pair - asking for a hand, or having read
 * it together. Same size and same tap target, just less shouty: reaching for
 * the harder read is offered first, every time, but the other route is never
 * made to look like the losing button.
 */
function MarkButton({
  icon,
  label,
  onClick,
  quiet = false,
  cue = false,
  cueLate = false,
}: {
  icon: string;
  label: string;
  onClick: () => void;
  quiet?: boolean;
  /** Demonstrate itself being tapped - first run only, see index.css. */
  cue?: boolean;
  /** Press a beat after the first pill, so the two read as a pair of choices. */
  cueLate?: boolean;
}) {
  /* The cue animation collapses the button's drop shadow on the press, so it
     needs the shadow's colour - which differs between the two variants. Passing
     it as a custom property keeps one set of keyframes serving both. */
  const shadow = quiet ? 'rgba(43,42,50,.18)' : 'rgba(43,42,50,.5)';

  return (
    <button
      onClick={onClick}
      style={{ '--mark-shadow': shadow } as React.CSSProperties}
      className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl border-[2.5px] text-sm font-bold transition active:translate-y-0.5 active:shadow-none ${
        quiet
          ? 'bg-white/70 backdrop-blur-sm border-[#2B2A32]/35 text-[#5F5A68] shadow-[0_3px_0_rgba(43,42,50,.18)]'
          : 'bg-[#F1E6A2] border-[#2B2A32] text-[#2B2A32] shadow-[0_3px_0_rgba(43,42,50,.5)]'
      } ${cue ? 'mark-cue' : ''} ${cue && cueLate ? 'mark-cue-late' : ''}`}
    >
      <span className="text-base">{icon}</span>
      {label}
    </button>
  );
}

/** Right-pointing chevron. Rotate it 180° for "back". */
function Chevron({ className = '' }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function SpeakerIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M11 5L6 9H2v6h4l5 4V5z" />
      <path d="M15.5 8.5a5 5 0 010 7" />
      <path d="M18.5 5.5a9 9 0 010 13" />
    </svg>
  );
}

/** One row in Bloxie's helper menu. */
/**
 * A row in Bloxie's helper menu.
 * `emphasis` marks the row as the one that opens a sub-panel - it gets an
 * outlined pill and a chevron so it reads as "there's more behind this".
 */
function HelpItem({
  icon,
  label,
  onClick,
  emphasis = false,
  expanded,
}: {
  icon: string;
  label: string;
  onClick: () => void;
  emphasis?: boolean;
  /** When set, the chevron rotates to show the row is expanded in place. */
  expanded?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-full text-left transition active:scale-[0.98] ${
        emphasis
          ? 'border-[1.5px] border-[#2B2A32] font-bold text-[#2B2A32] hover:bg-[#F7F5EF]'
          : 'border-[1.5px] border-transparent font-medium text-[#4A4754] hover:bg-[#F7F5EF]'
      }`}
    >
      <span className="w-6 h-6 grid place-items-center text-base flex-shrink-0">{icon}</span>
      <span className="flex-1 text-[15px]">{label}</span>
      {emphasis && (
        <Chevron
          className={`w-4 h-4 flex-shrink-0 transition-transform duration-300 ${
            expanded ? 'rotate-90' : ''
          }`}
        />
      )}
    </button>
  );
}

/** A reading-aid on/off row in Bloxie's menu. */
function AidToggle({
  icon,
  label,
  active,
  onClick,
}: {
  icon: string;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-[15px] font-semibold transition active:scale-[0.98] ${
        active ? 'bg-[#FFF3E6] text-[#D96B0D]' : 'text-[#6b6b6b] hover:bg-[#F7F5EF]'
      }`}
    >
      <span className="w-6 text-center">{icon}</span>
      <span className="flex-1">{label}</span>
      <span className={`text-xs font-bold ${active ? 'text-[#D96B0D]' : 'text-[#C4BCB0]'}`}>
        {active ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

/** Back link inside a helper sub-view. */
function HelpBack({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="mb-2 text-sm font-semibold text-[#999] hover:text-[#555] transition"
    >
      ‹ Back
    </button>
  );
}
