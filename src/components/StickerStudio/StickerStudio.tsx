import { useCallback, useEffect, useRef, useState } from 'react';
import { createStickerScene, OBJECT_KINDS, type ObjectKind, type StickerScene } from './stickerScene';
import { downloadImage } from '../../utils/screenshot';

/**
 * Sticker Studio — the end-of-session reward.
 *
 * The child's creature becomes a sticker they can stick onto a 3D object, spin
 * it around, stick more, and save a photo of. Everything stays on the device:
 * the only way anything leaves is the grown-up saving a PNG.
 */

interface StickerStudioProps {
  /** The child's creation, already captured as a transparent PNG. */
  stickerDataUrl: string;
  childName: string;
  onClose: () => void;
}

export function StickerStudio({ stickerDataUrl, childName, onClose }: StickerStudioProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<StickerScene | null>(null);

  const [kind, setKind] = useState<ObjectKind>('mug');
  const [count, setCount] = useState(0);
  const [ready, setReady] = useState(false);
  const [hint, setHint] = useState('Tap it to stick your monster on!');

  // Build the scene once the sticker image has decoded. Creating it earlier
  // would paint an empty texture and the first sticker would be invisible.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let scene: StickerScene | null = null;
    let cancelled = false;

    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      scene = createStickerScene(canvas, img);
      sceneRef.current = scene;
      setReady(true);
    };
    img.src = stickerDataUrl;

    const onResize = () => scene?.resize();
    window.addEventListener('resize', onResize);

    return () => {
      cancelled = true;
      window.removeEventListener('resize', onResize);
      scene?.dispose();
      sceneRef.current = null;
    };
  }, [stickerDataUrl]);

  /**
   * Drag to spin, tap to stick.
   *
   * The two have to share one pointer, so movement past a small threshold
   * commits the gesture to a rotation — otherwise every attempt to spin the
   * object would also drop a sticker when the finger lifted.
   */
  const drag = useRef({ active: false, moved: false, x: 0, y: 0 });

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { active: true, moved: false, x: e.clientX, y: e.clientY };
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d.active) return;

    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) d.moved = true;

    sceneRef.current?.rotate(dx, dy);
    d.x = e.clientX;
    d.y = e.clientY;
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    d.active = false;
    if (d.moved) return;

    const scene = sceneRef.current;
    if (!scene) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const placed = scene.placeStickerAt(e.clientX - rect.left, e.clientY - rect.top);
    setCount(scene.stickerCount());
    setHint(placed ? 'Nice! Stick another, or spin it around.' : 'Try tapping the object itself.');
  }, []);

  const pickObject = useCallback((next: ObjectKind) => {
    setKind(next);
    sceneRef.current?.setObject(next);
    setCount(0);
    setHint('Fresh one! Tap to stick your monster on.');
  }, []);

  const handleUndo = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.undo();
    setCount(scene.stickerCount());
  }, []);

  const handleSave = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    downloadImage(scene.snapshot(), `${childName.replace(/\s+/g, '-').toLowerCase()}-${kind}.png`);
  }, [childName, kind]);

  return (
    <div className="fixed inset-0 z-50 bg-[#2B2A32]/70 flex items-center justify-center p-3 md:p-6">
      <div className="font-display w-full max-w-[860px] h-full max-h-[92vh] bg-[#FFFDF3] rounded-[28px] shadow-[0_24px_60px_rgba(0,0,0,.35)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-black/5">
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-[#2B2A32]">
              {childName}'s sticker studio
            </h2>
            <p className="text-sm text-[#8A8594]">{hint}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex-shrink-0 w-10 h-10 rounded-full bg-white border-2 border-black/5 grid place-items-center text-lg hover:border-[#F5851F]/40 transition active:scale-95"
          >
            ✕
          </button>
        </div>

        {/* The object */}
        <div className="flex-1 min-h-0 relative bg-[#F7F2E4]">
          <canvas
            ref={canvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            className="w-full h-full block"
            style={{ touchAction: 'none', cursor: 'grab' }}
          />
          {!ready && (
            <div className="absolute inset-0 grid place-items-center text-[#8A8594]">
              Getting your sticker ready…
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="px-4 py-3 md:px-5 md:py-4 border-t border-black/5 flex flex-col gap-3">
          <div className="flex items-center justify-center gap-2">
            {OBJECT_KINDS.map((o) => (
              <button
                key={o.kind}
                onClick={() => pickObject(o.kind)}
                aria-pressed={kind === o.kind}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-bold border-[2.5px] transition active:scale-95 ${
                  kind === o.kind
                    ? 'bg-[#F1E6A2] border-[#2B2A32] text-[#2B2A32] shadow-[0_3px_0_rgba(43,42,50,.5)]'
                    : 'bg-white border-black/5 text-[#6B6675] hover:border-[#F5851F]/40'
                }`}
              >
                <span>{o.emoji}</span>
                {o.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleUndo}
              disabled={count === 0}
              className="px-4 py-2.5 rounded-full bg-white border-2 border-black/5 text-sm font-semibold text-[#6B6675] transition active:scale-95 disabled:opacity-40 disabled:active:scale-100"
            >
              ↩ Undo
            </button>
            <span className="text-sm text-[#8A8594] flex-1 text-center">
              {count === 0
                ? 'No stickers yet'
                : `${count} sticker${count === 1 ? '' : 's'} on there`}
            </span>
            <button
              onClick={handleSave}
              disabled={!ready}
              className="px-5 py-2.5 rounded-full bg-[#F5851F] text-white text-sm font-bold shadow-[0_6px_16px_rgba(245,133,31,.30)] transition hover:bg-[#e0761a] active:scale-95 disabled:opacity-40"
            >
              📸 Save photo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
