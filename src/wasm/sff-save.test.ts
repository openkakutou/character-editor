import { afterEach, describe, expect, it, vi } from "vitest";
import { WORKER_FROM_BYTES, saveSheet } from "./sff-save.ts";

interface Sent {
  request: {
    original: Uint8Array;
    editsJSON: string;
    buffers: Uint8Array[];
    wasmExecUrl: string;
    wasmUrl: string;
  };
  transfer: Transferable[];
}

/** A worker that answers at once with the bytes it was sent back, as `saveSff` would for no edit. */
function stubWorker(sent: Sent[]) {
  let terminated = 0;
  class FakeWorker {
    onmessage: ((event: MessageEvent) => void) | null = null;
    onerror: ((event: ErrorEvent) => void) | null = null;
    postMessage(request: Sent["request"], transfer: Transferable[]): void {
      sent.push({ request, transfer });
      queueMicrotask(() =>
        this.onmessage?.({
          data: { ok: true, result: { ok: true, bytes: new Uint8Array([9]) } },
        } as MessageEvent),
      );
    }
    terminate(): void {
      terminated++;
    }
  }
  vi.stubGlobal("Worker", FakeWorker);
  return () => terminated;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("saveSheet", () => {
  it("sends a big sheet to a worker as a copy, so that the page keeps its own, with the module's addresses made absolute", async () => {
    const sent: Sent[] = [];
    const terminated = stubWorker(sent);
    const original = new Uint8Array(WORKER_FROM_BYTES);
    original[0] = 7;
    const picture = new Uint8Array([1, 2, 3, 4]);

    const result = await saveSheet({
      original,
      editsJSON: "[]",
      buffers: [picture],
    });

    expect(result).toEqual({ ok: true, bytes: new Uint8Array([9]) });
    expect(sent).toHaveLength(1);
    const { request, transfer } = sent[0];
    expect(request.original === original).toBe(false);
    expect(request.original[0]).toBe(7);
    // The page still holds its sheet and its pictures: the worker got copies, which it owns.
    expect(original.byteLength).toBe(WORKER_FROM_BYTES);
    expect(picture.byteLength).toBe(4);
    // Compared by identity: `toEqual` lists the 16 MB byte by byte and runs out of memory.
    expect(transfer).toHaveLength(2);
    expect(transfer[0] === request.original.buffer).toBe(true);
    expect(transfer[1] === request.buffers[0].buffer).toBe(true);
    expect(request.wasmUrl).toMatch(/^https?:\/\/.*\/wasm\/character\.wasm$/);
    expect(request.wasmExecUrl).toMatch(/^https?:\/\/.*\/wasm\/wasm_exec\.js$/);
    expect(terminated()).toBe(1);
  });

  it("does not start a worker for a sheet below the size where the write is felt", async () => {
    const sent: Sent[] = [];
    stubWorker(sent);
    const result = await saveSheet(
      {
        original: new Uint8Array(WORKER_FROM_BYTES - 1),
        editsJSON: "[]",
        buffers: [],
      },
      {
        fetchWasmExecSource: async () =>
          "throw new Error('no engine in this test')",
      },
    ).catch((error: unknown) => error);
    expect(sent).toHaveLength(0);
    expect(result).toBeInstanceOf(Error);
  });

  it("gives the worker's refusal as the result, and its failure as an error", async () => {
    class Refusing {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      postMessage(): void {
        queueMicrotask(() =>
          this.onmessage?.({
            data: { ok: false, error: "no engine" },
          } as MessageEvent),
        );
      }
      terminate(): void {}
    }
    vi.stubGlobal("Worker", Refusing);
    await expect(
      saveSheet({
        original: new Uint8Array(WORKER_FROM_BYTES),
        editsJSON: "[]",
        buffers: [],
      }),
    ).rejects.toThrow("no engine");
  });
});
