import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createStickerScene,
  OBJECT_KINDS,
  type ObjectKind,
  type StickerScene,
} from './stickerScene';
import { renderTextSticker } from './textSticker';
import { downloadImage } from '../../utils/screenshot';

/**
 * Sticker Studio — the end-of-session reward.
 *
 * The child's creature becomes a sticker they can drag onto a 3D object, along
 * with their name and any words they read today. They pick the colour, spin it
 * around, and save a photo. Everything stays on the device: the only way
 * anything leaves is the grown-up saving a PNG.
 */

interface StickerStudioProps {
  /** The child's creation, already captured as a transparent PNG. */
  stickerDataUrl: string;
  childName: string;
  /** Words read this session, offered as ready-made stickers. */
  sessionWords?: string[];
  onClose: () => void;
}

/** Body colours. Warm and saturated — these are toys, not appliances. */
const COLORS = [
  '#FBF7EE', // bone
  '#F5851F', // the app's orange
  '#E4572E', // tomato
  '#F2C14E', // sunflower
  '#5AA9E6', // sky
  '#57C4AD', // mint
  '#B084CC', // lilac
  '#2B2A32', // ink
];

interface PaletteItem {
  id: string;
  label: string;
  dataUrl: string;
}

export function StickerStudio({
  stickerDataUrl,
  childName,
  sessionWords = [],
  onClose,
}: StickerStudioProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<StickerScene | null>(null);

  const [kind, setKind] = useState<ObjectKind>('mug');
  const [color, setColor] = useState(COLORS[0]);
  const [count, setCount] = useState(0);
  const [hint, setHint] = useState('Drag a sticker onto it!');
  const [wordInput, setWordInput] = useState('');

  /**
   * The stickers that come with the session: the creature, the child's name,
   * and words they read today. Derived from props rather than held in state —
   * nothing here changes except when the props do.
   *
   * The creature comes first because it's the thing they actually made. A mug
   * that says your name and a word you cracked today is a keepsake in a way a
   * plain sticker isn't.
   */
  const basePalette = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [
      { id: 'creature', label: 'Your build', dataUrl: stickerDataUrl },
    ];

    const nameUrl = renderTextSticker(childName);
    if (nameUrl) items.push({ id: 'name', label: childName, dataUrl: nameUrl });

    // Cap it: a wall of thirty word chips is exactly the density that lost a
    // reader in testing. A handful reads as a choice, not a list.
    for (const word of sessionWords.slice(0, 6)) {
      const url = renderTextSticker(word);
      if (url) items.push({ id: `word-${word}`, label: word, dataUrl: url });
    }

    return items;
  }, [stickerDataUrl, childName, sessionWords]);

  /** Words the child typed in themselves. */
  const [customItems, setCustomItems] = useState<PaletteItem[]>([]);

  const palette = useMemo(
    () => [...basePalette, ...customItems],
    [basePalette, customItems],
  );

  // Build the scene once, then register palette images as they arrive.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = createStickerScene(canvas);
    sceneRef.current = scene;

    const onResize = () => scene.resize();
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Decode each palette image before handing it to three.js — an undecoded
  // image registers as a zero-size texture and drops an invisible sticker.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    let cancelled = false;
    for (const item of palette) {
      const img = new Image();
      img.onload = () => {
        if (!cancelled) scene.registerSticker(item.id, img);
      };
      img.src = item.dataUrl;
    }
    return () => {
      cancelled = true;
    };
  }, [palette]);

  // --- Gestures --------------------------------------------------------------
  /**
   * Two gestures, kept apart by where they start.
   *
   * Dragging *on the object* spins it. Dragging *from the tray* places a
   * sticker. Tapping the object does nothing at all, which is deliberate: when
   * tap-to-place and drag-to-rotate shared the canvas, every attempt to spin
   * the mug risked dropping a sticker the moment a finger lifted without
   * having moved quite far enough.
   */
  const spin = useRef({ active: false, x: 0, y: 0 });

  const onCanvasPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    spin.current = { active: true, x: e.clientX, y: e.clientY };
  }, []);

  const onCanvasPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = spin.current;
    if (!s.active) return;
    sceneRef.current?.rotate(e.clientX - s.x, e.clientY - s.y);
    s.x = e.clientX;
    s.y = e.clientY;
  }, []);

  const endSpin = useCallback(() => {
    spin.current.active = false;
  }, []);

  /** The sticker currently being dragged out of the tray, and where it is. */
  const [drag, setDrag] = useState<{ item: PaletteItem; x: number; y: number } | null>(null);
  const dragRef = useRef<PaletteItem | null>(null);

  const onTrayPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>, item: PaletteItem) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = item;
      setDrag({ item, x: e.clientX, y: e.clientY });
    },
    [],
  );

  const onTrayPointerMove = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current) return;
    setDrag({ item: dragRef.current, x: e.clientX, y: e.clientY });
  }, []);

  const onTrayPointerUp = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    const item = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!item) return;

    const canvas = canvasRef.current;
    const scene = sceneRef.current;
    if (!canvas || !scene) return;

    const rect = canvas.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;

    if (!inside) {
      setHint('Drop it onto the object to stick it on.');
      return;
    }

    const placed = scene.placeSticker(item.id, e.clientX - rect.left, e.clientY - rect.top);
    setCount(scene.stickerCount());
    setHint(placed ? 'Nice! Add another, or spin it around.' : 'Drop it right on the object.');
  }, []);

  // --- Controls --------------------------------------------------------------
  const pickObject = useCallback((next: ObjectKind) => {
    setKind(next);
    sceneRef.current?.setObject(next);
    setCount(0);
    setHint('Fresh one! Drag a sticker on.');
  }, []);

  const pickColor = useCallback((hex: string) => {
    setColor(hex);
    sceneRef.current?.setColor(hex);
  }, []);

  const addWord = useCallback(() => {
    const word = wordInput.trim();
    if (!word) return;
    const dataUrl = renderTextSticker(word);
    if (!dataUrl) return;
    setCustomItems((prev) => [
      ...prev,
      { id: `custom-${word}-${prev.length}`, label: word, dataUrl },
    ]);
    setWordInput('');
  }, [wordInput]);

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
    <div className="fixed inset-0 z-50 bg-[#2B2A32]/70 flex items-center justify-center p-2 md:p-6">
      <div className="font-display w-full max-w-[900px] h-full max-h-[94vh] bg-[#FFFDF3] rounded-[28px] shadow-[0_24px_60px_rgba(0,0,0,.35)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-black/5">
          <div className="min-w-0">
            <h2 className="text-lg md:text-2xl font-bold text-[#2B2A32] truncate">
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

        {/* The object, floating in a sky.
            A plain flat panel read as "object sitting on a page". A soft
            vertical gradient gives it somewhere to be, without any of the busy
            detail that lost a reader in testing — no clouds, no pattern, just
            depth. */}
        <div
          className="flex-1 min-h-0 relative"
          style={{
            background:
              'linear-gradient(180deg, #BFE3F5 0%, #DDF0FA 42%, #FBF3E2 100%)',
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={onCanvasPointerDown}
            onPointerMove={onCanvasPointerMove}
            onPointerUp={endSpin}
            onPointerCancel={endSpin}
            className="w-full h-full block"
            style={{ touchAction: 'none', cursor: 'grab' }}
          />
        </div>

        {/* Sticker tray */}
        <div className="px-3 md:px-5 pt-3 border-t border-black/5">
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            {palette.map((item) => (
              <button
                key={item.id}
                onPointerDown={(e) => onTrayPointerDown(e, item)}
                onPointerMove={onTrayPointerMove}
                onPointerUp={onTrayPointerUp}
                title={`Drag ${item.label} onto the object`}
                className="flex-shrink-0 w-[74px] h-[74px] rounded-2xl bg-white border-2 border-black/5 grid place-items-center p-1.5 hover:border-[#F5851F]/50 transition active:scale-95"
                style={{ touchAction: 'none', cursor: 'grab' }}
              >
                <img
                  src={item.dataUrl}
                  alt={item.label}
                  draggable={false}
                  className="max-w-full max-h-full object-contain pointer-events-none"
                />
              </button>
            ))}
          </div>

          {/* Add your own word */}
          <div className="flex items-center gap-2 pb-2">
            <input
              value={wordInput}
              onChange={(e) => setWordInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addWord();
              }}
              maxLength={16}
              placeholder="Add a word…"
              className="flex-1 min-w-0 px-4 py-2 rounded-full bg-white border-2 border-black/5 text-sm font-semibold text-[#2B2A32] placeholder:text-[#B8B2C0] focus:outline-none focus:border-[#F5851F]/50"
            />
            <button
              onClick={addWord}
              disabled={!wordInput.trim()}
              className="flex-shrink-0 px-4 py-2 rounded-full bg-[#2B2A32] text-white text-sm font-bold transition active:scale-95 disabled:opacity-30"
            >
              Add
            </button>
          </div>
        </div>

        {/* Controls */}
        <div className="px-3 md:px-5 pb-3 md:pb-4 flex flex-col gap-2.5">
          {/* Colours */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => pickColor(c)}
                aria-label={`Colour ${c}`}
                aria-pressed={color === c}
                className={`flex-shrink-0 w-8 h-8 rounded-full transition active:scale-90 ${
                  color === c
                    ? 'ring-[3px] ring-offset-2 ring-[#2B2A32] ring-offset-[#FFFDF3]'
                    : 'ring-1 ring-black/10'
                }`}
                style={{ background: c }}
              />
            ))}
          </div>

          {/* Objects */}
          <div className="flex items-center gap-2">
            {OBJECT_KINDS.map((o) => (
              <button
                key={o.kind}
                onClick={() => pickObject(o.kind)}
                aria-pressed={kind === o.kind}
                className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl text-sm font-bold border-[2.5px] transition active:scale-95 ${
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
              {count === 0 ? 'Nothing on yet' : `${count} on there`}
            </span>
            <button
              onClick={handleSave}
              className="px-5 py-2.5 rounded-full bg-[#F5851F] text-white text-sm font-bold shadow-[0_6px_16px_rgba(245,133,31,.30)] transition hover:bg-[#e0761a] active:scale-95"
            >
              📸 Save photo
            </button>
          </div>
        </div>
      </div>

      {/* The sticker following the finger. Fixed and non-interactive so it
          never eats the pointer events that are driving the drag. */}
      {drag && (
        <img
          src={drag.item.dataUrl}
          alt=""
          className="fixed pointer-events-none z-[60] w-24 h-24 object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,.35)]"
          style={{ left: drag.x - 48, top: drag.y - 48 }}
        />
      )}
    </div>
  );
}
