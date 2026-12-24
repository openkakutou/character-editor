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
