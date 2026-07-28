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
  material: THREE.MeshPhysicalMaterial;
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
  // Filmic response curve: highlights roll off instead of clipping to flat
  // white, which is most of why untonemapped WebGL looks harsh.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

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

  // A key light on top of the environment, purely so there's a directional
  // shadow to anchor the object to the ground.
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(3, 6, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 4;
  key.shadow.bias = -0.0015;
  const shadowCam = key.shadow.camera;
  shadowCam.left = -4;
  shadowCam.right = 4;
  shadowCam.top = 4;
  shadowCam.bottom = -4;
  shadowCam.near = 0.5;
  shadowCam.far = 20;
  scene.add(key);

  // Contact shadow. ShadowMaterial renders only what's shadowed, so the plane
  // itself stays invisible and the object appears to sit on the page.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.ShadowMaterial({ opacity: 0.22 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  ground.receiveShadow = true;
  scene.add(ground);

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
    texture.needsUpdate = true;

    const material = new THREE.MeshPhysicalMaterial({
      map: texture,
      transparent: true,
      roughness: 0.45,
      metalness: 0,
      // Printed-on-glaze look, so the sticker belongs to the surface rather
      // than hovering above it.
      clearcoat: 0.6,
      clearcoatRoughness: 0.25,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });

    registry.set(id, { image, texture, material });
  }

  function removeDecal(decal: THREE.Mesh) {
    scene.remove(decal);
    decal.geometry.dispose();
  }

  function setObject(kind: ObjectKind) {
    scene.remove(body);
    body.geometry.dispose();
    extras.forEach((e) => {
      scene.remove(e);
      if (e instanceof THREE.Mesh) e.geometry.dispose();
    });
    bodyMaterial.dispose();

    const built = buildObject(kind);
    body = built.body;
    extras = built.extras;
    bodyMaterial = body.material as THREE.MeshPhysicalMaterial;

    body.castShadow = true;
    body.position.y = centreY(kind);
    scene.add(body);

    // Extras ride with the body, so they shift together when it is seated.
    extras.forEach((e) => {
      e.position.y += centreY(kind);
      scene.add(e);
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
    scene.add(decal);
    decals.push(decal);
    return true;
  }

  // --- Frame loop ------------------------------------------------------------
  let frame = 0;
  function tick() {
    frame = requestAnimationFrame(tick);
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
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      envRT.texture.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
