// Writes a sprite sheet away from the page: a sheet of 100 MB takes seconds in
// the library, and the page must stay alive meanwhile (see `sff-save.ts`). The
// worker has its own instance of the `character` module, loaded from the
// absolute addresses the page sends, and answers once.
import { type SaveResult, saveSff } from "./bridge.ts";

export interface SffWorkerRequest {
  original: Uint8Array;
  editsJSON: string;
  buffers: Uint8Array[];
  wasmExecUrl: string;
  wasmUrl: string;
}

export type SffWorkerReply =
  | { ok: true; result: SaveResult }
  | { ok: false; error: string };

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`failed to fetch ${url}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

self.onmessage = async (event: MessageEvent<SffWorkerRequest>) => {
  const { original, editsJSON, buffers, wasmExecUrl, wasmUrl } = event.data;
  try {
    const result = await saveSff(original, editsJSON, buffers, {
      fetchWasmExecSource: async () =>
        new TextDecoder().decode(await fetchBytes(wasmExecUrl)),
      fetchWasmBytes: () => fetchBytes(wasmUrl),
    });
    const reply: SffWorkerReply = { ok: true, result };
    const transfer = result.ok ? [result.bytes.buffer as ArrayBuffer] : [];
    (self as unknown as Worker).postMessage(reply, transfer);
  } catch (error) {
    const reply: SffWorkerReply = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
    (self as unknown as Worker).postMessage(reply);
  }
};
