// Asks the `character` module whether the text of a `.zss` file reads. The
// library parses a script's structure only (block headers; a body is raw,
// unevaluated text), so what it can refuse is a line that starts a block it is
// not: `[` that is no `[Statedef …]` or `[Function …]` header, or a header
// never closed. The check is a load of a probe character with the text as its
// one state script, so it is the library's own parser, not a copy of it.
import { defaultFetchBlankSffBytes } from "../wasm/blank-sheet.ts";
import { type WasmBridgeOptions, loadCharacter } from "../wasm/bridge.ts";

export interface ScriptProblem {
  /** The line of the text the library names, from 1; null when it names none. */
  line: number | null;
  /** The library's sentence without its prefixes. */
  message: string;
}

export interface ScriptCheckOptions extends WasmBridgeOptions {
  /** Fetches the blank sprite sheet the probe character needs. Defaults to the bundled one. */
  fetchBlankSffBytes?: () => Promise<Uint8Array>;
}

const PROBE_DEF = new Uint8Array(
  new TextEncoder().encode("[Info]\nname = probe\n[Files]\nst = probe.zss\n"),
);
const NOTHING = new Uint8Array(0);
let blankSheet: Promise<Uint8Array> | null = null;

export function blankSheetBytes(
  options: ScriptCheckOptions,
): Promise<Uint8Array> {
  if (blankSheet === null) {
    blankSheet = (options.fetchBlankSffBytes ?? defaultFetchBlankSffBytes)();
    blankSheet.catch(() => {
      blankSheet = null;
    });
  }
  return blankSheet;
}

/** Forgets the fetched sheet, for tests. */
export function resetScriptCheckForTests(): void {
  blankSheet = null;
}

/** The library's message without "character: parsing state script file …:" and "zss:", and the line it names. */
export function readScriptError(error: string): ScriptProblem {
  const trimmed = error
    .replace(
      /^character: the saved state script file cannot be read again: /,
      "",
    )
    .replace(/^character: [^:]*"[^"]*": /, "");
  const located = /^zss: line (\d+): (.*)$/s.exec(trimmed);
  if (located === null) {
    return { line: null, message: trimmed.replace(/^zss: /, "") };
  }
  return { line: Number(located[1]), message: located[2] };
}

/** `null` when the library reads `bytes` as a `.zss` file, else what it says. */
export async function checkScriptText(
  bytes: Uint8Array,
  options: ScriptCheckOptions = {},
): Promise<ScriptProblem | null> {
  const loaded = await loadCharacter(
    PROBE_DEF,
    NOTHING,
    await blankSheetBytes(options),
    NOTHING,
    { ...options, stateFiles: { "probe.zss": bytes } },
  );
  if (!loaded.ok) return readScriptError(loaded.error);
  const error = loaded.character.scripts?.[0]?.error ?? "";
  if (error === "") return null;
  return readScriptError(error);
}

/** The same for the body of one block alone: the line is counted in the body, from 1. */
export async function checkBlockBody(
  body: string,
  options: ScriptCheckOptions = {},
): Promise<ScriptProblem | null> {
  const text = new Uint8Array(
    new TextEncoder().encode(`[Statedef 0]\n${body}`),
  );
  const problem = await checkScriptText(text, options);
  if (problem === null || problem.line === null) return problem;
  return { ...problem, line: problem.line - 1 };
}
