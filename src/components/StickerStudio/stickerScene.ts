import * as THREE from 'three';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * The 3D half of the sticker studio, kept out of React.
 *
 * Three.js owns a mutable scene graph and a render loop; React wants to own
 * state and re-render. Trying to make components the source of truth for a
 * scene means rebuilding meshes on every render, so the scene lives here as a
 * plain object with an imperative API and the component just drives it.
 *
 * What makes these read as products rather than geometry lessons is mostly not
 * the shapes: it's image-based lighting, physically-based materials with real
 * surface finishes, a soft contact shadow, and filmic tone mapping. A bare
 * cylinder under a directional light looks like a tutorial; the same cylinder
 * with a studio environment and a ceramic finish looks like a mug.
 */

export type ObjectKind = 'mug' | 'ball' | 'box';

export const OBJECT_KINDS: { kind: ObjectKind; label: string; emoji: string }[] = [
  { kind: 'mug', label: 'Mug', emoji: '☕' },
  { kind: 'ball', label: 'Ball', emoji: '⚽' },
  { kind: 'box', label: 'Box', emoji: '🎁' },
];

/** Everything sits on this plane, so each object needs its own centre offset. */
const GROUND_Y = -1.2;

/** Sticker width in world units. The objects are all roughly 2–2.4 across. */
const STICKER_WIDTH = 1.1;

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
 * Surface finishes. Each object gets a material that behaves like the thing it
 * is — glazed ceramic bounces a sharp highlight, a rubber ball scatters it, and
 * cardboard barely reflects at all. This is most of the difference between
 * "3D shape" and "object".
 *
 * Colour is deliberately absent: the child picks that, and it is applied on top
 * without disturbing the finish.
 */
const FINISHES: Record<ObjectKind, THREE.MeshPhysicalMaterialParameters> = {
  mug: {
    roughness: 0.28,
    metalness: 0,
    // Glaze: a thin reflective layer over the ceramic body.
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  },
  ball: {
    roughness: 0.72,
    metalness: 0,
    clearcoat: 0.15,
    clearcoatRoughness: 0.5,
  },
  box: {
    roughness: 0.92,
    metalness: 0,
    // Kraft card is fibrous — a faint sheen at grazing angles, nothing more.
    sheen: 0.35,
    sheenColor: new THREE.Color('#C9A97E'),
  },
};

/** The mug's silhouette, revolved into a hollow vessel with a real rim. */
function mugProfile(): THREE.Vector2[] {
  return [
    new THREE.Vector2(0.0, -1.2),
    new THREE.Vector2(0.72, -1.2),
    new THREE.Vector2(0.8, -1.14),
    new THREE.Vector2(0.83, -1.02),
    new THREE.Vector2(0.86, -0.2),
    new THREE.Vector2(0.9, 0.8),
    new THREE.Vector2(0.91, 1.14),
    // Over the rim and back down the inside, so the mug reads as hollow
    // rather than as a solid post with a lid.
    new THREE.Vector2(0.87, 1.2),
    new THREE.Vector2(0.82, 1.14),
    new THREE.Vector2(0.79, 0.7),
    new THREE.Vector2(0.75, -0.95),
    new THREE.Vector2(0.0, -1.02),
  ];
}

interface RegisteredSticker {
  image: HTMLImageElement;
  texture: THREE.Texture;
  material: THREE.MeshStandardMaterial;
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
   * white — it turned a child's bright dragon into pastel. Neutral keeps hues
   * where they were put while still rolling highlights off gently, which is
   * what you want when the artwork is the point.
   */
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);

  /**
   * Image-based lighting from a procedural room.
   *
   * Real products are lit by their surroundings, not by point lights: the soft
   * gradient across a mug's side is the room reflected in it. RoomEnvironment
   * builds a small box-lit studio in code, so there's no HDRI to download and
   * no extra asset to ship.
   */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;

  // A key light on top of the environment, for a little directional shape.
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(3, 6, 4);
  scene.add(key);

  /**
   * A painted blob shadow rather than a real shadow map.
   *
   * The object floats, so there is no contact to render — a projected shadow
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
    grad.addColorStop(0, 'rgba(90,70,40,0.42)');
    grad.addColorStop(0.55, 'rgba(90,70,40,0.16)');
    grad.addColorStop(1, 'rgba(90,70,40,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }

  const blobMap = blobTexture();
  const shadowBlob = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 3.6),
    new THREE.MeshBasicMaterial({
      map: blobMap,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  shadowBlob.rotation.x = -Math.PI / 2;
  shadowBlob.position.y = GROUND_Y;
  scene.add(shadowBlob);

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

  /** The sticker target. Only this mesh is raycast against. */
  let body: THREE.Mesh = new THREE.Mesh(new THREE.SphereGeometry(1));
  /** Decoration that is part of the object but not a sticker surface. */
  let extras: THREE.Object3D[] = [];
  let bodyMaterial = new THREE.MeshPhysicalMaterial();
  let bodyColor = '#FBF7EE';

  function buildObject(kind: ObjectKind): { body: THREE.Mesh; extras: THREE.Object3D[] } {
    const material = new THREE.MeshPhysicalMaterial({
      ...FINISHES[kind],
      color: new THREE.Color(bodyColor),
    });

    switch (kind) {
      case 'mug': {
        // Lathe rather than a cylinder: the taper, the foot and the rim are
        // what the eye reads as "mug" long before the handle registers.
        const mesh = new THREE.Mesh(new THREE.LatheGeometry(mugProfile(), 96), material);
        material.side = THREE.DoubleSide;

        const handle = new THREE.Mesh(
          new THREE.TorusGeometry(0.42, 0.1, 20, 48, Math.PI * 1.25),
          material,
        );
        handle.position.set(0.86, 0.05, 0);
        handle.rotation.z = -Math.PI * 0.12;
        handle.castShadow = true;

        return { body: mesh, extras: [handle] };
      }

      case 'ball':
        return {
          body: new THREE.Mesh(new THREE.SphereGeometry(1.2, 96, 64), material),
          extras: [],
        };

      case 'box': {
        // Rounded edges catch the light along every corner. A hard-edged cube
        // reads as a primitive no matter how good the material is.
        return {
          body: new THREE.Mesh(new RoundedBoxGeometry(2.1, 2.1, 2.1, 6, 0.14), material),
          extras: [],
        };
      }
    }
  }

  /** Lift each shape so it rests on the ground plane rather than floating. */
  function centreY(kind: ObjectKind): number {
    switch (kind) {
      case 'mug':
        return 0; // the lathe profile already spans GROUND_Y upward
      case 'ball':
        return GROUND_Y + 1.2;
      case 'box':
        return GROUND_Y + 1.05;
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
     * Stickers are lit far more softly than the object they sit on.
     *
     * They were MeshPhysicalMaterial with clearcoat — literally glazed like
     * ceramic — so the environment washed a bright dragon out to pastel. Most
     * of a sticker's colour now comes through as emissive, which is its own
     * colour rather than the room's, and the clearcoat is gone. It still takes
     * a little shading so it doesn't look pasted on top of the render.
     */
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: 0.72,
      transparent: true,
      roughness: 0.85,
      metalness: 0,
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
    floatGroup.remove(body);
    body.geometry.dispose();
    extras.forEach((e) => {
      floatGroup.remove(e);
      if (e instanceof THREE.Mesh) e.geometry.dispose();
    });
    bodyMaterial.dispose();

    const built = buildObject(kind);
    body = built.body;
    extras = built.extras;
    bodyMaterial = body.material as THREE.MeshPhysicalMaterial;

    body.position.y = centreY(kind);
    floatGroup.add(body);

    // Extras ride with the body, so they shift together when it is seated.
    extras.forEach((e) => {
      e.position.y += centreY(kind);
      floatGroup.add(e);
    });

    // Stickers are welded to the surface they were placed on, so they can't
    // survive a change of shape. Swapping starts a clean object.
    decals.forEach(removeDecal);
    decals.length = 0;
  }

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
    const hit = raycaster.intersectObject(body, false)[0];
    if (!hit || !hit.face) return false;

    // Face the decal along the surface normal at the point it was dropped.
    const normal = hit.face.normal.clone().transformDirection(body.matrixWorld);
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
      new DecalGeometry(body, hit.point, orienter.rotation, size),
      sticker.material,
    );
    /**
     * The decal joins the floating group, but its geometry is already in world
     * space — which includes however far the object had bobbed at this instant.
     * Adding it as-is would apply that offset a second time, so it is cancelled
     * out here. The correction is a constant, so the sticker then rides the bob
     * exactly like the surface it was stuck to.
     */
    decal.position.y = -floatGroup.position.y;
    floatGroup.add(decal);
    decals.push(decal);
    return true;
  }

  // --- Frame loop ------------------------------------------------------------
  /**
   * A slow hover, and a shadow that answers it.
   *
   * The bob is small and slow on purpose — it should read as "floating",
   * not as an animation demanding attention. The shadow tightening and darkening
   * as the object sinks is what makes the height legible; without it the object
   * just slides up and down on a flat backdrop.
   */
  const FLOAT_HEIGHT = 0.16;
  const FLOAT_PERIOD_MS = 4200;

  let frame = 0;
  function tick() {
    frame = requestAnimationFrame(tick);

    const t = performance.now() / FLOAT_PERIOD_MS;
    const lift = Math.sin(t * Math.PI * 2); // -1 .. 1
    floatGroup.position.y = lift * FLOAT_HEIGHT;

    // Higher object → larger, softer, fainter shadow.
    const spread = 1 + lift * 0.09;
    shadowBlob.scale.set(spread, spread, 1);
    (shadowBlob.material as THREE.MeshBasicMaterial).opacity = 0.95 - lift * 0.18;

    renderer.render(scene, camera);
  }

  function resize() {
    const parent = renderer.domElement.parentElement;
    if (!parent) return;
    const { clientWidth: w, clientHeight: h } = parent;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  setObject('mug');
  applyCamera();
  resize();
  tick();

  return {
    setObject,
    setColor(hex: string) {
      bodyColor = hex;
      bodyMaterial.color.set(hex);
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
      // matches what's on screen even if the last frame is mid-flight.
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    },
    resize,
    dispose() {
      cancelAnimationFrame(frame);
      decals.forEach(removeDecal);
      body.geometry.dispose();
      extras.forEach((e) => {
        if (e instanceof THREE.Mesh) e.geometry.dispose();
      });
      bodyMaterial.dispose();
      registry.forEach((s) => {
        s.texture.dispose();
        s.material.dispose();
      });
      registry.clear();
      shadowBlob.geometry.dispose();
      (shadowBlob.material as THREE.Material).dispose();
      blobMap.dispose();
      envRT.texture.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
