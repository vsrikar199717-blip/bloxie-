/**
 * The reading-background palette - one source of truth.
 *
 * Coloured backgrounds are a research-backed reading aid (they cut glare and
 * visual stress). This list is shared by the pick-a-colour screen shown once
 * before the first session and by the swatches inside Bloxie's help menu, so
 * the two can never drift apart.
 *
 * WARM ONLY. The cool options (Mint, Sky, Lavender) were removed: children
 * consistently reach past them, and it matches the decision already recorded
 * against the reading guide in `constants.ts` - *"warm aids only, blue raises
 * visual stress"*. Cream stays because a low-glare neutral is the one
 * non-warm option with evidence behind it, and it reads as paper, not as a
 * colour choice.
 *
 * No hex codes are ever shown to the user. A grown-up picking a background for
 * a 5-year-old does not need `#FCE7C7`; the name and the live preview are the
 * whole decision.
 */

export type ReadingColor = {
  name: string;
  hex: string;
  /** Small caps line above the preview. */
  tag: string;
  /** Plain-language description, shown next to the name. */
  desc: string;
};

export const READING_COLORS: ReadingColor[] = [
  { name: 'Butter', hex: '#FBF1BE', tag: 'WARM · RESEARCH-BACKED', desc: 'warm & cheerful' },
  { name: 'Peach', hex: '#FFE0CC', tag: 'WARM · RESEARCH-BACKED', desc: 'gentle, playful, very readable' },
  { name: 'Apricot', hex: '#FCE7C7', tag: 'WARM', desc: 'soft & warm' },
  { name: 'Blush', hex: '#FCE0E8', tag: 'SOFT', desc: 'calm & friendly' },
  { name: 'Cream', hex: '#FBF3E8', tag: 'NEUTRAL', desc: 'low-glare & neutral' },
];

/** Peach - the default offered first, and the fallback everywhere. */
export const DEFAULT_READING_COLOR = READING_COLORS[1].hex;

/** Name for a stored hex, for labelling a swatch that's already chosen. */
export function readingColorName(hex?: string): string | undefined {
  return READING_COLORS.find(c => c.hex.toLowerCase() === hex?.toLowerCase())?.name;
}
