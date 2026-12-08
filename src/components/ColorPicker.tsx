import { useState } from 'react';
import { READING_COLORS } from '../utils/readingColors';
import { BloxieSays } from './ui/BloxieSays';

/**
 * Reading-colour picker shown before the game starts. Some readers find a
 * tinted background easier on the eyes than bright white - it's offered as a
 * comfort choice, not as a proven treatment. The chosen colour becomes the
 * reading panel background.
 *
 * The palette lives in `utils/readingColors.ts`, shared with the swatches in
 * Bloxie's help menu - the colour can be changed mid-session from there, which
 * is what "you can change it any time" below promises.
 */

export function ColorPicker({ onChoose }: { onChoose: (hex: string) => void }) {
  const [i, setI] = useState(1); // default: Peach
  const c = READING_COLORS[i];

  return (
    <div className="h-screen w-full bg-white flex items-center justify-center p-6 overflow-y-auto">
      <div className="w-full max-w-[760px] my-auto">
        <h1 className="font-display text-3xl md:text-4xl text-[#111] mb-1">Pick a reading colour</h1>
        <p className="text-[#7A7480] mb-6">Tap a few and see – you can change it any time.</p>

        {/* Bloxie keeps out of the way here: the colours are the point. */}
        <BloxieSays placement="corner">Which one feels easiest on your eyes?</BloxieSays>

        {/* Swatches */}
        <div className="flex gap-3 flex-wrap mb-7">
          {READING_COLORS.map((col, idx) => (
            <button
              key={col.hex}
              onClick={() => setI(idx)}
              aria-label={col.name}
              className="w-16 h-16 rounded-2xl transition-all"
              style={{
                background: col.hex,
                boxShadow: i === idx ? '0 0 0 3px #111' : '0 2px 8px rgba(0,0,0,.08)',
              }}
            />
          ))}
        </div>

        {/* Preview in the chosen colour, using the real reading font */}
        <div className="rounded-[24px] p-8 md:p-10" style={{ background: c.hex }}>
          <div className="text-[11px] font-bold tracking-[0.15em] text-[#8a6a4a] mb-3">{c.tag}</div>
          <div className="font-display text-5xl md:text-6xl text-[#4a3a2e] mb-4">dragon</div>
          <div className="font-display text-xl md:text-2xl text-[#4a3a2e]">
            The dragon flew over the big green hill.
          </div>
        </div>

        {/* Name and plain-language description only. The hex code that used to
            sit here told a grown-up choosing a background for a 5-year-old
            nothing they could act on. */}
        <div className="mt-3 text-[#555]">
          <b>{c.name}</b> – {c.desc}
        </div>

        <button
          onClick={() => onChoose(c.hex)}
          className="mt-6 px-12 py-4 rounded-full bg-[#111] text-white font-bold text-lg active:scale-[.98] transition"
        >
          Let’s read!
        </button>
      </div>
    </div>
  );
}
