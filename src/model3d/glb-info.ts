// Reads the metadata of a `.glb` (glTF 2.0 binary) a 3D character references,
// from its JSON chunk alone, so the editor can list clips and palette
// variants and read the `OPENKAKUTOU_character` values without loading the
// model. The file is untrusted input: every read is bounded by the buffer.
// See `character`'s docs/3d-character-extension.md, sections 3 and 4.

const GLB_MAGIC = 0x46546c67; // "glTF"
const GLB_VERSION = 2;
const CHUNK_TYPE_JSON = 0x4e4f534a; // "JSON"
const HEADER_LENGTH = 12;
const CHUNK_HEADER_LENGTH = 8;

/** One animation clip of the model. */
export interface GlbClip {
  name: string;
  /** Seconds: the largest `max` of the clip's sampler input accessors, 0 when none declares one. */
  duration: number;
}

/** The validated `OPENKAKUTOU_character` extension values. */
export interface GlbCharacterExtension {
  /** Character-space units per glTF unit. */
  scale: number;
  /** `[x, y, z]`, in glTF units, placed at the character's position on the floor. */
  groundOrigin: [number, number, number];
  /** Name of the glTF node that is the root of the skeleton. */
  rootBone: string;
}

export interface GlbInfo {
  /** In file order. */
  clips: GlbClip[];
  /** `KHR_materials_variants` names in file order; empty when the model has none. */
  variants: string[];
  character: GlbCharacterExtension;
}

export type GlbInfoResult =
  | { ok: true; info: GlbInfo }
  | { ok: false; error: string };

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function failure(error: string): GlbInfoResult {
  return { ok: false, error };
}

function readJsonChunk(
  bytes: Uint8Array,
): { ok: true; json: unknown } | { ok: false; error: string } {
  if (bytes.length < HEADER_LENGTH + CHUNK_HEADER_LENGTH) {
    return { ok: false, error: "truncated glb file" };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (view.getUint32(0, true) !== GLB_MAGIC) {
    return { ok: false, error: "not a glb file" };
  }
  const version = view.getUint32(4, true);
  if (version !== GLB_VERSION) {
    return { ok: false, error: `unsupported glb version ${version}` };
  }
  const chunkLength = view.getUint32(HEADER_LENGTH, true);
  const chunkType = view.getUint32(HEADER_LENGTH + 4, true);
  if (chunkType !== CHUNK_TYPE_JSON) {
    return { ok: false, error: "first glb chunk is not JSON" };
  }
  const start = HEADER_LENGTH + CHUNK_HEADER_LENGTH;
  if (chunkLength > bytes.length - start) {
    return { ok: false, error: "truncated glb file" };
  }
  try {
    const text = new TextDecoder().decode(
      bytes.subarray(start, start + chunkLength),
    );
    return { ok: true, json: JSON.parse(text) };
  } catch {
    return { ok: false, error: "invalid glb JSON chunk" };
  }
}

function readCharacterExtension(
  extension: unknown,
): GlbCharacterExtension | null {
  if (!isRecord(extension)) return null;
  const { version, scale, groundOrigin, rootBone } = extension;
  if (version !== 1) return null;
  if (!isFiniteNumber(scale) || scale <= 0) return null;
  if (
    !Array.isArray(groundOrigin) ||
    groundOrigin.length !== 3 ||
    !groundOrigin.every(isFiniteNumber)
  ) {
    return null;
  }
  if (typeof rootBone !== "string") return null;
  return {
    scale,
    groundOrigin: [groundOrigin[0], groundOrigin[1], groundOrigin[2]],
    rootBone,
  };
}

/** The named animations: a clip is referenced by its glTF `name`, so an unnamed one cannot be used. */
function readClips(root: Json): GlbClip[] {
  const animations = Array.isArray(root.animations) ? root.animations : [];
  const accessors = Array.isArray(root.accessors) ? root.accessors : [];
  const clips: GlbClip[] = [];
  for (const animation of animations) {
    const clip = isRecord(animation) ? animation : {};
    if (typeof clip.name !== "string" || clip.name === "") continue;
    const samplers = Array.isArray(clip.samplers) ? clip.samplers : [];
    let duration = 0;
    for (const sampler of samplers) {
      const accessor = isRecord(sampler)
        ? accessors[Number(sampler.input)]
        : null;
      const max =
        isRecord(accessor) && Array.isArray(accessor.max)
          ? accessor.max[0]
          : null;
      if (isFiniteNumber(max) && max > duration) duration = max;
    }
    clips.push({ name: clip.name, duration });
  }
  return clips;
}

function readVariants(root: Json): string[] {
  const extensions = isRecord(root.extensions) ? root.extensions : {};
  const variants = extensions.KHR_materials_variants;
  if (!isRecord(variants) || !Array.isArray(variants.variants)) return [];
  return variants.variants.map((variant) =>
    isRecord(variant) && typeof variant.name === "string" ? variant.name : "",
  );
}

/** Parses the JSON chunk of a `.glb` into its clips, palette variants and character extension. */
export function parseGlbInfo(bytes: Uint8Array): GlbInfoResult {
  const chunk = readJsonChunk(bytes);
  if (!chunk.ok) return failure(chunk.error);
  if (!isRecord(chunk.json)) return failure("invalid glb JSON chunk");

  const extensions = isRecord(chunk.json.extensions)
    ? chunk.json.extensions
    : {};
  const rawExtension = extensions.OPENKAKUTOU_character;
  if (rawExtension === undefined) {
    return failure("missing OPENKAKUTOU_character extension");
  }
  const character = readCharacterExtension(rawExtension);
  if (character === null) {
    return failure("invalid OPENKAKUTOU_character extension");
  }

  return {
    ok: true,
    info: {
      clips: readClips(chunk.json),
      variants: readVariants(chunk.json),
      character,
    },
  };
}

/**
 * The index of the material variant a palette slot (1-based) selects: the one
 * named `palN`, compared case-insensitively. `null` means the model's default
 * materials.
 */
export function paletteVariantIndex(
  variants: readonly string[],
  slot: number,
): number | null {
  const wanted = `pal${slot}`;
  const index = variants.findIndex((name) => name.toLowerCase() === wanted);
  if (index === -1) return null;
  return index;
}
