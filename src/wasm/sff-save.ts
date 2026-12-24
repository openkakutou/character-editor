// Writes a sprite sheet with its edits, in a worker when the sheet is big: the
// library does the whole sheet in one call, so a large one (100 MB and more)
// would freeze the page for seconds. Measured in Chromium (docs/testing.md): on
// the page a sheet of 96 MB freezes it for about 1.0 to 1.3 s and one of 236 MB
// for about 1.2 to 1.4 s, about 10 ms a megabyte; in a worker the freeze is 0.3
// to 0.5 s (the copy of the sheet sent to it) and the page keeps running for the
// rest. A sheet below `WORKER_FROM_BYTES` (about 200 ms on the page) is written
// on the page, where the module is already loaded.
import {
  DEFAULT_WASM_BINARY_URL,
  DEFAULT_WASM_EXEC_URL,
  type SaveResult,
  type WasmBridgeOptions,
  saveSff,
} from "./bridge.ts";
import type { SffWorkerReply, SffWorkerRequest } from "./sff-worker.ts";

/** The input of one write: the original sheet (sent once), the edits, the pictures they point to. */
export interface SffSaveRun {
  original: Uint8Array;
  editsJSON: string;
  buffers: Uint8Array[];
}

/** Writes the sheet; `onWorking` says when the write starts and ends, for a progress. */
export type SffSaver = (
  run: SffSaveRun,
  options?: WasmBridgeOptions,
) => Promise<SaveResult>;

/** A sheet from this size is written in a worker. */
export const WORKER_FROM_BYTES = 16 * 1024 * 1024;

function absolute(url: string): string {
  return new URL(url, document.baseURI).href;
}

function saveInWorker(run: SffSaveRun): Promise<SaveResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./sff-worker.ts", import.meta.url), {
      type: "module",
    });
    function done(): void {
      worker.terminate();
    }
    worker.onmessage = (event: MessageEvent<SffWorkerReply>) => {
      done();
      if (event.data.ok) resolve(event.data.result);
      else reject(new Error(event.data.error));
    };
    worker.onerror = (event) => {
      done();
      reject(new Error(event.message || "the sprite sheet worker failed"));
    };
    // Copies: the page keeps the sheet and the pictures (a later save, an undo).
    const original = run.original.slice();
    const buffers = run.buffers.map((buffer) => buffer.slice());
    const request: SffWorkerRequest = {
      original,
      editsJSON: run.editsJSON,
      buffers,
      wasmExecUrl: absolute(DEFAULT_WASM_EXEC_URL),
      wasmUrl: absolute(DEFAULT_WASM_BINARY_URL),
    };
    worker.postMessage(request, [
      original.buffer as ArrayBuffer,
      ...buffers.map((buffer) => buffer.buffer as ArrayBuffer),
    ]);
  });
}

export const saveSheet: SffSaver = (run, options = {}) => {
  if (
    typeof Worker === "undefined" ||
    run.original.length < WORKER_FROM_BYTES
  ) {
    return saveSff(run.original, run.editsJSON, run.buffers, options);
  }
  return saveInWorker(run);
};
