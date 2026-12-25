import { commentTitle } from "../editors/state-naming.ts";
// The text of one `.cns` state as its file will have it (item 034): the states
// are saved by the library, then it says where each one stands in the saved
// bytes (`stateSpans`), so what is shown is what the file will hold, an edit
// not yet saved included.
import { type WasmBridgeOptions, saveCns, stateSpans } from "../wasm/bridge.ts";
import type { StateDef } from "../wasm/types.ts";

function linesOf(bytes: Uint8Array): string[] {
  const text = new TextDecoder("utf-8").decode(bytes);
  // A byte order mark is not a line; CRLF, LF and a lone CR end a line.
  const withoutMark = text.startsWith("\uFEFF") ? text.slice(1) : text;
  return withoutMark.split(/\r\n|\r|\n/);
}

/**
 * The lines of state number `index` (its place among `stateDefs`), the comment
 * lines just above its header included (the blank ones around it left out), or null when the file holds no such
 * state or cannot be read.
 */
export async function readStateText(
  originalCnsBytes: Uint8Array,
  stateDefs: readonly StateDef[],
  index: number,
  options: WasmBridgeOptions = {},
): Promise<string | null> {
  const saved = await saveCns(originalCnsBytes, stateDefs, options);
  if (!saved.ok) return null;
  const spans = await stateSpans(saved.bytes, options);
  if (!spans.ok) return null;
  const span = spans.spans.find(
    (candidate) => candidate.kind === "state" && candidate.index === index,
  );
  if (span === undefined) return null;
  const lines = linesOf(saved.bytes).slice(span.startLine - 1, span.endLine);
  while (lines.length > 0 && lines[0].trim() === "") lines.shift();
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();
  return lines.join("\n");
}

/**
 * The comment above each state of a `.cns` file, by state number, for naming
 * the states in the list. Read from the file as it was opened; a state with no
 * comment that says something is left out.
 */
export async function readStateTitles(
  cnsBytes: Uint8Array,
  options: WasmBridgeOptions = {},
): Promise<Map<number, string>> {
  const titles = new Map<number, string>();
  const spans = await stateSpans(cnsBytes, options);
  if (!spans.ok) return titles;
  const lines = linesOf(cnsBytes);
  for (const span of spans.spans) {
    if (span.kind !== "state") continue;
    const above = lines.slice(span.startLine - 1, span.headerLine - 1);
    const title = commentTitle(above);
    if (title !== null && !titles.has(span.number))
      titles.set(span.number, title);
  }
  return titles;
}
