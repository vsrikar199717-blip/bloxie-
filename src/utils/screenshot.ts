interface PartInfo {
  img: HTMLImageElement;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  transform: string;
}

export interface CaptureOptions {
  /**
   * Background behind the parts. Defaults to white, which is what a saved
   * photo wants.
   *
   * Pass null to keep it transparent - a sticker has to be the creature and
   * nothing else. Filling white here would stick a white rectangle onto the 3D
   * object instead of the monster.
   */
  background?: string | null;
  /**
   * Crop to the parts themselves rather than the whole build area.
   *
   * A creature usually occupies a fraction of the canvas it was built on.
   * Untrimmed, a sticker is mostly empty space, so it lands on the 3D object
   * looking tiny and off-centre no matter where it's placed.
   */
  trim?: boolean;
  /**
   * Include the themed scenery behind the build. Defaults to true, which is
   * what a saved photo wants - the creature standing in its world.
   *
   * A sticker wants the opposite: just the thing the child made. The backdrop
   * is a full-bleed image, so leaving it in also defeats `trim` - the bounds
   * come out as the entire canvas every time.
   */
  includeBackdrop?: boolean;
  /**
   * Resolution multiplier. 2 is plenty for a saved photo, which is viewed at
   * roughly the size it was captured.
   *
   * A sticker is not: it gets stretched across a 3D surface and inspected up
   * close, so it needs to start with far more detail than it was drawn with.
   */
  scale?: number;
}

export async function captureElement(
  element: HTMLElement,
  {
    background = '#FFFFFF',
    trim = false,
    includeBackdrop = true,
    scale = 2,
  }: CaptureOptions = {},
): Promise<string | null> {
  try {
    const rect = element.getBoundingClientRect();

    // Find all draggable part containers (the outer div with position/transform)
    // These are direct children with 'absolute' positioning
    const partContainers = element.querySelectorAll(':scope > div.absolute');
    const parts: PartInfo[] = [];

    partContainers.forEach((container) => {
      const containerEl = container as HTMLElement;
      if (!includeBackdrop && containerEl.dataset.backdrop) return;

      const img = containerEl.querySelector('img');
      if (!img) return;

      // Get the container's computed style (where transform and position live)
      const containerStyle = window.getComputedStyle(containerEl);

      // Parse position from style (left, top)
      const left = parseFloat(containerStyle.left) || 0;
      const top = parseFloat(containerStyle.top) || 0;
      const width = parseFloat(containerStyle.width) || 80;
      const height = parseFloat(containerStyle.height) || 80;
      const zIndex = parseInt(containerStyle.zIndex) || 0;
      const transform = containerStyle.transform;

      parts.push({
        img,
        x: left,
        y: top,
        width,
        height,
        zIndex,
        transform,
      });
    });

    // Sort by zIndex so lower items are drawn first (painter's algorithm)
    parts.sort((a, b) => a.zIndex - b.zIndex);

    /**
     * The area to capture, in build-area coordinates.
     *
     * Trimming pads the bounds a little because parts can be rotated: the
     * container box is axis-aligned, so a rotated part draws slightly outside
     * it, and a tight crop would clip a corner off an arm or an ear.
     */
    let originX = 0;
    let originY = 0;
    let captureWidth = rect.width;
    let captureHeight = rect.height;

    if (trim && parts.length > 0) {
      const PAD = 24;
      const minX = Math.min(...parts.map((p) => p.x));
      const minY = Math.min(...parts.map((p) => p.y));
      const maxX = Math.max(...parts.map((p) => p.x + p.width));
      const maxY = Math.max(...parts.map((p) => p.y + p.height));

      originX = minX - PAD;
      originY = minY - PAD;
      captureWidth = maxX - minX + PAD * 2;
      captureHeight = maxY - minY + PAD * 2;
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, captureWidth * scale);
    canvas.height = Math.max(1, captureHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.scale(scale, scale);
    // Shift the world so the trimmed region starts at 0,0. Every part below
    // still draws at its original coordinates.
    ctx.translate(-originX, -originY);

    // Load and draw each part
    for (const part of parts) {
      await new Promise<void>((resolve) => {
        const tempImg = new Image();
        tempImg.crossOrigin = 'anonymous';
        tempImg.onload = () => {
          ctx.save();

          // Move to part center for transforms
          const centerX = part.x + part.width / 2;
          const centerY = part.y + part.height / 2;
          ctx.translate(centerX, centerY);

          // Apply transform matrix from the container
          if (part.transform && part.transform !== 'none') {
            const match = part.transform.match(/matrix\(([^)]+)\)/);
            if (match) {
              const values = match[1].split(',').map(Number);
              ctx.transform(values[0], values[1], values[2], values[3], values[4], values[5]);
            }
          }

          // Draw image centered at the transformed position
          ctx.drawImage(tempImg, -part.width / 2, -part.height / 2, part.width, part.height);
          ctx.restore();
          resolve();
        };
        tempImg.onerror = () => resolve(); // Skip failed images
        tempImg.src = part.img.src;
      });
    }

    return canvas.toDataURL('image/png');
  } catch (error) {
    console.error('Screenshot failed:', error);
    return null;
  }
}

export function downloadImage(dataUrl: string, filename: string = 'robot-reading-creation.png') {
  // Try standard download first
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // On iPad/iOS, also try opening in new tab as fallback
  // Users can long-press to save the image
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)) {
    setTimeout(() => {
      window.open(dataUrl, '_blank');
    }, 100);
  }
}

export async function captureAndDownload(element: HTMLElement, filename?: string): Promise<boolean> {
  const dataUrl = await captureElement(element);

  if (dataUrl) {
    downloadImage(dataUrl, filename);
    return true;
  }

  return false;
}
