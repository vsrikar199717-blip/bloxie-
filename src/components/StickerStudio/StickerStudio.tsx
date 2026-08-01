import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createStickerScene,
  OBJECT_KINDS,
  type ObjectKind,
  type StickerScene,
} from './stickerScene';
import { renderTextSticker } from './textSticker';
import {
  CLOUD_BASE,
  CLOUD_PUFFS,
  CLOUDS,
  composeStudioPhoto,
  SKY_CSS,
  type CloudSpec,
} from './stage';
import { downloadImage } from '../../utils/screenshot';
import { addPhoto } from '../../utils/galleryPersistence';
import { Gallery } from '../Gallery/Gallery';

/**
 * Sticker Studio - the end-of-session reward.
 *
 * The child's creature becomes a sticker they can drag onto a 3D object, along
 * with their name and any words they read today. They pick the colour, spin it
 * around, and save a photo. Everything stays on the device: saving keeps a copy
 * in the child's own gallery, and the only thing that leaves is a file the
 * grown-up deliberately downloads.
 */

interface StickerStudioProps {
  /** The child's creation, already captured as a transparent PNG. */
  stickerDataUrl: string;
  childName: string;
  /** Which child the photo belongs to. Galleries are per-child, like builds. */
  profileId: string;
  /** Words read this session, offered as ready-made stickers. */
  sessionWords?: string[];
  onClose: () => void;
}

/**
 * Body colours. Saturated and childish - these are characters, not appliances.
 *
 * The colour lives on the character, not on the chrome around it. The panel
 * itself is deliberately quiet so these eight swatches are the only strong
 * colour in the lower half of the screen.
 *
 * The first entry is the default the scene starts on, so the two must agree or
 * the swatch row shows one thing selected while the character is another.
 */
const COLORS = [
  '#7CC36B', // frog
  '#B483E0', // grape
  '#6FB7E8', // sky
  '#3FC7C0', // teal
  '#F39AC2', // bubblegum
  '#EF9D43', // tangerine
  '#F2C14E', // sunflower
  '#9FB3C4', // steel
];

interface PaletteItem {
  id: string;
  label: string;
  dataUrl: string;
}

/**
 * One puffy cloud, built from four overlapping circles.
 *
 * The shape and placement come from `stage.ts` rather than living here,
 * because a saved photo has to paint the same sky onto a 2D canvas - the
 * WebGL canvas is transparent and none of this is in the 3D scene.
 */
function Cloud({ spec }: { spec: CloudSpec }) {
  return (
    <div
      aria-hidden="true"
      className="cloud pointer-events-none absolute"
      style={{
        width: CLOUD_BASE.width * spec.scale,
        height: CLOUD_BASE.height * spec.scale,
        opacity: spec.opacity,
        [spec.fromRight ? 'right' : 'left']: `${spec.x * 100}%`,
        [spec.fromBottom ? 'bottom' : 'top']: `${spec.y * 100}%`,
        animation: `cloud-drift ${spec.duration}s ease-in-out ${spec.delay}s infinite alternate`,
      }}
    >
      <div className="relative w-full h-full">
        {CLOUD_PUFFS.map((puff, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-white"
            style={{
              left: `${puff.left * 100}%`,
              top: `${puff.top * 100}%`,
              width: `${puff.width * 100}%`,
              height: `${puff.height * 100}%`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function StickerStudio({
  stickerDataUrl,
  childName,
  profileId,
  sessionWords = [],
  onClose,
}: StickerStudioProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<StickerScene | null>(null);

  const [kind, setKind] = useState<ObjectKind>('blob');
  const [color, setColor] = useState(COLORS[0]);
  const [count, setCount] = useState(0);
  const [hint, setHint] = useState('Drag a sticker onto it!');
  const [wordInput, setWordInput] = useState('');

  /**
   * The stickers that come with the session: the creature, the child's name,
   * and words they read today. Derived from props rather than held in state -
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

    return items;
  }, [stickerDataUrl, childName]);

  /**
   * One word, chosen — not every word, listed.
   *
   * Every word read today used to arrive as its own tray chip, which turned the
   * reward into a spreadsheet of the session: six near-identical white tiles
   * the child had to read *again* to tell apart. That is the density that lost
   * an ADHD reader in testing, arriving at the moment the reading is supposed
   * to be over.
   *
   * Asking which one they are proudest of does three things instead. It cuts
   * the tray to two items. It gives the child a decision of their own at the
   * end of a session where the grown-up made every call. And it keeps the
   * thread from the reading to the reward, which is the thing the word stickers
   * are actually for - a character wearing a word you cracked today means
   * something a plain sticker doesn't.
   */
  const [favourite, setFavourite] = useState<PaletteItem | null>(null);

  const chooseFavourite = useCallback((word: string) => {
    const dataUrl = renderTextSticker(word);
    if (!dataUrl) return;
    setFavourite({ id: `word-${word}`, label: word, dataUrl });
    setHint(`"${word}" it is! Drag it on.`);
  }, []);

  /** Words the child typed in themselves. */
  const [customItems, setCustomItems] = useState<PaletteItem[]>([]);

  const palette = useMemo(
    () => [...basePalette, ...(favourite ? [favourite] : []), ...customItems],
    [basePalette, favourite, customItems],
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

  // Decode each palette image before handing it to three.js - an undecoded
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

  // Not memoised: it changes on every keystroke anyway, since it closes over
  // the input value, and it only ever feeds two event handlers. Wrapping it
  // bought nothing and stopped the React compiler optimising this component.
  const addWord = () => {
    const word = wordInput.trim();
    if (!word) return;
    const dataUrl = renderTextSticker(word);
    if (!dataUrl) return;
    setCustomItems((prev) => [
      ...prev,
      { id: `custom-${word}-${prev.length}`, label: word, dataUrl },
    ]);
    setWordInput('');
  };

  const handleUndo = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.undo();
    setCount(scene.stickerCount());
  }, []);

  /**
   * Saving: the moment the session has been building towards.
   *
   * Three things happen, in this order. The photo is composed onto its sky
   * (the WebGL canvas is transparent, so the raw snapshot is a character
   * floating on nothing). It goes into the child's gallery, so the picture
   * still exists tomorrow inside the app they made it in. And only then does a
   * copy go to the device's downloads, which is the grown-up's errand, not the
   * child's.
   *
   * The gallery write comes before the download on purpose: a download can be
   * silently swallowed by a browser's popup or permission rules, and the copy
   * the child cares about should not depend on that going well.
   */
  const [saved, setSaved] = useState<{ dataUrl: string; inGallery: boolean } | null>(null);
  const [showGallery, setShowGallery] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = useCallback(async () => {
    const scene = sceneRef.current;
    if (!scene || isSaving) return;

    setIsSaving(true);
    try {
      const photo = await composeStudioPhoto(
        scene.snapshot(),
        canvasRef.current?.clientWidth ?? 0,
      );
      const words = [...(favourite ? [favourite.label] : []), ...customItems.map((i) => i.label)];
      const objectLabel = OBJECT_KINDS.find((o) => o.kind === kind)?.label ?? kind;

      // Whether it really landed decides what the next screen is allowed to
      // promise. A full quota or private browsing is nobody's fault, but
      // pointing a child at a gallery that doesn't have their picture in it is
      // a worse outcome than saying so.
      const { saved: inGallery } = addPhoto(profileId, {
        dataUrl: photo,
        object: kind,
        objectLabel,
        color,
        words,
      });

      setSaved({ dataUrl: photo, inGallery });

      downloadImage(photo, `${childName.replace(/\s+/g, '-').toLowerCase()}-${kind}.jpg`);
    } finally {
      setIsSaving(false);
    }
  }, [childName, kind, color, favourite, customItems, profileId, isSaving]);

  /**
   * Escape dismisses the congratulations card, not the studio underneath it.
   *
   * The gallery handles its own Escape, so this stays out of the way while it
   * is open - otherwise one press would close both and dump the child back on
   * the studio with no idea what happened.
   */
  useEffect(() => {
    if (!saved || showGallery) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSaved(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saved, showGallery]);

  return (
    <div className="fixed inset-0 z-50 bg-[#2B2A32]/60 flex items-center justify-center p-2 md:p-6">
      <div className="font-display w-full max-w-[900px] h-full max-h-[94vh] bg-[#FFFDF3] rounded-[24px] shadow-[0_20px_50px_rgba(0,0,0,.25)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-base md:text-xl font-bold text-[#2B2A32] truncate">
              {childName}'s sticker studio
            </h2>
            <p className="text-[13px] text-[#9A94A2] truncate">{hint}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex-shrink-0 w-9 h-9 rounded-full border border-black/10 grid place-items-center text-[#6B6675] hover:bg-black/[.04] transition active:scale-95"
          >
            ✕
          </button>
        </div>

        {/* The character, out in the open air.
            Clouds sit down the sides and stay out of the middle third, so
            nothing ever drifts behind the character's face or competes with a
            sticker being aimed. They are CSS, not geometry: the WebGL canvas is
            transparent and this shows through, which costs one composited layer
            instead of more meshes in the scene.

            This is the one loud thing left on the screen, and deliberately so -
            it is the picture the child is making. The controls underneath went
            quiet precisely so this could stay bright. */}
        <div className="flex-1 min-h-0 relative overflow-hidden" style={{ background: SKY_CSS }}>
          {CLOUDS.map((spec, i) => (
            <Cloud key={i} spec={spec} />
          ))}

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

        {/* Everything the child touches, in one quiet panel.
            Rows here wrap rather than scroll. `overflow-x-auto` on a short row
            is a trap: it clips vertically too, which is what was shaving the
            top off the selected colour swatch's ring and cropping the sticker
            tiles. Nothing in these rows is long enough to need scrolling, so
            the overflow comes off entirely (see CLAUDE.md rule 5). */}
        <div className="px-4 md:px-5 pt-3.5 pb-3 md:pb-4 flex flex-col gap-3 border-t border-black/[.06]">
          {/* Asked once, and only while there is still a choice to make. Once
              a word is picked the whole row disappears rather than staying on
              as a settings panel - it was a question, and it's been answered. */}
          {!favourite && sessionWords.length > 0 && (
            <div>
              <p className="text-[12px] text-[#9A94A2] mb-2">
                Which word are you proudest of today?
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {sessionWords.slice(0, 8).map((word) => (
                  <button
                    key={word}
                    onClick={() => chooseFavourite(word)}
                    className="px-3 py-1.5 rounded-full border border-black/10 text-[13px] font-semibold text-[#4A4652] hover:border-[#2B2A32]/40 hover:bg-black/[.02] transition active:scale-95"
                  >
                    {word}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Sticker tray + the field for adding another word, on one line.
              The tiles are a fixed square with the image constrained inside a
              padded box - the artwork used to be sized against the tile's own
              border box and bled over the corners. */}
          <div className="flex flex-wrap items-center gap-2">
            {palette.map((item) => (
              <button
                key={item.id}
                onPointerDown={(e) => onTrayPointerDown(e, item)}
                onPointerMove={onTrayPointerMove}
                onPointerUp={onTrayPointerUp}
                title={`Drag ${item.label} onto the object`}
                className="flex-shrink-0 w-[60px] h-[60px] rounded-xl bg-white border border-black/10 overflow-hidden p-2 hover:border-[#2B2A32]/30 transition active:scale-95"
                style={{ touchAction: 'none', cursor: 'grab' }}
              >
                <img
                  src={item.dataUrl}
                  alt={item.label}
                  draggable={false}
                  className="w-full h-full object-contain pointer-events-none"
                />
              </button>
            ))}

            <div className="flex items-center gap-2 flex-1 min-w-[180px]">
              <input
                value={wordInput}
                onChange={(e) => setWordInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') addWord();
                }}
                maxLength={16}
                placeholder="Add a word…"
                className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-white border border-black/10 text-[13px] font-semibold text-[#2B2A32] placeholder:text-[#B8B2C0] focus:outline-none focus:border-[#2B2A32]/40"
              />
              <button
                onClick={addWord}
                disabled={!wordInput.trim()}
                className="flex-shrink-0 px-3.5 py-2 rounded-full border border-black/10 text-[13px] font-semibold text-[#4A4652] transition hover:bg-black/[.03] active:scale-95 disabled:opacity-30"
              >
                Add
              </button>
            </div>
          </div>

          {/* Colours. The selected ring sits *inside* the swatch as a white
              gap plus a thin dark edge, so the indicator can never be clipped
              by the row and never nudges its neighbours along. */}
          <div className="flex flex-wrap items-center gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => pickColor(c)}
                aria-label={`Colour ${c}`}
                aria-pressed={color === c}
                className="flex-shrink-0 w-7 h-7 rounded-full transition active:scale-90"
                style={{
                  background: c,
                  boxShadow:
                    color === c
                      ? 'inset 0 0 0 2px #FFFDF3, 0 0 0 2px #2B2A32'
                      : 'inset 0 0 0 1px rgba(0,0,0,.12)',
                }}
              />
            ))}
          </div>

          {/* Objects. Six of these never fitted on one row on a phone - the
              last label wrapped inside its own chip. A grid gives every chip
              the same width and lets the row break cleanly instead. */}
          <div className="grid grid-cols-3 md:grid-cols-6 gap-1.5">
            {OBJECT_KINDS.map((o) => (
              <button
                key={o.kind}
                onClick={() => pickObject(o.kind)}
                aria-pressed={kind === o.kind}
                className={`px-2 py-2 rounded-xl text-[13px] font-semibold border transition active:scale-95 ${
                  kind === o.kind
                    ? 'bg-[#2B2A32] border-[#2B2A32] text-white'
                    : 'bg-white border-black/10 text-[#6B6675] hover:border-[#2B2A32]/30'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <button
              onClick={handleUndo}
              disabled={count === 0}
              className="px-4 py-2 rounded-full border border-black/10 text-[13px] font-semibold text-[#6B6675] transition hover:bg-black/[.03] active:scale-95 disabled:opacity-35 disabled:active:scale-100"
            >
              Undo
            </button>
            <span className="text-[13px] text-[#9A94A2] flex-1 text-center">
              {count === 0 ? 'Nothing on yet' : `${count} on there`}
            </span>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="px-5 py-2 rounded-full bg-[#F5851F] text-white text-[13px] font-bold transition hover:bg-[#e0761a] active:scale-95 disabled:opacity-60"
            >
              {isSaving ? 'Saving…' : 'Save photo'}
            </button>
          </div>
        </div>
      </div>

      {/* The moment it's saved.
          A file quietly appearing in a downloads folder is not a reward, and
          it is invisible to the person who earned it. This says the thing out
          loud, by name, and shows them the actual picture - then points at
          where it now lives, so the gallery is something they are shown once
          rather than a screen they have to discover. */}
      {saved && !showGallery && (
        <div className="fixed inset-0 z-[65] bg-[#2B2A32]/80 flex items-center justify-center p-4">
          <div className="font-display w-full max-w-[420px] bg-[#FFFDF3] rounded-[24px] p-6 text-center shadow-[0_20px_50px_rgba(0,0,0,.35)]">
            <div className="text-4xl mb-3" aria-hidden="true">
              🎉
            </div>
            <h3 className="text-xl md:text-2xl font-bold text-[#2B2A32] leading-tight">
              Hey {childName}, congratulations!
            </h3>
            <p className="text-sm text-[#8A8594] mt-1.5">
              {saved.inGallery
                ? 'You made this. It’s in your gallery now.'
                : 'You made this. The photo has been saved to this device.'}
            </p>

            <img
              src={saved.dataUrl}
              alt="The picture you just made"
              className="mt-4 w-full rounded-2xl border border-black/10"
            />

            <div className="mt-5 flex flex-col gap-2">
              {saved.inGallery && (
                <button
                  onClick={() => setShowGallery(true)}
                  className="w-full py-2.5 rounded-full bg-[#F5851F] text-white text-sm font-bold transition hover:bg-[#e0761a] active:scale-95"
                >
                  See my gallery
                </button>
              )}
              <button
                onClick={() => setSaved(null)}
                className={`w-full py-2.5 rounded-full text-sm transition active:scale-95 ${
                  saved.inGallery
                    ? 'border border-black/10 font-semibold text-[#4A4652] hover:bg-black/[.03]'
                    : 'bg-[#F5851F] text-white font-bold hover:bg-[#e0761a]'
                }`}
              >
                Keep playing
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Opened in place rather than routed to: the studio sits inside a live
          session, and navigating to /gallery from here would tear that session
          down just to look at a picture. */}
      {showGallery && (
        <Gallery
          profileId={profileId}
          childName={childName}
          overlay
          onClose={() => {
            setShowGallery(false);
            setSaved(null);
          }}
        />
      )}

      {/* The sticker following the finger. Fixed and non-interactive so it
          never eats the pointer events that are driving the drag. */}
      {drag && (
        <img
          src={drag.item.dataUrl}
          alt=""
          className="fixed pointer-events-none z-[60] w-24 h-24 object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,.22)]"
          style={{ left: drag.x - 48, top: drag.y - 48 }}
        />
      )}
    </div>
  );
}
