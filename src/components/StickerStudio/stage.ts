/**
 * The sky the character stands in, described once.
 *
 * The stage is drawn twice: as CSS behind a transparent WebGL canvas, and
 * again onto a 2D canvas when a photo is saved. The WebGL canvas is
 * transparent - the sky is not in the 3D scene at all - so a raw
 * `renderer.toDataURL()` is the character on nothing. Saved photos used to
 * come out that way: a monster floating on a transparent void, which reads as
 * a white rectangle in most viewers and looks nothing like the screen the
 * child was looking at when they pressed the button.
 *
 * Keeping both drawings honest means keeping one description of the sky, so
 * the gradient stops and the cloud positions live here and both renderers read
 * them.
 */

/** Gradient stops, top to bottom. Offsets are 0-1. */
export const SKY_STOPS: { at: number; color: string }[] = [
  { at: 0, color: '#7FC5EF' },
  { at: 0.38, color: '#A9DBF5' },
  { at: 0.72, color: '#DCF1FC' },
  { at: 1, color: '#FDF4E4' },
];

export const SKY_CSS = `linear-gradient(180deg, ${SKY_STOPS.map(
  (s) => `${s.color} ${s.at * 100}%`,
).join(', ')})`;

export interface CloudSpec {
  /** Distance from the left or right edge, as a fraction of stage width. */
  x: number;
  /** Distance from the top or bottom edge, as a fraction of stage height. */
  y: number;
  fromRight?: boolean;
  fromBottom?: boolean;
  scale: number;
  opacity: number;
  /** Drift cycle, seconds. Photos ignore these two. */
  duration: number;
  delay: number;
}

/**
 * Four clouds, all of them down the sides.
 *
 * Nothing sits in the middle third: a cloud drifting behind the character's
 * face competes with the sticker being aimed at it, and the aiming is the one
 * thing here that has to stay easy.
 */
export const CLOUDS: CloudSpec[] = [
  { x: 0.02, y: 0.12, scale: 1, opacity: 0.9, duration: 26, delay: 0 },
  { x: 0.08, y: 0.14, fromBottom: true, scale: 0.66, opacity: 0.72, duration: 34, delay: -8 },
  { x: 0.03, y: 0.22, fromRight: true, scale: 0.82, opacity: 0.85, duration: 30, delay: -14 },
  { x: 0.09, y: 0.1, fromRight: true, fromBottom: true, scale: 0.54, opacity: 0.66, duration: 38, delay: -4 },
];

/** Cloud box at scale 1, in CSS pixels. Fixed size, not a share of the stage. */
export const CLOUD_BASE = { width: 150, height: 74 };

/**
 * The four overlapping circles a cloud is made of, as fractions of its box.
 *
 * Circles rather than a blurred blob: blur is the expensive filter on mobile
 * GPUs and this sits directly on top of a live WebGL canvas. Hard-edged white
 * shapes at slightly different opacities read as a cartoon cloud anyway, which
 * is the register everything else here is in.
 */
export const CLOUD_PUFFS = [
  { left: 0.0, top: 0.46, width: 0.58, height: 0.54 },
  { left: 0.2, top: 0.04, width: 0.46, height: 0.82 },
  { left: 0.46, top: 0.22, width: 0.4, height: 0.64 },
  { left: 0.4, top: 0.52, width: 0.6, height: 0.48 },
];

/**
 * Paints the sky and its clouds across the whole of a 2D context.
 *
 * `unit` converts a CSS pixel on the stage into a pixel here. Clouds are a
 * fixed CSS size on screen rather than a share of the stage, so a photo has to
 * be told how wide the stage actually was: without it, the same cloud comes
 * out a third of the size on a phone and oversized on a desktop.
 */
export function paintSky(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  unit: number,
): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  for (const stop of SKY_STOPS) gradient.addColorStop(stop.at, stop.color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#FFFFFF';

  for (const cloud of CLOUDS) {
    const w = CLOUD_BASE.width * cloud.scale * unit;
    const h = CLOUD_BASE.height * cloud.scale * unit;
    const x = cloud.fromRight ? width - cloud.x * width - w : cloud.x * width;
    const y = cloud.fromBottom ? height - cloud.y * height - h : cloud.y * height;

    ctx.globalAlpha = cloud.opacity;
    for (const puff of CLOUD_PUFFS) {
      const pw = puff.width * w;
      const ph = puff.height * h;
      ctx.beginPath();
      ctx.ellipse(x + puff.left * w + pw / 2, y + puff.top * h + ph / 2, pw / 2, ph / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.globalAlpha = 1;
}

/**
 * The character on its sky, sized for keeping rather than for printing.
 *
 * Gallery photos live in localStorage next to the profiles, so size is a hard
 * constraint rather than a nicety: a full-resolution PNG of a retina canvas is
 * comfortably over a megabyte, and a dozen of them would blow the origin quota
 * and take the child's profiles down with them. JPEG at a capped width is
 * about 60KB, which is the difference between a gallery that survives and one
 * that breaks the app it's part of.
 */
export function composeStudioPhoto(
  snapshotDataUrl: string,
  /** The stage's width in CSS pixels, so the clouds come out the size they looked. */
  stageWidth: number,
  { maxWidth = 900, mime = 'image/jpeg', quality = 0.85 } = {},
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const width = Math.max(1, Math.min(maxWidth, img.width));
      const height = Math.max(1, Math.round((width * img.height) / img.width));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      // No context is a broken browser, not a case worth a fallback path -
      // handing back the bare snapshot is still a picture of what they made.
      if (!ctx) return resolve(snapshotDataUrl);

      paintSky(ctx, width, height, stageWidth > 0 ? width / stageWidth : 1);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL(mime, quality));
    };
    img.onerror = () => resolve(snapshotDataUrl);
    img.src = snapshotDataUrl;
  });
}
