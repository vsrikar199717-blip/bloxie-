import { useEffect, useLayoutEffect, useState } from 'react';
import { BloxieCharacter } from './ui/BloxieCharacter';

/**
 * Spotlight walkthrough shown over the real dashboard the first time a child
 * plays. Each step highlights a real element (via [data-tour="…"]) and explains
 * it in place - so parents and kids learn on the actual UI, not a separate guide.
 */

export interface TourStep {
  target: string; // data-tour value; '' = centred, no spotlight
  title: string;
  body: string;
}

const PAD = 8;
const TIP_W = 380; // Bloxie (64px) + gap + bubble
const TIP_H = 200;

export function Walkthrough({ steps, onDone }: { steps: TourStep[]; onDone: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const step = steps[i];
  const isLast = i === steps.length - 1;

  // Measure the highlighted element (and re-measure on resize)
  useLayoutEffect(() => {
    const measure = () => {
      if (!step.target) return setRect(null);
      const el = document.querySelector(`[data-tour="${step.target}"]`);
      const r = el?.getBoundingClientRect();
      // Ignore hidden/zero-size targets (e.g. the build zone behind a mobile tab)
      setRect(r && r.width > 0 && r.height > 0 ? r : null);
    };
    measure();
    const t = window.setTimeout(measure, 60); // after any layout settle
    window.addEventListener('resize', measure);
    // Targets can still be settling when the step opens - the word fits its
    // font size to the panel after mount - so follow the element itself, not
    // just the window. Otherwise the spotlight frames a half-sized word.
    const el = step.target ? document.querySelector(`[data-tour="${step.target}"]`) : null;
    const observer = el ? new ResizeObserver(measure) : null;
    if (el && observer) observer.observe(el);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [step]);

  // Escape skips the tour
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onDone();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  // Tooltip placement: under the target if there's room, else above; else centred
  // Never wider than the screen: on a phone the card fills the width instead.
  const tipW = Math.min(TIP_W, window.innerWidth - 24);
  let tipStyle: React.CSSProperties;
  const fitsSide = (x: number) => x >= 12 && x + tipW <= window.innerWidth - 12;
  if (rect) {
    const below = rect.bottom + 16;
    const above = rect.top - 16 - TIP_H;
    const fitsBelow = below + TIP_H < window.innerHeight;
    const fitsAbove = above >= 12;
    const leftOf = rect.left - tipW - 16;
    const rightOf = rect.right + 16;
    if (!fitsBelow && !fitsAbove && (fitsSide(leftOf) || fitsSide(rightOf))) {
      // A tall target (the whole build area) leaves no room above or below:
      // sit beside it rather than on top of the thing being explained.
      const top = Math.min(
        Math.max(12, rect.top + rect.height / 2 - TIP_H / 2),
        window.innerHeight - TIP_H - 12
      );
      tipStyle = { top, left: fitsSide(leftOf) ? leftOf : rightOf, width: tipW };
    } else {
      const top = fitsBelow ? below : Math.max(12, above);
      const left = Math.min(
        Math.max(12, rect.left + rect.width / 2 - tipW / 2),
        window.innerWidth - tipW - 12
      );
      tipStyle = { top, left, width: tipW };
    }
  } else {
    tipStyle = {
      top: '50%',
      left: '50%',
      width: tipW,
      transform: 'translate(-50%, -50%)',
    };
  }

  return (
    <>
      {/* Blocks interaction with the app underneath */}
      <div className="fixed inset-0 z-[9998]" />

      {/* Spotlight - the box-shadow dims everything except this rect */}
      {rect ? (
        <div
          className="fixed z-[9999] pointer-events-none rounded-2xl transition-all duration-300"
          style={{
            left: rect.left - PAD,
            top: rect.top - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: '0 0 0 9999px rgba(17,17,17,0.66)',
            border: '3px solid #fff',
          }}
        />
      ) : (
        <div className="fixed inset-0 z-[9999] pointer-events-none bg-[rgba(17,17,17,0.66)]" />
      )}

      {/* Bloxie, talking. The card glides between targets (top/left
          transition) and his bubble pops in fresh on every step. */}
      <div
        className="fixed z-[10000] flex items-end gap-2 transition-[top,left] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={tipStyle}
        role="dialog"
        aria-live="polite"
        aria-label={`Tour, step ${i + 1} of ${steps.length}`}
      >
        <div key={`b-${i}`} className="shrink-0 w-16 motion-safe:animate-[bloxieHop_0.6s_ease]">
          <BloxieCharacter className="w-16 h-auto drop-shadow-[0_6px_10px_rgba(0,0,0,0.25)]" />
        </div>

        <div
          key={`t-${i}`}
          className="relative flex-1 bg-[#FFFDF6] rounded-3xl shadow-2xl px-5 pt-4 pb-4 border-2 border-[#F5D9A8] motion-safe:animate-[bubblePop_0.35s_cubic-bezier(0.34,1.56,0.64,1)]"
        >
          {/* Tail, pointing back at Bloxie */}
          <span
            aria-hidden="true"
            className="absolute -left-[9px] bottom-6 w-4 h-4 rotate-45 bg-[#FFFDF6] border-l-2 border-b-2 border-[#F5D9A8]"
          />
          <div className="font-display text-lg leading-snug text-[#2B2A32] mb-1">{step.title}</div>
          <p className="text-[15px] leading-relaxed text-[#5A5560]">{step.body}</p>

          <div className="flex items-center justify-between mt-4 gap-3">
            {/* Progress as dots - "step 3 of 5" is a form, dots are a journey */}
            <div className="flex gap-1.5" aria-hidden="true">
              {steps.map((_, n) => (
                <span
                  key={n}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    n === i ? 'w-5 bg-[#F5851F]' : n < i ? 'w-2 bg-[#F5851F]/45' : 'w-2 bg-[#E8DCC8]'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              {isLast ? null : (
                <button onClick={onDone} className="text-sm font-semibold text-[#A39B8F] hover:text-[#5A5560] px-1">
                  Skip
                </button>
              )}
              {i > 0 && (
                <button
                  onClick={() => setI((n) => n - 1)}
                  className="px-4 py-2 rounded-full border-2 border-[#EDE3D3] text-sm font-bold text-[#2B2A32] active:scale-95"
                >
                  Back
                </button>
              )}
              <button
                onClick={() => (isLast ? onDone() : setI((n) => n + 1))}
                className="px-5 py-2 rounded-full bg-[#F5851F] text-white text-sm font-bold shadow-[0_6px_14px_rgba(245,133,31,0.35)] hover:bg-[#e0761a] active:scale-95"
              >
                {isLast ? 'Let’s read!' : 'Next'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
