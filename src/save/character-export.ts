// Pure, DOM-free orchestration for Save/Export (backlog item 009): produces
// the byte buffers of every file this app can safely re-serialize from the
// in-memory CharacterDocument, or a clear reason why it can't yet.
//
// Scope is deliberately the same 6 file kinds `character-file-input.ts`
// already accepts (`.def`/`.air`/`.sff`/`.cns`/`.cmd`/`.zss`) -- not
// palettes (`.act`), which were never part of that loaded set to begin with
// (the palette editor already ships its own standalone "Save as .act"
// download). `.sff` itself is only ever passed through unchanged, and only
// when no sprite edits are pending: the `sff` library's WASM build has no
// encode/save call yet, so a pending sprite edit blocks export entirely
// rather than silently exporting a `.sff` that doesn't reflect it, or
// dropping the edit quietly. A `.zss` state script is written by `saveZss`
// (byte for byte when no block changed, only the changed blocks otherwise) and
// left out, with the library's message, when what it would write does not
// read; the other files are still written (item 022). See .vibe/decisions/009-export-scope-input-files-only-block-on-unwritable-sprite-edits.md.
import { fillEmptyAnimations } from "../animations/animation-logic.ts";
import type { CharacterDocument } from "../document/character-document.ts";
import { blockTitle } from "../editors/script-blocks.ts";
import { t } from "../i18n/i18n.ts";
import {
  type ScriptCheckOptions,
  type ScriptProblem,
  checkBlockBody,
  checkScriptText,
  readScriptError,
} from "../scripts/script-check.ts";
import { buildEditedSnd as defaultBuildEditedSnd } from "../sounds/sound-editing.ts";
import type { SoundEdit } from "../sounds/sound-edits.ts";
import {
  type SffSaver,
  saveSheet as defaultSaveSheet,
} from "../wasm/sff-save.ts";
import { movedSprites, toSffEdits } from "./sff-edits.ts";
import type { SpritePicture } from "./sff-edits.ts";
import { explainSffRefusal } from "./sff-errors.ts";

import {
  type SaveResult,
  type WasmBridgeOptions,
  resolveSpritePixels as defaultResolveSpritePixels,
  saveAir as defaultSaveAir,
  saveCmd as defaultSaveCmd,
  saveCns as defaultSaveCns,
  saveDef as defaultSaveDef,
  saveZss as defaultSaveZss,
} from "../wasm/bridge.ts";
import type { SndBridgeOptions } from "../wasm/snd-bridge.ts";
import type {
  Animation,
  CharacterData,
  CharacterInfoFields,
  CommandFile,
  Script,
  StateDef,
} from "../wasm/types.ts";

/** The file kinds Export can ever produce -- a subset of `FileKind`. The `.sff` only when a sprite was edited: an untouched sheet is the user's own file and is not offered again. */
export type ExportFileKind =
  | "def"
  | "air"
  | "cns"
  | "cmd"
  | "zss"
  | "snd"
  | "sff";

/** One file ready to be offered as a download. */
export interface ExportedFile {
  kind: ExportFileKind;
  fileName: string;
  bytes: Uint8Array;
  /** True when `bytes` is byte-for-byte identical to what was originally loaded . */
  unchanged: boolean;
}

/** A `saveX` WASM call itself rejected the edited data (e.g. a value out of the format's valid range). */
export interface SerializeErrorBlockedReason {
  kind: "serialize-error";
  fileKind: ExportFileKind;
  fileName: string;
  message: string;
}

export type ExportBlockedReason = SerializeErrorBlockedReason;

/** A `.zss` file Export did not write because its text does not read: the others are written. */
export interface LeftOutFile {
  fileName: string;
  /** What the library says, with the line when it names one. */
  message: string;
}

export type ExportResult =
  | { ok: true; files: ExportedFile[]; leftOut?: LeftOutFile[] }
  | { ok: false; reason: ExportBlockedReason };

export interface ExportOptions {
  /** Serializes `.zss` bytes. Defaults to the real WASM bridge; injectable for testing. */
  saveZss?: (
    originalZssBytes: Uint8Array,
    script: Script,
    options?: WasmBridgeOptions,
  ) => Promise<SaveResult>;
  /** Reads the text of one block as the library does; defaults to the real module. */
  checkScriptBlock?: (body: string) => Promise<ScriptProblem | null>;
  /** Reads `.zss` bytes as the library does: what it says, or null when they read. Defaults to the real module. */
  checkScript?: (bytes: Uint8Array) => Promise<ScriptProblem | null>;
  /** Serializes `.def` bytes. Defaults to the real WASM bridge; injectable for testing. */
  saveDef?: (
    originalDefBytes: Uint8Array,
    info: CharacterInfoFields,
    options?: WasmBridgeOptions,
  ) => Promise<SaveResult>;
  /** Serializes `.air` bytes. Defaults to the real WASM bridge; injectable for testing. */
  saveAir?: (
    originalAirBytes: Uint8Array,
    animations: readonly Animation[],
    options?: WasmBridgeOptions,
  ) => Promise<SaveResult>;
  /** Serializes `.cns` bytes. Defaults to the real WASM bridge; injectable for testing. */
  saveCns?: (
    originalCnsBytes: Uint8Array,
    stateDefs: readonly StateDef[],
    options?: WasmBridgeOptions,
  ) => Promise<SaveResult>;
  /** Serializes `.cmd` bytes. Defaults to the real WASM bridge; injectable for testing. */
  saveCmd?: (
    originalCmdBytes: Uint8Array,
    commandFile: CommandFile,
    options?: WasmBridgeOptions,
  ) => Promise<SaveResult>;
  /** Replays the pending sound edits on the original `.snd`. Defaults to the real `snd` WASM bridge; injectable for testing. */
  buildSnd?: (
    originalSndBytes: Uint8Array,
    edits: readonly SoundEdit[],
    options?: SndBridgeOptions,
  ) => Promise<SaveResult>;
  /** Forwarded to the default `buildSnd` when it isn't overridden. */
  sndBridgeOptions?: SndBridgeOptions;
  /** Writes the sprite sheet with the session's sprite edits. Defaults to a worker for a big sheet, the page for a small one; injectable for testing. */
  saveSheet?: SffSaver;
  /** Decodes sprites of the original sheet (to write them again under a new axis). Defaults to the real WASM bridge; injectable for testing. */
  resolveSpritePixels?: typeof defaultResolveSpritePixels;
  /** Told when the sheet starts to be written (with its size) and when it is done (`null`): the progress of a big one. */
  onSheet?: (sheetBytes: number | null) => void;
  /** Forwarded to whichever default `saveX` wrappers aren't overridden; ignored for an overridden one. */
  bridgeOptions?: ScriptCheckOptions;
}

const DEFAULT_FILE_NAMES: Readonly<Record<ExportFileKind, string>> = {
  def: "character.def",
  air: "character.air",
  cns: "character.cns",
  cmd: "character.cmd",
  zss: "character.zss",
  snd: "character.snd",
  sff: "character.sff",
};

/** The last path segment of `path` (splitting on `/` or `\`), so a referenced field like `"anim/kfm.air"` yields a plain, download-safe file name. */
function baseName(referenced: string): string {
  const trimmed = referenced.trim();
  if (trimmed === "") return "";
  const segments = trimmed.split(/[/\\]/);
  return segments[segments.length - 1];
}

/** `kind`'s exported file name: the character's own referenced field when it names one, `DEFAULT_FILE_NAMES[kind]` otherwise. */
function fileNameFor(kind: ExportFileKind, referenced: string): string {
  const base = baseName(referenced);
  return base !== "" ? base : DEFAULT_FILE_NAMES[kind];
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function toCharacterInfoFields(character: CharacterData): CharacterInfoFields {
  return {
    name: character.name,
    author: character.author,
    spriteFile: character.spriteFile,
    animationFile: character.animationFile,
    soundFile: character.soundFile,
    model: character.model,
    commandFile: character.commandFile,
    constantsFile: character.constantsFile,
    stateCommonFile: character.stateCommonFile,
    stateFiles: character.stateFiles,
    palettes: character.palettes,
  };
}

/** Whether `.cmd` belongs in the export bundle at all: the character had one originally, or the user has added at least one command since. */
function shouldExportCmd(doc: CharacterDocument): boolean {
  return doc.files.cmd !== undefined || doc.commandFile.commands.length > 0;
}

/** Whether the commands are still exactly what the file held when it was loaded. */
function commandsUntouched(doc: CharacterDocument): boolean {
  if (doc.loadedCommandFile === undefined) return false;
  return (
    JSON.stringify(doc.commandFile) === JSON.stringify(doc.loadedCommandFile)
  );
}

function blockedBySerializeError(
  fileKind: ExportFileKind,
  fileName: string,
  message: string,
): ExportResult {
  return {
    ok: false,
    reason: { kind: "serialize-error", fileKind, fileName, message },
  };
}

/** The sheet with the session's sprite edits, or the library's refusal worded for a creator. */
async function writeSheet(
  doc: CharacterDocument,
  options: ExportOptions,
): Promise<SaveResult> {
  const resolve = options.resolveSpritePixels ?? defaultResolveSpritePixels;
  const save = options.saveSheet ?? defaultSaveSheet;
  options.onSheet?.(doc.files.sff.length);
  try {
    // A moved axis is written as the picture the sprite has now, with the new axis.
    const wanted = movedSprites(doc.character.sprites, doc.spriteEdits);
    const pictures = new Map<string, SpritePicture>();
    if (wanted.length > 0) {
      const read = await resolve(
        doc.files.sff,
        wanted,
        null,
        options.bridgeOptions,
      );
      for (const [index, result] of read.entries()) {
        const [group, image] = wanted[index];
        if (!result.ok) {
          return {
            ok: false,
            error: explainSffRefusal(
              `sprite (group ${group}, image ${image}): ${result.error}`,
            ),
          };
        }
        pictures.set(`${group},${image}`, result);
      }
    }
    const { json, buffers } = toSffEdits(
      doc.character.sprites,
      doc.spriteEdits,
      pictures,
    );
    const saved = await save(
      { original: doc.files.sff, editsJSON: json, buffers },
      options.bridgeOptions,
    );
    if (saved.ok) return saved;
    return { ok: false, error: explainSffRefusal(saved.error) };
  } finally {
    options.onSheet?.(null);
  }
}

/** "line 12: unterminated block header", or the message alone when the library names no line. */
export function describeScriptProblem(problem: ScriptProblem): string {
  if (problem.line === null) return problem.message;
  return t("save.scriptProblemAtLine", "line {{line}}: {{message}}", {
    line: String(problem.line),
    message: problem.message,
  });
}

/**
 * Says where the library found the fault, as the code field counts it: the
 * block and the line in that block, not the line of the file. A body can only
 * fail on a line that starts with `[`, so only the blocks that have one are
 * asked; a fault not found in a block is said by the file's own line.
 */
async function locateScriptProblem(
  script: Script,
  problem: ScriptProblem,
  options: ExportOptions,
): Promise<string> {
  const checkBlock =
    options.checkScriptBlock ??
    ((body: string) => checkBlockBody(body, options.bridgeOptions));
  for (const block of script.blocks) {
    if (!/^\[/m.test(block.body)) continue;
    const found = await checkBlock(block.body);
    if (found !== null) {
      return t("save.scriptBlockProblem", "{{block}}, {{problem}}", {
        block: blockTitle(block),
        problem: describeScriptProblem(found),
      });
    }
  }
  return describeScriptProblem(problem);
}

/** Whether the folder had no file of this kind, so the loaded bytes are an empty stand-in. */
function isMissing(doc: CharacterDocument, kind: "air" | "cns"): boolean {
  return doc.unreadable.some((file) => file.kind === kind && file.missing);
}

/**
 * Computes every file Export can currently produce from `doc`, or the one
 * reason it can't. Sprite edits are checked first: if any are pending, this
 * returns blocked immediately without calling any `saveX` function at all
 * (see this module's own doc comment for why). Otherwise `.def`/`.air`/
 * `.cns` are always attempted, in that order, each one's failure stopping
 * the whole export (no partial/corrupt bundle) before the next is even
 * attempted; `.cmd` is attempted only when `shouldExportCmd` says it
 * belongs; each `.zss` the `.def` declares is serialized by `saveZss`.
 */
export async function exportCharacterFiles(
  doc: CharacterDocument,
  options: ExportOptions = {},
): Promise<ExportResult> {
  const saveDefFn = options.saveDef ?? defaultSaveDef;
  const saveAirFn = options.saveAir ?? defaultSaveAir;
  const saveCnsFn = options.saveCns ?? defaultSaveCns;
  const saveCmdFn = options.saveCmd ?? defaultSaveCmd;
  const buildSndFn = options.buildSnd ?? defaultBuildEditedSnd;

  const loadedDefName = doc.files.defFileName ?? "";
  const defFileName = fileNameFor("def", loadedDefName);
  const defResult = await saveDefFn(
    doc.files.def,
    toCharacterInfoFields(doc.character),
    options.bridgeOptions,
  );
  if (!defResult.ok) {
    return blockedBySerializeError("def", defFileName, defResult.error);
  }

  const files: ExportedFile[] = [
    {
      kind: "def",
      fileName: defFileName,
      bytes: defResult.bytes,
      unchanged: bytesEqual(defResult.bytes, doc.files.def),
    },
  ];

  // A `.air` or `.cns` the folder did not have is left out, not written from
  // an empty stand-in: the export dialog named it before this point.
  if (!isMissing(doc, "air")) {
    const airFileName = fileNameFor("air", doc.character.animationFile);
    // The library cannot write an empty animation that is read back as the
    // next one's frames: it is written as those frames, what the user was
    // warned of.
    const airResult = await saveAirFn(
      doc.files.air,
      fillEmptyAnimations(doc.character.animations),
      options.bridgeOptions,
    );
    if (!airResult.ok) {
      return blockedBySerializeError("air", airFileName, airResult.error);
    }
    files.push({
      kind: "air",
      fileName: airFileName,
      bytes: airResult.bytes,
      unchanged: bytesEqual(airResult.bytes, doc.files.air),
    });
  }

  if (!isMissing(doc, "cns")) {
    const cnsFileName = fileNameFor("cns", doc.character.constantsFile);
    const cnsResult = await saveCnsFn(
      doc.files.cns,
      doc.character.stateDefs,
      options.bridgeOptions,
    );
    if (!cnsResult.ok) {
      return blockedBySerializeError("cns", cnsFileName, cnsResult.error);
    }
    files.push({
      kind: "cns",
      fileName: cnsFileName,
      bytes: cnsResult.bytes,
      unchanged: bytesEqual(cnsResult.bytes, doc.files.cns),
    });
  }

  // The sprite sheet, when a sprite was edited and the sheet is the user's own
  // (a stand-in for a damaged one is never written: the export dialog named it).
  // A sheet the folder lacked is written when the `.def` names it, from the sheet that stood in for it.
  const sheetUnreadable = doc.unreadable.some(
    (file) =>
      file.kind === "sff" &&
      (!file.missing || doc.character.spriteFile.trim() === ""),
  );
  if (
    (doc.spriteEdits.length > 0 || doc.files.sffIsNew === true) &&
    !sheetUnreadable
  ) {
    const sffFileName = fileNameFor("sff", doc.character.spriteFile);
    const sheet = await writeSheet(doc, options);
    if (!sheet.ok) {
      return blockedBySerializeError("sff", sffFileName, sheet.error);
    }
    files.push({
      kind: "sff",
      fileName: sffFileName,
      bytes: sheet.bytes,
      unchanged: bytesEqual(sheet.bytes, doc.files.sff),
    });
  }

  if (shouldExportCmd(doc)) {
    const cmdFileName = fileNameFor("cmd", doc.character.commandFile);
    const originalCmdBytes = doc.files.cmd ?? new Uint8Array(0);
    if (doc.files.cmd !== undefined && commandsUntouched(doc)) {
      files.push({
        kind: "cmd",
        fileName: cmdFileName,
        bytes: doc.files.cmd,
        unchanged: true,
      });
    } else {
      const cmdResult = await saveCmdFn(
        originalCmdBytes,
        doc.commandFile,
        options.bridgeOptions,
      );
      if (!cmdResult.ok) {
        return blockedBySerializeError("cmd", cmdFileName, cmdResult.error);
      }
      files.push({
        kind: "cmd",
        fileName: cmdFileName,
        bytes: cmdResult.bytes,
        unchanged:
          doc.files.cmd !== undefined &&
          bytesEqual(cmdResult.bytes, doc.files.cmd),
      });
    }
  }

  if (doc.files.snd) {
    const sndFileName = fileNameFor("snd", doc.character.soundFile);
    // With no pending edit the file is passed through byte for byte, without
    // loading the snd module at all.
    const sndResult =
      doc.soundEdits.length === 0
        ? { ok: true as const, bytes: doc.files.snd }
        : await buildSndFn(
            doc.files.snd,
            doc.soundEdits,
            options.sndBridgeOptions,
          );
    if (!sndResult.ok) {
      return blockedBySerializeError("snd", sndFileName, sndResult.error);
    }
    files.push({
      kind: "snd",
      fileName: sndFileName,
      bytes: sndResult.bytes,
      unchanged: bytesEqual(sndResult.bytes, doc.files.snd),
    });
  }

  const leftOut: LeftOutFile[] = [];
  const scripts = doc.files.scripts ?? [];
  const saveZssFn = options.saveZss ?? defaultSaveZss;
  const checkScriptFn =
    options.checkScript ??
    ((bytes: Uint8Array) => checkScriptText(bytes, options.bridgeOptions));
  for (const script of scripts) {
    const model = doc.character.scripts?.find((s) => s.file === script.key);
    // A script the library could not read is given back as it was.
    if (model === undefined || (model.error ?? "") !== "") {
      files.push({
        kind: "zss",
        fileName: script.fileName,
        bytes: script.bytes,
        unchanged: true,
      });
      continue;
    }
    const saved = await saveZssFn(
      script.bytes,
      model.script,
      options.bridgeOptions,
    );
    if (!saved.ok) {
      // The library reads what it wrote and refuses it: said where the text is, as the field counts.
      leftOut.push({
        fileName: script.fileName,
        message: await locateScriptProblem(
          model.script,
          readScriptError(saved.error),
          options,
        ),
      });
      continue;
    }
    const unchanged = bytesEqual(saved.bytes, script.bytes);
    // What was written must read, or the character would not open with it.
    const problem = unchanged ? null : await checkScriptFn(saved.bytes);
    if (problem !== null) {
      leftOut.push({
        fileName: script.fileName,
        message: await locateScriptProblem(model.script, problem, options),
      });
      continue;
    }
    files.push({
      kind: "zss",
      fileName: script.fileName,
      bytes: saved.bytes,
      unchanged,
    });
  }

  // A single `.zss` the folder held that no state file entry names is given back as it was.
  if (doc.files.zss && scripts.length === 0) {
    files.push({
      kind: "zss",
      fileName: fileNameFor("zss", ""),
      bytes: doc.files.zss,
      unchanged: true,
    });
  }

  return { ok: true, files, leftOut };
}
