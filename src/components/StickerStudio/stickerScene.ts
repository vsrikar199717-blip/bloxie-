import * as THREE from 'three';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * ─── STYLE ───────────────────────────────────────────────────────────────────
 * Every look-and-feel number lives here. Tune the toy, don't hunt the file.
 */
export const STYLE = {
  /** The clay matcap. Values are 0–1 unless noted. */
  matcap: {
    /**
     * Base body tone. Lower = deeper clay, higher = chalkier.
     *
     * These sit well below 1 on purpose. The matcap is *multiplied* by the
     * child's colour, and the default body is bone white - so a matcap that
     * peaks near white produces a white object with no shading at all, which
     * bloom then turns into a glowing blob. The shading has to live in the
     * texture's range, not at the top of it.
     */
    shade: 0.76,
    /** Broad soft highlight, up and to the left. */
    highlight: 1.0,
    highlightSize: 0.68,
    /** Tight specular dot. 0 kills it - matte plasticine. */
    gloss: 0.45,
    glossSize: 0.14,
    /**
     * Back rim, baked in so it costs no light. Keep the width tight: a wide
     * band doesn't read as a rim, it just erases the dark edge that gives the
     * object its silhouette.
     */
    rim: 0.55,
    rimWidth: 0.16,
    /** Warmth of the lit side, as a hue tint. 0 = neutral grey. */
    warmth: 0.08,
    /**
     * The darkest the character ever gets, at the edge facing away.
     *
     * Kept high. Physically it should fall much further, but a toy for a
     * five-year-old that is half in shadow reads as gloomy rather than as
     * well-lit - the shading is here to give the shape volume, not to be
     * accurate. Raise it further to flatten them into stickers; drop it below
     * about 0.3 and they start looking like they are lit from a dungeon.
     */
    ambient: 0.56,
  },

  /**
   * Two surfaces for the whole cast, not one per character.
   *
   * `soft` is the clay every body is moulded from; `shiny` is for eyes, noses
   * and anything that should look wet. Two textures generated once beats a
   * texture per character - the difference between characters comes from their
   * silhouette and their colour, which is where it should come from.
   */
  finish: {
    soft: { gloss: 0.32, rim: 1.0 },
    shiny: { gloss: 1.0, rim: 1.15 },
  },

  /**
   * Ground shadow, off.
   *
   * The characters hover in an open sky with nothing under them, so a dark
   * patch below was reading as a stain rather than as contact - and it was the
   * single darkest thing on a screen meant to feel bright. Kept behind a flag
   * rather than deleted: the moment anything stands on a surface it will be
   * wanted back.
   */
  shadow: { enabled: false, size: 3.9, opacity: 0.5, blur: 0.58 },

  /**
   * Soft halo behind the character so it lifts off the background.
   *
   * Restrained now that the backdrop is a bright sky: additive light over pale
   * blue mostly just fogs it. The halo earns its keep against the darker top of
   * the gradient and around the shoulders, not as an all-over bloom.
   */
  glow: { size: 4.6, opacity: 0.26, color: '#FFD9A0' },

  /** Idle float. Slow and small - "alive", not "look at me". */
  bob: { height: 0.16, periodMs: 4200 },

  /**
   * The body fill: a gradient that slides slowly around the character.
   *
   * A single flat colour is what made these read as "default 3D asset" more
   * than anything else - real toys are moulded, printed and worn, never one
   * uniform value. The gradient is built from the chosen swatch rather than
   * from a fixed palette, so the picker still means something: it sets the hue
   * and this varies the lightness around it.
   *
   * `speed` is texture-widths per second. Keep it slow: this should be noticed
   * on the second look, not the first.
   */
  fill: {
    enabled: true,
    speed: 0.045,
    /**
     * How far the band swings either side of the base colour. 0 = flat.
     * Biased so it mostly brightens: swinging equally in both directions put a
     * dark band across the belly, which is the last thing this needed.
     */
    spread: 0.16,
    /** Pushes the whole band up, so the sweep lightens rather than shadows. */
    lift: 0.06,
    /** Bands around the body. More = stripier, fewer = a soft sweep. */
    repeat: 2,
  },

  /** Squash-and-stretch when a sticker lands. */
  bounce: { amount: 0.17, durationMs: 620, wobbles: 2.4 },

  /** Sparkles on a successful drop. */
  sparkle: { count: 16, lifeMs: 620, speed: 1.5, size: 0.16, color: '#FFE8A3' },

  /** Post-processing. Set enabled:false for the plain render. */
  post: {
    enabled: true,
    /**
     * Threshold sits high deliberately. The toy body is a broad pale surface,
     * so a low threshold blooms the whole object rather than its hot spots and
     * the shape dissolves. Only the specular dot and the rim should cross it.
     */
    bloomStrength: 0.26,
    bloomRadius: 0.6,
    bloomThreshold: 0.88,
    /** Warm grade: >1 lifts, <1 cuts. */
    grade: { r: 1.045, g: 1.005, b: 0.965 },
    saturation: 1.06,
    /** Barely there. A dark ring round the edge of a children's screen reads
     *  as gloom, not as focus. */
    vignette: 0.1,
  },
};

/**
 * Mid-range phones render this at a fraction of a laptop's speed, and bloom is
 * the single most expensive thing here. Rather than ask the child's device to
 * cope, the passes are simply skipped on machines that look constrained. The
 * scene is designed to hold up without them - the rim and the shadow are baked
 * into the matcap and a quad, not into the post chain.
 */
function wantsPost(): boolean {
  if (!STYLE.post.enabled) return false;
  const cores = navigator.hardwareConcurrency ?? 4;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  if (coarse && cores <= 4) return false;
  return true;
}

/**
 * The 3D half of the sticker studio, kept out of React.
 *
 * Three.js owns a mutable scene graph and a render loop; React wants to own
 * state and re-render. Trying to make components the source of truth for a
 * scene means rebuilding meshes on every render, so the scene lives here as a
 * plain object with an imperative API and the component just drives it.
 *
 * What makes these read as characters rather than geometry lessons is mostly
 * not the shapes - every one of them is spheres, boxes and cylinders. It is
 * proportion (big head, small feet, eyes set low and wide), a hand-painted clay
 * matcap instead of physically-based shading, a catchlight in every eye, and
 * enough movement that they look like they are waiting for you.
 */

export type ObjectKind = 'blob' | 'alien' | 'robot' | 'mermaid' | 'kid' | 'pixel';

export const OBJECT_KINDS: { kind: ObjectKind; label: string; emoji: string }[] = [
  { kind: 'blob', label: 'Blob', emoji: '🫠' },
  { kind: 'alien', label: 'Alien', emoji: '👽' },
  { kind: 'robot', label: 'Robot', emoji: '🤖' },
  { kind: 'mermaid', label: 'Mermaid', emoji: '🧜' },
  { kind: 'kid', label: 'Kid', emoji: '🧒' },
  { kind: 'pixel', label: 'Pixel Pal', emoji: '🟧' },
];

/** The floor the shadow sits on. Just below the lowest foot, fin and wheel. */
const GROUND_Y = -1.45;

/** Frog green. Must match COLORS[0] in StickerStudio, or the selected swatch
 *  disagrees with what is on screen the moment the studio opens. */
const DEFAULT_BODY = '#7CC36B';

/**
 * Sticker width in world units.
 *
 * Characters are around one unit across the chest, so this is narrower than the
 * objects it replaced - a sticker sized for the side of a mug wraps most of the
 * way round a blob and stops being readable.
 */
const STICKER_WIDTH = 0.8;

export interface StickerScene {
  setObject(kind: ObjectKind): void;
  /** Recolour the object itself, keeping its surface finish. */
  setColor(hex: string): void;
  /** Make an image available to place. Safe to call again with the same id. */
  registerSticker(id: string, image: HTMLImageElement): void;
  /** Orbit the camera. Deltas are in screen pixels. */
  rotate(dx: number, dy: number): void;
  /**
   * Drop a registered sticker at a pointer position given in CSS pixels
   * relative to the canvas. Returns false when the point missed the object, so
   * the caller can tell "missed" apart from "placed".
   */
  placeSticker(id: string, x: number, y: number): boolean;
  undo(): void;
  clear(): void;
  stickerCount(): number;
  /** PNG data URL of the current view, for download. */
  snapshot(): string;
  resize(): void;
  dispose(): void;
}

/**
 * A soft clay matcap, painted in a canvas.
 *
 * A matcap is a picture of a sphere already lit. The shader looks up the pixel
 * matching the surface normal in view space and uses it directly - no lights,
 * no environment map, no PMREM prepass, one texture fetch per pixel. That is
 * why this is the highest-impact change for a phone: the previous setup ran
 * image-based lighting from a generated room plus a directional light, and all
 * of it is now baked into a 256px image drawn once at startup.
 *
 * It is also the reason the objects read as *toys*. Physically-based shading
 * describes real materials honestly, and honest is exactly what a plastic
 * cartoon mug should not look like. Painting the light by hand gives the fat
 * highlight, the warm bounce and the rim of a hand-modelled clay figure.
 *
 * Kept near-greyscale on purpose: MeshMatcapMaterial multiplies this by the
 * child's chosen colour, so a strongly tinted matcap would fight their pick.
 */
function clayMatcap(finish: { gloss: number; rim: number }): THREE.CanvasTexture {
  const M = STYLE.matcap;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d')!;
  const R = S / 2;

  const warm = (v: number, w: number) => {
    // Lit areas drift warm, shadowed areas drift cool - the cheapest way to
    // make flat shading feel like it happened in a room.
    const r = Math.min(1, v * (1 + M.warmth * w));
    const b = Math.min(1, v * (1 - M.warmth * w));
    return `rgb(${(r * 255) | 0}, ${(v * 255) | 0}, ${(b * 255) | 0})`;
  };

  // Base sphere: darkest at the lower-right (away from the key), lifting toward
  // the upper-left.
  const base = g.createRadialGradient(R * 0.62, R * 0.58, R * 0.1, R, R, R);
  base.addColorStop(0, warm(M.highlight, 1));
  base.addColorStop(M.highlightSize, warm(M.shade, 0.5));
  base.addColorStop(1, warm(M.ambient, -0.6));
  g.beginPath();
  g.arc(R, R, R, 0, Math.PI * 2);
  g.fillStyle = base;
  g.fill();

  // Bounce light from below: the surface the toy is sitting on, throwing a
  // little warmth back up under its belly.
  const bounce = g.createRadialGradient(R * 1.18, R * 1.5, R * 0.05, R * 1.1, R * 1.45, R * 0.95);
  bounce.addColorStop(0, 'rgba(255, 226, 190, 0.26)');
  bounce.addColorStop(1, 'rgba(255, 226, 190, 0)');
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  g.arc(R, R, R, 0, Math.PI * 2);
  g.fillStyle = bounce;
  g.fill();

  // Rim: a bright band hugging the silhouette. In view space the edge of the
  // matcap disc *is* the silhouette, so a ring here becomes a back light on
  // every object automatically, whichever way it is turned.
  const rimStrength = M.rim * finish.rim;
  if (rimStrength > 0) {
    const rim = g.createRadialGradient(R, R, R * (1 - M.rimWidth), R, R, R);
    rim.addColorStop(0, 'rgba(255,255,255,0)');
    rim.addColorStop(0.72, `rgba(255, 244, 224, ${rimStrength * 0.35})`);
    rim.addColorStop(1, `rgba(255, 252, 242, ${rimStrength})`);
    g.beginPath();
    g.arc(R, R, R, 0, Math.PI * 2);
    g.fillStyle = rim;
    g.fill();
  }

  // Specular dot - the wet look on a glazed mug, nearly absent on cardboard.
  const gloss = M.gloss * finish.gloss;
  if (gloss > 0) {
    const spec = g.createRadialGradient(R * 0.58, R * 0.5, 0, R * 0.58, R * 0.5, R * M.glossSize);
    spec.addColorStop(0, `rgba(255,255,255,${gloss})`);
    spec.addColorStop(1, 'rgba(255,255,255,0)');
    g.beginPath();
    g.arc(R, R, R, 0, Math.PI * 2);
    g.fillStyle = spec;
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


interface RegisteredSticker {
  image: HTMLImageElement;
  texture: THREE.Texture;
  material: THREE.MeshBasicMaterial;
}

export function createStickerScene(canvas: HTMLCanvasElement): StickerScene {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    // Required for snapshot(): without it the drawing buffer is cleared after
    // compositing and toDataURL returns an empty image.
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  /**
   * Neutral rather than ACES filmic.
   *
   * ACES is built for film and desaturates saturated colour hard on its way to
   * white - it turned a child's bright dragon into pastel. Neutral keeps hues
   * where they were put while still rolling highlights off gently, which is
   * what you want when the artwork is the point.
   */
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);

  /**
   * No lights, and no environment map.
   *
   * Everything the surface needs is painted into the matcap, which means this
   * scene has zero light uniforms to evaluate and no PMREM prepass at startup.
   * On a mid-range phone that is the difference between the studio opening
   * instantly and the first frame arriving late enough to look broken.
   */
  const matcaps = {
    soft: clayMatcap(STYLE.finish.soft),
    shiny: clayMatcap(STYLE.finish.shiny),
  };

  /**
   * The moving fill, as a repeating 1D gradient.
   *
   * One texture, shared by every body part, scrolled by nudging `offset.x` each
   * frame - so the animation costs a single uniform update rather than any
   * per-vertex or per-pixel work. It multiplies with the matcap, so the clay
   * shading survives underneath.
   *
   * The strip is seamless by construction: it starts and ends on the same
   * value, so the wrap point never shows as a hard edge sliding past.
   */
  const fillCanvas = document.createElement('canvas');
  fillCanvas.width = 256;
  fillCanvas.height = 1;
  const fillTexture = new THREE.CanvasTexture(fillCanvas);
  fillTexture.colorSpace = THREE.SRGBColorSpace;
  fillTexture.wrapS = THREE.RepeatWrapping;
  fillTexture.wrapT = THREE.RepeatWrapping;
  fillTexture.repeat.set(STYLE.fill.repeat, 1);

  function paintFill(hex: string) {
    const g = fillCanvas.getContext('2d')!;
    const base = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);

    const at = (t: number) =>
      new THREE.Color()
        .setHSL(
          // A slight hue drift as well as lightness: pure lightness banding
          // reads as a shadow, a little hue shift reads as a material.
          (hsl.h + Math.sin(t * Math.PI * 2) * 0.03 + 1) % 1,
          THREE.MathUtils.clamp(hsl.s * (1 + Math.cos(t * Math.PI * 2) * 0.12), 0, 1),
          THREE.MathUtils.clamp(
            hsl.l + STYLE.fill.lift + Math.sin(t * Math.PI * 2) * STYLE.fill.spread * 0.5,
            0.2,
            0.95,
          ),
        )
        .getStyle();

    const grad = g.createLinearGradient(0, 0, fillCanvas.width, 0);
    for (let i = 0; i <= 8; i++) grad.addColorStop(i / 8, at(i / 8));
    g.fillStyle = grad;
    g.fillRect(0, 0, fillCanvas.width, 1);
    fillTexture.needsUpdate = true;
  }
  paintFill(DEFAULT_BODY);

  /**
   * A warm halo sitting behind the object.
   *
   * The rim baked into the matcap lights the object's own edge; this lights the
   * air behind it, which is what actually separates the toy from the background
   * on a pale panel. It's a single additive sprite, always facing the camera -
   * far cheaper than the back light it imitates.
   */
  function radialTexture(inner: string, outer: string, stops = 0.55): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(stops, outer);
    grad.addColorStop(1, outer.replace(/[\d.]+\)$/, '0)'));
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }

  const glowMap = radialTexture(
    `rgba(255, 217, 160, ${STYLE.glow.opacity})`,
    `rgba(255, 200, 130, ${STYLE.glow.opacity * 0.28})`,
    0.42,
  );
  const backGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowMap,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  backGlow.scale.setScalar(STYLE.glow.size);
  backGlow.renderOrder = -1;
  scene.add(backGlow);

  /**
   * A painted blob shadow rather than a real shadow map.
   *
   * The object floats, so there is no contact to render - a projected shadow
   * would just look like a mistake. A soft ellipse that shrinks and fades as
   * the object rises is what actually sells "hovering", and it costs one
   * transparent quad instead of a shadow pass every frame.
   */
  function blobTexture(): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    // The blur control moves where the shadow stops being solid: a low value
    // gives a tight dark contact patch, a high one a wide soft cloud.
    grad.addColorStop(0, `rgba(92, 66, 38, ${STYLE.shadow.opacity})`);
    grad.addColorStop(STYLE.shadow.blur, `rgba(92, 66, 38, ${STYLE.shadow.opacity * 0.3})`);
    grad.addColorStop(1, 'rgba(92, 66, 38, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }

  const blobMap = blobTexture();
  const shadowBlob = new THREE.Mesh(
    new THREE.PlaneGeometry(STYLE.shadow.size, STYLE.shadow.size),
    new THREE.MeshBasicMaterial({
      map: blobMap,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  shadowBlob.rotation.x = -Math.PI / 2;
  shadowBlob.position.y = GROUND_Y;
  shadowBlob.visible = STYLE.shadow.enabled;
  if (STYLE.shadow.enabled) scene.add(shadowBlob);

  // --- Camera orbit ----------------------------------------------------------
  /**
   * The camera moves; the object never does.
   *
   * Decal geometry is baked in world space at the moment it's created, so a
   * decal does not follow its host mesh if that mesh is later rotated. Orbiting
   * the camera instead keeps the world fixed, which means stickers stay welded
   * exactly where they were put no matter how much the object gets spun.
   */
  const orbit = { theta: 0.5, phi: 1.35, radius: 7.5 };
  const target = new THREE.Vector3(0, -0.1, 0);

  function applyCamera() {
    const { theta, phi, radius } = orbit;
    camera.position.set(
      target.x + radius * Math.sin(phi) * Math.sin(theta),
      target.y + radius * Math.cos(phi),
      target.z + radius * Math.sin(phi) * Math.cos(theta),
    );
    camera.lookAt(target);
  }

  function rotate(dx: number, dy: number) {
    orbit.theta -= dx * 0.008;
    // Clamped short of the poles: at exactly vertical the up-vector flips and
    // the object appears to spin on its own, which is disorienting when a child
    // is trying to aim. The lower bound also keeps it above the ground plane.
    orbit.phi = THREE.MathUtils.clamp(orbit.phi - dy * 0.008, 0.35, 1.62);
    applyCamera();
  }

  // --- The object ------------------------------------------------------------
  /**
   * Everything that hovers: the object, its trimmings, and every sticker on it.
   *
   * Stickers have to be in here too. Decal geometry is baked in world space, so
   * a decal left in the scene root would stay behind while the object bobbed
   * away from underneath it.
   */
  const floatGroup = new THREE.Group();
  scene.add(floatGroup);

  /**
   * The surfaces a sticker can land on - the big ones: torso, head, shell.
   *
   * Not everything is a target. Eyes, antennae and fingers are too small and
   * too curved to take a sticker legibly, and a child aiming at a character's
   * chest should not have a word snap onto its pupil because the ray clipped an
   * eyeball on the way past. The rest of the body is still drawn, just not hit.
   */
  let stickerTargets: THREE.Mesh[] = [];
  /** Everything currently in the character, for teardown. */
  let parts: THREE.Mesh[] = [];
  /** Body materials that follow the child's colour pick. Accents keep theirs. */
  let tinted: THREE.MeshMatcapMaterial[] = [];
  let bodyColor = DEFAULT_BODY;
  /** Mid-height of the current character, so the halo sits on its middle. */
  let centre = 0;

  /**
   * The cast is assembled from spheres, boxes and cylinders - nothing else.
   *
   * There are no models to load and no rigs to author: a character is a dozen
   * primitives stacked in the right places, which is why six of them cost
   * roughly nothing and a seventh is twenty lines. What sells them is not
   * geometry but proportion - big head, small feet, eyes low and wide - plus
   * the clay matcap and a fat highlight in every eye.
   */
  interface Built {
    /** Every mesh in the character. */
    parts: THREE.Mesh[];
    /** The subset a sticker may land on. */
    targets: THREE.Mesh[];
    /** Materials that follow the child's colour pick. */
    tinted: THREE.MeshMatcapMaterial[];
    /** Visual middle, for seating the halo. */
    centre: number;
  }

  /** Fixed accents. These never take the child's colour - they'd stop reading. */
  const ACCENT = {
    skin: '#F2C39C',
    hair: '#7A4A2C',
    teal: '#3FC7C0',
    pink: '#F39AC2',
    steel: '#9FB3C4',
    denim: '#6FB7E8',
    red: '#FF5A5A',
  };

  /**
   * `moving` marks the parts that carry the sliding gradient.
   *
   * Only the main body does. Putting it on hair, skin and tail fins as well
   * turned the whole character into a lava lamp - the effect works because most
   * of the model stays still while one large surface breathes.
   */
  function clayMat(hex: string, shiny = false, moving = false) {
    const m = new THREE.MeshMatcapMaterial({
      matcap: shiny ? matcaps.shiny : matcaps.soft,
      color: new THREE.Color(hex),
    });
    if (moving && STYLE.fill.enabled) {
      m.map = fillTexture;
      // The map already carries the colour, so the tint would double it.
      m.color.set('#FFFFFF');
    }
    return m;
  }

  function build(kind: ObjectKind): Built {
    const parts: THREE.Mesh[] = [];
    const targets: THREE.Mesh[] = [];
    const tinted: THREE.MeshMatcapMaterial[] = [];

    /** The character's main colour - this is what the swatches drive. */
    const skin = clayMat(bodyColor, false, true);
    tinted.push(skin);

    const add = (m: THREE.Mesh, isTarget = false) => {
      parts.push(m);
      if (isTarget) targets.push(m);
      return m;
    };
    const sphere = (r: number, mat: THREE.Material) =>
      new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), mat);
    const cube = (w: number, h: number, d: number, mat: THREE.Material) =>
      new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(w, h, d) * 0.16), mat);
    const tube = (a: number, b: number, h: number, mat: THREE.Material) =>
      new THREE.Mesh(new THREE.CylinderGeometry(a, b, h, 24), mat);

    /**
     * Eyes, and the reason any of these read as alive.
     *
     * The whole eye is dark, with a large offset catchlight and two smaller
     * sparks - not a white ball with a pupil in it. That inversion is most of
     * the difference between "cartoon character" and "doll": a big dark iris
     * gives the wide-eyed look children read as friendly, and it stays legible
     * at a glance where a small pupil disappears.
     *
     * Big, too. Eye size is the single strongest cue for how young and how
     * harmless something looks, and these are deliberately past what a real
     * skull would allow.
     *
     * Unlit basic materials, so the dark stays dark and the sparks stay white
     * whatever colour body they end up on, and no shading can dull them.
     */
    const eyes = (y: number, z: number, spread: number, size: number) => {
      const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const dark = new THREE.MeshBasicMaterial({ color: 0x1F1E24 });
      for (const s of [-1, 1]) {
        const e = sphere(size, dark);
        e.position.set(s * spread, y, z);
        // Slightly flattened so it sits into the face rather than bulging off
        // it like a bolted-on ball.
        e.scale.z = 0.72;

        // The big catchlight, low and inboard. Both eyes carry it in the same
        // place: mirroring it makes them read as looking in two directions.
        const glint = sphere(size * 0.42, white);
        glint.position.set(s * spread - size * 0.26, y - size * 0.2, z + size * 0.5);

        // Two sparks, upper outer. Odd sizes, never a matched pair.
        const spark = sphere(size * 0.19, white);
        spark.position.set(s * spread + size * 0.34, y + size * 0.36, z + size * 0.46);
        const speck = sphere(size * 0.11, white);
        speck.position.set(s * spread + size * 0.12, y + size * 0.56, z + size * 0.5);

        add(e);
        add(glint);
        add(spark);
        add(speck);
      }
    };

    switch (kind) {
      case 'blob': {
        const b = sphere(1, skin);
        b.scale.set(1, 0.92, 0.92);
        add(b, true);
        for (const s of [-1, 1]) {
          const f = sphere(0.28, skin);
          f.position.set(s * 0.45, -0.92, 0.35);
          add(f);
        }
        const stalk = tube(0.05, 0.05, 0.5, skin);
        stalk.position.y = 1.15;
        add(stalk);
        const bulb = sphere(0.14, clayMat(ACCENT.pink, true));
        bulb.position.y = 1.42;
        add(bulb);
        eyes(0.3, 0.84, 0.34, 0.32);
        return { parts, targets, tinted, centre: 0 };
      }

      case 'alien': {
        const h = sphere(0.82, skin);
        h.position.y = 0.72;
        h.scale.set(1, 0.92, 0.92);
        add(h, true);
        const b = sphere(0.62, skin);
        b.position.y = -0.35;
        b.scale.set(1, 1.05, 1);
        add(b, true);
        for (const s of [-1, 1]) {
          const a = tube(0.04, 0.04, 0.4, skin);
          a.position.set(s * 0.3, 1.35, 0);
          a.rotation.z = s * 0.3;
          add(a);
          const t = sphere(0.1, clayMat(ACCENT.pink, true));
          t.position.set(s * 0.42, 1.55, 0);
          add(t);
        }
        eyes(0.78, 0.68, 0.31, 0.36);
        return { parts, targets, tinted, centre: 0.15 };
      }

      case 'robot': {
        const steel = clayMat(ACCENT.steel);
        const h = cube(0.95, 0.82, 0.8, steel);
        h.position.y = 0.78;
        add(h, true);
        const stalk = tube(0.04, 0.04, 0.35, steel);
        stalk.position.y = 1.4;
        add(stalk);
        const lamp = sphere(0.11, clayMat(ACCENT.red, true));
        lamp.position.y = 1.6;
        add(lamp);
        const b = cube(1.15, 1.05, 0.72, skin);
        b.position.y = -0.25;
        add(b, true);
        for (const s of [-1, 1]) {
          const a = tube(0.11, 0.11, 0.7, steel);
          a.position.set(s * 0.78, -0.2, 0);
          a.rotation.z = 0.15 * s;
          add(a);
          const hand = sphere(0.16, steel);
          hand.position.set(s * 0.85, -0.55, 0);
          add(hand);
        }
        eyes(0.8, 0.42, 0.27, 0.28);
        return { parts, targets, tinted, centre: 0.1 };
      }

      case 'mermaid': {
        const tail = clayMat(ACCENT.teal);
        const hair = sphere(0.62, clayMat(ACCENT.pink));
        hair.position.y = 0.95;
        add(hair);
        const face = sphere(0.52, clayMat(ACCENT.skin));
        face.position.set(0, 0.92, 0.18);
        add(face);
        const torso = sphere(0.46, skin);
        torso.position.y = 0.28;
        torso.scale.set(1, 1.05, 0.85);
        add(torso, true);
        for (const s of [-1, 1]) {
          const sh = sphere(0.18, tail);
          sh.position.set(s * 0.2, 0.32, 0.34);
          sh.scale.z = 0.6;
          add(sh);
        }
        const fin = tube(0.42, 0.06, 1.3, tail);
        fin.position.y = -0.6;
        add(fin, true);
        for (const s of [-1, 1]) {
          const fl = sphere(0.32, tail);
          fl.position.set(s * 0.28, -1.3, 0);
          fl.scale.set(1, 0.5, 0.35);
          fl.rotation.z = s * 0.5;
          add(fl);
        }
        eyes(0.95, 0.58, 0.22, 0.23);
        return { parts, targets, tinted, centre: 0.1 };
      }

      case 'kid': {
        const head = sphere(0.6, clayMat(ACCENT.skin));
        head.position.y = 0.82;
        add(head);
        const hair = sphere(0.63, clayMat(ACCENT.hair));
        hair.position.y = 1.02;
        hair.scale.set(1, 0.55, 1);
        add(hair);
        const body = sphere(0.55, skin);
        body.position.y = -0.1;
        body.scale.set(1, 1.2, 0.8);
        add(body, true);
        for (const s of [-1, 1]) {
          const a = tube(0.09, 0.09, 0.6, skin);
          a.position.set(s * 0.52, -0.1, 0);
          a.rotation.z = s * 0.25;
          add(a);
          const l = tube(0.11, 0.11, 0.55, clayMat(ACCENT.denim));
          l.position.set(s * 0.22, -0.9, 0);
          add(l);
        }
        eyes(0.82, 0.48, 0.23, 0.24);
        return { parts, targets, tinted, centre: 0 };
      }

      case 'pixel': {
        /**
         * Deliberately hard-edged, and the only one that is.
         *
         * Everything else here is rounded clay, so a blocky character reads as
         * a different *material* rather than a lazier model - which is what
         * makes the voxel look land instead of looking like a mistake.
         */
        const box = (w: number, h: number, d: number, mat: THREE.Material) =>
          new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        const bod = box(1, 1.1, 0.7, skin);
        bod.position.y = -0.15;
        add(bod, true);
        const head = box(0.85, 0.8, 0.75, skin);
        head.position.y = 0.75;
        add(head, true);
        const dark = new THREE.MeshBasicMaterial({ color: 0x232323 });
        for (const s of [-1, 1]) {
          // Big square eyes with a single pixel of catchlight - the blocky
          // equivalent of the glint the others get, and the same reason: a
          // solid dark square on its own looks switched off.
          const e = box(0.3, 0.34, 0.1, dark);
          e.position.set(s * 0.22, 0.8, 0.4);
          add(e);
          const glint = box(0.1, 0.1, 0.06, new THREE.MeshBasicMaterial({ color: 0xffffff }));
          glint.position.set(s * 0.22 - 0.07, 0.87, 0.44);
          add(glint);
          const a = box(0.22, 0.6, 0.22, skin);
          a.position.set(s * 0.68, -0.1, 0);
          add(a);
          const l = box(0.28, 0.5, 0.28, clayMat(ACCENT.steel));
          l.position.set(s * 0.28, -0.9, 0);
          add(l);
        }
        const nub = box(0.18, 0.18, 0.18, clayMat(ACCENT.red, true));
        nub.position.set(0, 1.28, 0);
        add(nub);
        return { parts, targets, tinted, centre: 0.05 };
      }
    }
  }

  // --- Stickers --------------------------------------------------------------
  const registry = new Map<string, RegisteredSticker>();
  const decals: THREE.Mesh[] = [];

  function registerSticker(id: string, image: HTMLImageElement) {
    registry.get(id)?.texture.dispose();
    registry.get(id)?.material.dispose();

    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    // Stickers are viewed at a slant across a curved surface, which is exactly
    // the case bilinear filtering smears. Anisotropy keeps the edges of a face
    // or a letter readable when the object is turned away from the camera.
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    texture.needsUpdate = true;

    /**
     * Unlit, so the artwork is exactly the colour the child made it.
     *
     * This has to change with the matcap: a MeshStandardMaterial with no lights
     * and no environment in the scene renders black. Basic is also the right
     * answer artistically - a sticker is printed vinyl, not a shaded surface,
     * and every previous attempt at shading it (clearcoat, then emissive)
     * existed only to undo the washing-out that shading caused.
     */
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      toneMapped: false,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });

    registry.set(id, { image, texture, material });
  }

  function removeDecal(decal: THREE.Mesh) {
    floatGroup.remove(decal);
    decal.geometry.dispose();
  }

  function setObject(kind: ObjectKind) {
    // Tear the old character down completely. Materials are shared between
    // parts within a character, so they're collected before disposing to avoid
    // disposing the same one several times.
    const seen = new Set<THREE.Material>();
    parts.forEach((m) => {
      floatGroup.remove(m);
      m.geometry.dispose();
      const mat = m.material as THREE.Material;
      if (!seen.has(mat)) {
        seen.add(mat);
        mat.dispose();
      }
    });

    const built = build(kind);
    parts = built.parts;
    stickerTargets = built.targets;
    tinted = built.tinted;
    parts.forEach((m) => floatGroup.add(m));

    centre = built.centre;
    backGlow.position.y = centre;

    // Stickers are welded to the surface they were placed on, so they can't
    // survive a change of character. Swapping starts a clean one.
    decals.forEach(removeDecal);
    decals.length = 0;
  }

  // --- Juice -----------------------------------------------------------------
  /**
   * A one-off burst of sparks at the point a sticker lands.
   *
   * One Points object, allocated once and reused: a fresh particle system per
   * drop would churn buffers on exactly the frame that already has decal
   * geometry to build. Dead particles are parked far off-screen rather than
   * removed, so the draw call count never changes.
   */
  const sparkCount = STYLE.sparkle.count;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkVel = new Float32Array(sparkCount * 3);
  const sparkAlpha = new Float32Array(sparkCount);
  let sparkStart = -1;

  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('alphaAttr', new THREE.BufferAttribute(sparkAlpha, 1));

  const sparkMat = new THREE.PointsMaterial({
    size: STYLE.sparkle.size,
    map: radialTexture('rgba(255,255,255,1)', 'rgba(255,232,163,0.5)', 0.35),
    color: new THREE.Color(STYLE.sparkle.color),
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.visible = false;
  sparks.renderOrder = 10;
  scene.add(sparks);

  function burst(at: THREE.Vector3) {
    for (let i = 0; i < sparkCount; i++) {
      // Spread over a full sphere so it reads the same wherever it is hit.
      const a = Math.random() * Math.PI * 2;
      const z = Math.random() * 2 - 1;
      const r = Math.sqrt(1 - z * z);
      const speed = STYLE.sparkle.speed * (0.45 + Math.random() * 0.75);
      sparkPos[i * 3] = at.x;
      sparkPos[i * 3 + 1] = at.y;
      sparkPos[i * 3 + 2] = at.z;
      sparkVel[i * 3] = Math.cos(a) * r * speed;
      sparkVel[i * 3 + 1] = z * speed + 0.5; // biased upward, like a pop
      sparkVel[i * 3 + 2] = Math.sin(a) * r * speed;
    }
    sparkStart = performance.now();
    sparks.visible = true;
  }

  /**
   * Squash and stretch on landing.
   *
   * A decaying sine rather than a single pulse: real rubber overshoots and
   * settles, and one clean squash reads as a glitch. Volume is conserved -
   * as it flattens vertically it widens horizontally - which is the whole
   * trick that makes it feel physical rather than scaled.
   */
  let bounceStart = -1;

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const orienter = new THREE.Object3D();

  function placeSticker(id: string, x: number, y: number): boolean {
    const sticker = registry.get(id);
    if (!sticker) return false;

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = (x / rect.width) * 2 - 1;
    pointer.y = -(y / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    // Across every stickable surface, nearest first - a character is a dozen
    // meshes, so the sticker lands on whichever one is actually facing you.
    const hit = raycaster.intersectObjects(stickerTargets, false)[0];
    if (!hit || !hit.face) return false;
    const surface = hit.object as THREE.Mesh;

    // Face the decal along the surface normal at the point it was dropped.
    const normal = hit.face.normal.clone().transformDirection(surface.matrixWorld);
    orienter.position.copy(hit.point);
    orienter.lookAt(hit.point.clone().add(normal));

    const aspect = sticker.image.naturalHeight / sticker.image.naturalWidth || 1;
    const size = new THREE.Vector3(
      STICKER_WIDTH,
      STICKER_WIDTH * aspect,
      // Projection depth. Too shallow and the sticker gets clipped on a curved
      // surface; too deep and it bleeds through to the far side of the object.
      1.2,
    );

    const decal = new THREE.Mesh(
      new DecalGeometry(surface, hit.point, orienter.rotation, size),
      sticker.material,
    );
    /**
     * The decal joins the floating group, but its geometry is already in world
     * space - which includes however far the object had bobbed at this instant.
     * Adding it as-is would apply that offset a second time, so it is cancelled
     * out here. The correction is a constant, so the sticker then rides the bob
     * exactly like the surface it was stuck to.
     */
    decal.position.y = -floatGroup.position.y;
    floatGroup.add(decal);
    decals.push(decal);

    // Only on a real landing - a miss returns above, so the object never
    // celebrates a sticker that didn't stick.
    bounceStart = performance.now();
    burst(hit.point);
    return true;
  }

  // --- Post-processing -------------------------------------------------------
  /**
   * Warm grade, gentle bloom, soft vignette - and skipped entirely on phones.
   *
   * The grade and vignette are one cheap fullscreen shader; bloom is the
   * expensive one, so it runs at half resolution. `wantsPost()` decides whether
   * any of it runs at all, and STYLE.post.enabled turns it off outright. Every
   * value below is a uniform, so it can be dialled while the scene is live.
   */
  const GradeShader = {
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      uGrade: { value: new THREE.Vector3(1, 1, 1) },
      uSaturation: { value: 1 },
      uVignette: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec3 uGrade;
      uniform float uSaturation;
      uniform float uVignette;
      varying vec2 vUv;

      void main() {
        vec4 c = texture2D(tDiffuse, vUv);

        // Warm the highlights without tinting the whole frame: the shift is
        // scaled by luminance, so the pale panel behind stays pale.
        float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
        c.rgb = mix(c.rgb, c.rgb * uGrade, l);
        c.rgb = mix(vec3(l), c.rgb, uSaturation);

        // Vignette measured from the centre, eased so there is no visible ring.
        float d = distance(vUv, vec2(0.5));
        c.rgb *= 1.0 - uVignette * smoothstep(0.32, 0.86, d);

        gl_FragColor = c;
      }
    `,
  };

  let composer: EffectComposer | null = null;
  let gradePass: ShaderPass | null = null;
  let bloomPass: UnrealBloomPass | null = null;

  if (wantsPost()) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));

    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(256, 256),
      STYLE.post.bloomStrength,
      STYLE.post.bloomRadius,
      STYLE.post.bloomThreshold,
    );
    composer.addPass(bloomPass);

    gradePass = new ShaderPass(GradeShader);
    gradePass.uniforms.uGrade.value.set(
      STYLE.post.grade.r,
      STYLE.post.grade.g,
      STYLE.post.grade.b,
    );
    gradePass.uniforms.uSaturation.value = STYLE.post.saturation;
    gradePass.uniforms.uVignette.value = STYLE.post.vignette;
    composer.addPass(gradePass);
  }

  // --- Frame loop ------------------------------------------------------------
  /**
   * A slow hover, and a shadow that answers it.
   *
   * The bob is small and slow on purpose - it should read as "floating",
   * not as an animation demanding attention. The shadow tightening and darkening
   * as the object sinks is what makes the height legible; without it the object
   * just slides up and down on a flat backdrop.
   */
  const FLOAT_HEIGHT = STYLE.bob.height;
  const FLOAT_PERIOD_MS = STYLE.bob.periodMs;

  let frame = 0;
  function tick() {
    frame = requestAnimationFrame(tick);
    const now = performance.now();

    const t = now / FLOAT_PERIOD_MS;
    const lift = Math.sin(t * Math.PI * 2); // -1 .. 1
    floatGroup.position.y = lift * FLOAT_HEIGHT;

    // Slide the fill. One uniform per frame, shared by every body part.
    if (STYLE.fill.enabled) {
      fillTexture.offset.x = (now / 1000) * STYLE.fill.speed;
    }

    // Squash-and-stretch, decaying to nothing.
    let squash = 0;
    if (bounceStart >= 0) {
      const p = (now - bounceStart) / STYLE.bounce.durationMs;
      if (p >= 1) {
        bounceStart = -1;
        floatGroup.scale.set(1, 1, 1);
      } else {
        const decay = Math.pow(1 - p, 2.2);
        squash = Math.sin(p * Math.PI * 2 * STYLE.bounce.wobbles) * decay * STYLE.bounce.amount;
        // Volume roughly conserved: flatten and widen, or stretch and narrow.
        floatGroup.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
      }
    }

    // Sparks: ballistic, fading, then parked.
    if (sparkStart >= 0) {
      const age = (now - sparkStart) / STYLE.sparkle.lifeMs;
      if (age >= 1) {
        sparkStart = -1;
        sparks.visible = false;
      } else {
        const dt = age * (STYLE.sparkle.lifeMs / 1000);
        for (let i = 0; i < sparkCount; i++) {
          sparkPos[i * 3] += sparkVel[i * 3] * 0.016;
          sparkPos[i * 3 + 1] += (sparkVel[i * 3 + 1] - dt * 2.2) * 0.016;
          sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * 0.016;
        }
        sparkGeo.attributes.position.needsUpdate = true;
        sparkMat.opacity = 1 - age * age;
        sparkMat.size = STYLE.sparkle.size * (1 - age * 0.55);
      }
    }

    // Higher object → larger, softer, fainter shadow. The squash feeds in too,
    // so a flattened object presses a wider, darker patch into the ground.
    const spread = 1 + lift * 0.09 + squash * 0.35;
    shadowBlob.scale.set(spread, spread, 1);
    (shadowBlob.material as THREE.MeshBasicMaterial).opacity = 0.95 - lift * 0.18;

    // The halo rides with the object so it never drifts off the silhouette.
    backGlow.position.y = floatGroup.position.y + centre;

    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  function resize() {
    const parent = renderer.domElement.parentElement;
    if (!parent) return;
    const { clientWidth: w, clientHeight: h } = parent;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  setObject('blob');
  applyCamera();
  resize();
  tick();

  return {
    setObject,
    setColor(hex: string) {
      bodyColor = hex;
      // Repainting the gradient strip is what recolours the body now: the
      // material samples the texture, so its own tint stays white.
      paintFill(hex);
      // Only the body parts follow the pick, and only those without the moving
      // fill need their tint set. Skin, hair and eyes keep their own colours -
      // a mermaid whose face turns blue with her tail stops being a mermaid.
      tinted.forEach((m) => {
        if (!m.map) m.color.set(hex);
      });
      // The halo takes the character's colour too, so a green blob glows green.
      // It is what "glow" actually means here: the light around them agrees
      // with what they're made of.
      backGlow.material.color.set(hex).lerp(new THREE.Color('#FFFFFF'), 0.45);
    },
    registerSticker,
    rotate,
    placeSticker,
    undo() {
      const last = decals.pop();
      if (last) removeDecal(last);
    },
    clear() {
      decals.forEach(removeDecal);
      decals.length = 0;
    },
    stickerCount: () => decals.length,
    snapshot() {
      // Render once more immediately before reading the buffer, so the PNG
      // matches what's on screen even if the last frame is mid-flight. Must go
      // through the composer when there is one, or the saved photo comes out
      // ungraded and unbloomed - a different picture from the one they liked.
      if (composer) composer.render();
      else renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    },
    resize,
    dispose() {
      cancelAnimationFrame(frame);
      decals.forEach(removeDecal);
      const done = new Set<THREE.Material>();
      parts.forEach((m) => {
        m.geometry.dispose();
        const mat = m.material as THREE.Material;
        if (!done.has(mat)) {
          done.add(mat);
          mat.dispose();
        }
      });
      registry.forEach((s) => {
        s.texture.dispose();
        s.material.dispose();
      });
      registry.clear();
      shadowBlob.geometry.dispose();
      (shadowBlob.material as THREE.Material).dispose();
      blobMap.dispose();
      matcaps.soft.dispose();
      matcaps.shiny.dispose();
      fillTexture.dispose();
      backGlow.material.map?.dispose();
      backGlow.material.dispose();
      sparkGeo.dispose();
      sparkMat.map?.dispose();
      sparkMat.dispose();
      bloomPass?.dispose();
      gradePass?.dispose();
      composer?.dispose();
      renderer.dispose();
    },
  };
}
