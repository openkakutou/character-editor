// Draws one pose of a 3D character's model into a canvas with three.js:
// orthographic camera along the model's Z axis, one character unit per
// pixel, `groundOrigin` on the character axis (docs/3d-character-extension.md,
// sections 3 to 5; decision 022). jsdom has no WebGL, so the animation editor
// takes this as an injectable option and a real browser pass verifies it.
//
// three.js is imported on first use only: a sprite-only character never
// downloads it. One WebGL renderer, off screen, serves every preview canvas
// (the result is copied into the canvas) so previews never run into the
// browser's cap on WebGL contexts, and a glb is parsed once per bytes object.
import type * as THREE from "three";
import type { GlbInfo } from "./glb-info.ts";
import { paletteVariantIndex } from "./glb-info.ts";
import {
  type Facing,
  PREVIEW_LAYOUT,
  modelPlacement,
  orthographicFrustum,
  poseSeconds,
  primitiveMaterialIndex,
} from "./model-pose.ts";

export interface ModelSource {
  bytes: Uint8Array;
  info: GlbInfo;
}

export interface ModelFrameRequest {
  clip: string;
  tick: number;
  facing: Facing;
  /** Palette slot, counting from 1. */
  paletteSlot: number;
}

/**
 * Draws `request` of `model` into `canvas`; rejects with an `Error` that says
 * why it could not. Loading is asynchronous: `isCurrent` is asked right before
 * drawing, and a request that was overtaken by a newer one leaves the canvas alone.
 */
export type RenderModelFrame = (
  canvas: HTMLCanvasElement,
  model: ModelSource,
  request: ModelFrameRequest,
  isCurrent: () => boolean,
) => Promise<void>;

type ThreeModule = typeof THREE;

interface PrimitiveBinding {
  mesh: THREE.Mesh;
  primitive: unknown;
  /** The material GLTFLoader gave the mesh, with its per-mesh settings: the look when no variant applies. */
  original: THREE.Material;
  /** Variant materials made for this mesh, by glTF material index. */
  variants: Map<number, THREE.Material>;
}

interface LoadedModel {
  three: ThreeModule;
  pivot: THREE.Group;
  scene: THREE.Group;
  mixer: THREE.AnimationMixer;
  clips: THREE.AnimationClip[];
  materials: THREE.Material[];
  bindings: PrimitiveBinding[];
  rootBone: THREE.Object3D | undefined;
}

interface SharedRenderer {
  three: ThreeModule;
  renderer: THREE.WebGLRenderer;
  camera: THREE.OrthographicCamera;
}

const loadedByBytes = new WeakMap<Uint8Array, Promise<LoadedModel>>();
let sharedRenderer: Promise<SharedRenderer> | null = null;

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null) {
    return value as Record<string, unknown>;
  }
  return {};
}

async function loadModel(source: ModelSource): Promise<LoadedModel> {
  const three = await import("three");
  const { GLTFLoader } = await import(
    "three/examples/jsm/loaders/GLTFLoader.js"
  );
  const gltf = await new GLTFLoader().parseAsync(
    toArrayBuffer(source.bytes),
    "",
  );
  const json = asRecord(gltf.parser.json);
  const meshesJson = Array.isArray(json.meshes) ? json.meshes : [];
  const materialCount = Array.isArray(json.materials)
    ? json.materials.length
    : 0;
  const materials: THREE.Material[] = [];
  for (let index = 0; index < materialCount; index++) {
    materials.push(await gltf.parser.getDependency("material", index));
  }

  const bindings: PrimitiveBinding[] = [];
  gltf.scene.traverse((object) => {
    if (!(object as THREE.Mesh).isMesh) return;
    // three's typings omit `primitives`, which it does record for each mesh.
    const mapping: { meshes?: number; primitives?: number } | undefined =
      gltf.parser.associations.get(object);
    if (mapping?.meshes === undefined || mapping.primitives === undefined) {
      return;
    }
    const mesh = asRecord(meshesJson[mapping.meshes]);
    const primitives = Array.isArray(mesh.primitives) ? mesh.primitives : [];
    const mesh3d = object as THREE.Mesh;
    bindings.push({
      mesh: mesh3d,
      primitive: primitives[mapping.primitives],
      original: mesh3d.material as THREE.Material,
      variants: new Map(),
    });
  });

  const pivot = new three.Group();
  pivot.add(gltf.scene);
  const scene = gltf.scene;
  // three renames duplicate or unusual node names: look the node up by its glTF index.
  const nodesJson = Array.isArray(json.nodes) ? json.nodes : [];
  const rootIndex = nodesJson.findIndex(
    (node) => asRecord(node).name === source.info.character.rootBone,
  );
  let rootBone: THREE.Object3D | undefined;
  if (rootIndex !== -1) {
    rootBone = await gltf.parser.getDependency("node", rootIndex);
  }
  return {
    three,
    pivot,
    scene,
    mixer: new three.AnimationMixer(scene),
    clips: gltf.animations,
    materials,
    bindings,
    rootBone,
  };
}

function loadedModel(source: ModelSource): Promise<LoadedModel> {
  const cached = loadedByBytes.get(source.bytes);
  if (cached) return cached;
  const loading = loadModel(source);
  loadedByBytes.set(source.bytes, loading);
  // A failed load must not stay cached: Retry has to try again.
  loading.catch(() => {
    loadedByBytes.delete(source.bytes);
  });
  return loading;
}

async function createSharedRenderer(): Promise<SharedRenderer> {
  const three = await import("three");
  const canvas = document.createElement("canvas");
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new three.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`WebGL is unavailable: ${reason}`);
  }
  renderer.setPixelRatio(1);
  renderer.setSize(PREVIEW_LAYOUT.width, PREVIEW_LAYOUT.height, false);
  renderer.setClearColor(0x000000, 0);
  // A lost context cannot be revived: the next frame builds a new renderer.
  canvas.addEventListener("webglcontextlost", () => {
    sharedRenderer = null;
  });
  const bounds = orthographicFrustum(PREVIEW_LAYOUT);
  const camera = new three.OrthographicCamera(
    bounds.left,
    bounds.right,
    bounds.top,
    bounds.bottom,
    0.1,
    10000,
  );
  camera.position.set(0, 0, 5000);
  return { three, renderer, camera };
}

function shared(): Promise<SharedRenderer> {
  if (sharedRenderer) return sharedRenderer;
  const creating = createSharedRenderer();
  sharedRenderer = creating;
  creating.catch(() => {
    sharedRenderer = null;
  });
  return creating;
}

/** The material a mesh wears under `variant`: its own when no variant maps it to another material. */
function materialFor(
  loaded: LoadedModel,
  binding: PrimitiveBinding,
  variant: number | null,
): THREE.Material {
  const index = primitiveMaterialIndex(binding.primitive, variant);
  const defaultIndex = primitiveMaterialIndex(binding.primitive, null);
  if (index === undefined || index === defaultIndex) return binding.original;
  const cached = binding.variants.get(index);
  if (cached) return cached;
  const raw = loaded.materials[index];
  if (!raw) return binding.original;
  // The raw material lacks what GLTFLoader set for this mesh (vertex colours, flat shading): carry it over.
  // shortcut: the normal-map flip GLTFLoader applies to tangent-less meshes is not carried over; upgrade if a model's variants need it.
  const made = raw.clone();
  const original = binding.original as THREE.MeshStandardMaterial;
  const target = made as THREE.MeshStandardMaterial;
  target.vertexColors = original.vertexColors;
  target.flatShading = original.flatShading;
  made.needsUpdate = true;
  binding.variants.set(index, made);
  return made;
}

function poseModel(
  loaded: LoadedModel,
  source: ModelSource,
  request: ModelFrameRequest,
): void {
  const clip = loaded.clips.find(
    (candidate) => candidate.name === request.clip,
  );
  if (!clip)
    throw new Error(`Clip ${request.clip} does not exist in the model`);
  loaded.mixer.stopAllAction();
  // Played once and clamped: a tick at or past the end holds the last pose instead of wrapping.
  const action = loaded.mixer.clipAction(clip);
  action.setLoop(loaded.three.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.reset().play();
  loaded.mixer.setTime(poseSeconds(request.tick, clip.duration));

  // Movement belongs to the state machine: the root bone's X and Z translation are discarded.
  if (loaded.rootBone) {
    loaded.rootBone.position.x = 0;
    loaded.rootBone.position.z = 0;
  }

  const placement = modelPlacement(source.info.character, request.facing);
  loaded.scene.position.set(...placement.offset);
  loaded.pivot.scale.setScalar(placement.scale);
  loaded.pivot.rotation.y = placement.rotationY;

  const variant = paletteVariantIndex(
    source.info.variants,
    request.paletteSlot,
  );
  for (const binding of loaded.bindings) {
    binding.mesh.material = materialFor(loaded, binding, variant);
  }
  loaded.pivot.updateMatrixWorld(true);
}

/** A lost WebGL context draws nothing: fail so the preview shows its failure and Retry builds a new one. */
function assertContextAlive(renderer: THREE.WebGLRenderer): void {
  if (renderer.getContext().isContextLost()) {
    throw new Error("The WebGL context was lost");
  }
}

/** The real renderer: three.js on a shared off-screen WebGL context. */
export const renderModelFrame: RenderModelFrame = async (
  canvas,
  model,
  request,
  isCurrent,
) => {
  const loaded = await loadedModel(model);
  const { three, renderer, camera } = await shared();
  if (!isCurrent()) return;
  assertContextAlive(renderer);
  poseModel(loaded, model, request);

  const scene = new three.Scene();
  scene.add(new three.AmbientLight(0xffffff, 1.6));
  const light = new three.DirectionalLight(0xffffff, 2);
  light.position.set(0.4, 1, 1);
  scene.add(light);
  scene.add(loaded.pivot);
  renderer.render(scene, camera);
  scene.remove(loaded.pivot);
  assertContextAlive(renderer);

  canvas.width = PREVIEW_LAYOUT.width;
  canvas.height = PREVIEW_LAYOUT.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2D canvas is unavailable");
  context.drawImage(renderer.domElement, 0, 0);
};
