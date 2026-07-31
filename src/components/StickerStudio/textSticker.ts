/**
 * Turn a word into a sticker image.
 *
 * Words become PNGs rather than 3D text so they travel the exact same path as
 * the child's creature — register, drag, drop, undo. One placement mechanism
 * instead of two, and no font geometry to load.
 */

/** Outlined like a real vinyl sticker, so it stays legible on any body colour. */
const FILL = '#2B2A32';
const OUTLINE = '#FFFFFF';

const FONT_SIZE = 132;
const PADDING = 34;
const OUTLINE_WIDTH = 18;

export function renderTextSticker(text: string): string {
  const label = text.trim();
  if (!label) return '';

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;

  // OpenDyslexic is the app's display face and is already loaded by the time
  // the studio opens. The fallback matters anyway: if the webfont hasn't
  // landed, measuring in one font and drawing in another gives a clipped word.
  const font = `bold ${FONT_SIZE}px "OpenDyslexic", system-ui, sans-serif`;

  ctx.font = font;
  const metrics = ctx.measureText(label);
  const textWidth = metrics.width;
  // Actual glyph bounds rather than the em box, so descenders in "gyp" aren't
  // cut off and a word of all-caps isn't swimming in empty space.
  const ascent = metrics.actualBoundingBoxAscent || FONT_SIZE * 0.8;
  const descent = metrics.actualBoundingBoxDescent || FONT_SIZE * 0.2;

  canvas.width = Math.ceil(textWidth + PADDING * 2);
  canvas.height = Math.ceil(ascent + descent + PADDING * 2);

  // Resizing the canvas resets the context, so every setting is applied again.
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const x = canvas.width / 2;
  const y = PADDING + ascent;

  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = OUTLINE_WIDTH;
  ctx.strokeText(label, x, y);

  ctx.fillStyle = FILL;
  ctx.fillText(label, x, y);

  return canvas.toDataURL('image/png');
}
