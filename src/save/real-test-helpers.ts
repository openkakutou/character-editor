// Shared by the tests that run on real characters of the collection (read in
// place, never copied into this repository).
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import type { GatheredFile } from "../input/folder-entries.ts";

/** The files of a folder, as the folder input gathers them, each one read from disk only when the loader asks. */
export function gather(folder: string): {
  files: GatheredFile[];
  paths: Map<File, string>;
} {
  const files: GatheredFile[] = [];
  const paths = new Map<File, string>();
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      const file = new File([], name);
      paths.set(file, full);
      files.push({
        file,
        relativePath: path.relative(path.dirname(folder), full),
      });
    }
  };
  walk(folder);
  return { files, paths };
}

/** The lines between the common start and the common end of two texts read byte for byte. */
export function changedLines(
  before: Uint8Array,
  after: Uint8Array,
): { was: string[]; now: string[] } {
  const a = Buffer.from(before).toString("latin1").split("\n");
  const b = Buffer.from(after).toString("latin1").split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  return { was: a.slice(start, endA), now: b.slice(start, endB) };
}
