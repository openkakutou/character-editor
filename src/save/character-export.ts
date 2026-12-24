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
import { t } from "../i18n/i18n.ts";
import {
  type ScriptCheckOptions,
  type ScriptProblem,
  checkScriptText,
} from "../scripts/script-check.ts";
import { buildEditedSnd as defaultBuildEditedSnd } from "../sounds/sound-editing.ts";
import type { SoundEdit } from "../sounds/sound-edits.ts";
import type { SpriteEdit } from "../sprites/sprite-edits.ts";
import {
  type SaveResult,
  type WasmBridgeOptions,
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

/** The file kinds Export can ever produce -- a subset of `FileKind` (no `sff`, since it's never reserialized). */
export type ExportFileKind = "def" | "air" | "cns" | "cmd" | "zss" | "snd";

/** One file ready to be offered as a download. */
export interface ExportedFile {
  kind: ExportFileKind;
  fileName: string;
  bytes: Uint8Array;
  /** True when `bytes` is byte-for-byte identical to what was originally loaded . */
  unchanged: boolean;
}

/** One or more pending sprite edits can't yet be written back to a `.sff` file -- see this module's own doc comment. */
export interface PendingSpriteEditsBlockedReason {
  kind: "pending-sprite-edits";
  edits: readonly SpriteEdit[];
}

/** A `saveX` WASM call itself rejected the edited data (e.g. a value out of the format's valid range). */
export interface SerializeErrorBlockedReason {
  kind: "serialize-error";
  fileKind: ExportFileKind;
  fileName: string;
  message: string;
}

export type ExportBlockedReason =
  | PendingSpriteEditsBlockedReason
  | SerializeErrorBlockedReason;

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

function spriteEditVerb(kind: SpriteEdit["kind"]): string {
  switch (kind) {
    case "add":
      return t("save.spriteEditAdded", "added");
    case "replace":
      return t("save.spriteEditReplaced", "replaced");
    case "delete":
      return t("save.spriteEditDeleted", "deleted");
  }
}

/** A short, human-readable description of one pending sprite edit, for the blocked-export message. */
export function describeSpriteEdit(edit: SpriteEdit): string {
  return t(
    "save.spriteEditDescription",
    "sprite (group {{group}}, image {{image}}) {{verb}}",
    {
      group: String(edit.group),
      image: String(edit.image),
      verb: spriteEditVerb(edit.kind),
    },
  );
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

/** "line 12: unterminated block header", or the message alone when the library names no line. */
export function describeScriptProblem(problem: ScriptProblem): string {
  if (problem.line === null) return problem.message;
  return t("save.scriptProblemAtLine", "line {{line}}: {{message}}", {
    line: String(problem.line),
    message: problem.message,
  });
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
  if (doc.spriteEdits.length > 0) {
    return {
      ok: false,
      reason: { kind: "pending-sprite-edits", edits: doc.spriteEdits },
    };
  }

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
      leftOut.push({ fileName: script.fileName, message: saved.error });
      continue;
    }
    const unchanged = bytesEqual(saved.bytes, script.bytes);
    // What was written must read, or the character would not open with it.
    const problem = unchanged ? null : await checkScriptFn(saved.bytes);
    if (problem !== null) {
      leftOut.push({
        fileName: script.fileName,
        message: describeScriptProblem(problem),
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
