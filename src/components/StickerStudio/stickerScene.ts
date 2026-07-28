import * as THREE from 'three';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';

/**
 * The 3D half of the sticker studio, kept out of React.
 *
 * Three.js owns a mutable scene graph and a render loop; React wants to own
 * state and re-render. Trying to make components the source of truth for a
 * scene means rebuilding meshes on every render, so the scene lives here as a
 * plain object with an imperative API and the component just drives it.
 */

export type ObjectKind = 'mug' | 'ball' | 'box';

export const OBJECT_KINDS: { kind: ObjectKind; label: string; emoji: string }[] = [
  { kind: 'mug', label: 'Mug', emoji: '☕' },
  { kind: 'ball', label: 'Ball', emoji: '⚽' },
  { kind: 'box', label: 'Box', emoji: '🎁' },
];

/** Warm off-white, matching the app's paper rather than a stark 3D grey. */
const BASE_COLOR = '#F1EADA';

/** Sticker width in world units. The objects are all roughly 2–2.7 across. */
const STICKER_WIDTH = 1.1;

export interface StickerScene {
  setObject(kind: ObjectKind): void;
  /** Orbit the camera. Deltas are in screen pixels. */
  rotate(dx: number, dy: number): void;
  /**
   * Try to place a sticker under a pointer position given in CSS pixels
   * relative to the canvas. Returns false when the tap missed the object, so
   * the caller can tell "missed" apart from "placed".
   */
  placeStickerAt(x: number, y: number): boolean;
  undo(): void;
  clear(): void;
  stickerCount(): number;
  /** PNG data URL of the current view, for download. */
  snapshot(): string;
  resize(): void;
  dispose(): void;
}

export function createStickerScene(
  canvas: HTMLCanvasElement,
  stickerImage: HTMLImageElement,
): StickerScene {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    // Required for snapshot(): without it the drawing buffer is cleared after
    // compositing and toDataURL returns an empty image.
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);

  // Soft, even light. A single harsh light makes one side of the object
  // unreadable, and the sticker has to be legible from wherever it's spun to.
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const key = new THREE.DirectionalLight(0xffffff, 0.8);
  key.position.set(2, 3, 4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.3);
  fill.position.set(-3, -1, -2);
  scene.add(fill);

  // --- Camera orbit ----------------------------------------------------------
  /**
   * The camera moves; the object never does.
   *
   * Decal geometry is baked in world space at the moment it's created, so a
   * decal does not follow its host mesh if that mesh is later rotated. Orbiting
   * the camera instead keeps the world fixed, which means stickers stay welded
   * exactly where they were put no matter how much the object gets spun.
   */
  const orbit = { theta: 0, phi: Math.PI / 2, radius: 6 };

  function applyCamera() {
    const { theta, phi, radius } = orbit;
    camera.position.set(
      radius * Math.sin(phi) * Math.sin(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.cos(theta),
    );
    camera.lookAt(0, 0, 0);
  }

  function rotate(dx: number, dy: number) {
    orbit.theta -= dx * 0.008;
    // Clamped short of the poles: at exactly vertical the up-vector flips and
    // the object appears to spin on its own, which is disorienting when a child
    // is trying to aim.
    orbit.phi = THREE.MathUtils.clamp(orbit.phi - dy * 0.008, 0.25, Math.PI - 0.25);
    applyCamera();
  }

  // --- The object ------------------------------------------------------------
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: BASE_COLOR,
    roughness: 0.6,
    metalness: 0.05,
  });

  let mesh: THREE.Mesh = new THREE.Mesh(new THREE.BoxGeometry(), bodyMaterial);

  function geometryFor(kind: ObjectKind): THREE.BufferGeometry {
    switch (kind) {
      case 'mug':
        return new THREE.CylinderGeometry(1, 1, 2.4, 64);
      case 'ball':
        return new THREE.SphereGeometry(1.35, 64, 48);
      case 'box':
        return new THREE.BoxGeometry(2, 2, 2);
    }
  }

  // --- Stickers --------------------------------------------------------------
  const stickerTexture = new THREE.Texture(stickerImage);
  stickerTexture.colorSpace = THREE.SRGBColorSpace;
  stickerTexture.needsUpdate = true;

  const stickerMaterial = new THREE.MeshStandardMaterial({
    map: stickerTexture,
    transparent: true,
    roughness: 0.6,
    metalness: 0,
    // A decal sits exactly on the surface it was projected onto, so without a
    // depth offset it fights with that surface and flickers.
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });

  const decals: THREE.Mesh[] = [];

  function removeDecal(decal: THREE.Mesh) {
    scene.remove(decal);
    decal.geometry.dispose();
  }

  function setObject(kind: ObjectKind) {
    scene.remove(mesh);
    mesh.geometry.dispose();

    mesh = new THREE.Mesh(geometryFor(kind), bodyMaterial);
    scene.add(mesh);

    // Stickers are welded to the surface they were placed on, so they can't
    // survive a change of shape. Swapping starts a clean object.
    decals.forEach(removeDecal);
    decals.length = 0;
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const orienter = new THREE.Object3D();

  function placeStickerAt(x: number, y: number): boolean {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = (x / rect.width) * 2 - 1;
    pointer.y = -(y / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObject(mesh, false)[0];
    if (!hit || !hit.face) return false;

    // Face the decal along the surface normal at the point that was tapped.
    const normal = hit.face.normal.clone().transformDirection(mesh.matrixWorld);
    orienter.position.copy(hit.point);
    orienter.lookAt(hit.point.clone().add(normal));

    const aspect = stickerImage.naturalHeight / stickerImage.naturalWidth || 1;
    const size = new THREE.Vector3(
      STICKER_WIDTH,
      STICKER_WIDTH * aspect,
      // Projection depth. Too shallow and the sticker gets clipped on a curved
      // surface; too deep and it bleeds through to the far side of the object.
      Math.max(STICKER_WIDTH, 1) * 1.2,
    );

    const decal = new THREE.Mesh(
      new DecalGeometry(mesh, hit.point, orienter.rotation, size),
      stickerMaterial,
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
    rotate,
    placeStickerAt,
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
      mesh.geometry.dispose();
      bodyMaterial.dispose();
      stickerMaterial.dispose();
      stickerTexture.dispose();
      renderer.dispose();
    },
  };
}
