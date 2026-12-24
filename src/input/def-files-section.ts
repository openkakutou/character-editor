// A deliberately minimal, narrow read of a `.def` file's own `[Files]`
// section — just enough to learn which sibling filenames it references
// (`sprite`/`anim`/`cns`/`cmd`), so a folder-based load (backlog item 014)
// can look those exact names up in the already-gathered folder listing
// before calling the real WASM `loadCharacter` bridge, which itself
// requires all four required files' bytes at once and so cannot answer
// "what does this .def reference" on its own. Mirrors the `character` Go
// library's own `def.Parse` key-to-field mapping exactly (see
// github.com/openkakutou/character's `def/parser.go`), but nothing else
// about `.def`'s grammar (comments, `[Info]`, palette/state-file lists) is
// reimplemented — see
// .vibe/decisions/016-folder-only-input-def-files-parse-and-ported-resolution.md.

/** The `.def` [Files] references this app needs to resolve a folder-loaded character. */
export interface DefFileReferences {
  spriteFile: string;
  animationFile: string;
  constantsFile: string;
  commandFile: string;
  soundFile: string;
  modelFile: string;
}

const KEY_TO_FIELD: Readonly<Record<string, keyof DefFileReferences>> = {
  sprite: "spriteFile",
  anim: "animationFile",
  cns: "constantsFile",
  cmd: "commandFile",
  sound: "soundFile",
  model: "modelFile",
};

/**
 * Reads only the `[Files]` section's `sprite`/`anim`/`cns`/`cmd`/`sound`/`model` keys from a
 * `.def` file's text, case-insensitively for both the section name and the
 * keys (as real `.def` files are authored). Any other section or key is
 * ignored. A key not present in the file is left as an empty string, the
 * same "not referenced" meaning `character`'s own parser gives it.
 */
export function parseDefFileReferences(defText: string): DefFileReferences {
  const result: DefFileReferences = {
    spriteFile: "",
    animationFile: "",
    constantsFile: "",
    commandFile: "",
    soundFile: "",
    modelFile: "",
  };

  let inFilesSection = false;
  // `character`'s parser, like Ikemen GO, reads only the first [Files] section.
  let filesSectionSeen = false;
  // `character`'s parser keeps the first value of a key repeated in a section.
  const seenFields = new Set<keyof DefFileReferences>();

  for (const rawLine of defText.split(/\r\n|\r|\n/)) {
    const line = rawLine.trim();
    if (line === "") continue;

    const sectionMatch = line.match(/^\[([^\]]*)\]/);
    if (sectionMatch) {
      const isFiles = sectionMatch[1].trim().toLowerCase() === "files";
      inFilesSection = isFiles && !filesSectionSeen;
      if (isFiles) filesSectionSeen = true;
      continue;
    }

    if (!inFilesSection) continue;

    const separatorIndex = line.indexOf("=");
    if (separatorIndex === -1) continue;

    const key = line.slice(0, separatorIndex).trim().toLowerCase();
    const field = KEY_TO_FIELD[key];
    if (!field) continue;
    if (seenFields.has(field)) continue;
    seenFields.add(field);

    // A trailing `;`-prefixed comment is real .def syntax, same as `.cns`/`.air`.
    const rawValue = line.slice(separatorIndex + 1).split(";")[0] ?? "";
    result[field] = unquote(rawValue.trim());
  }

  return result;
}

/** Removes a matching pair of surrounding double quotes, as `character`'s `unquote` does. */
function unquote(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1);
  }
  return value;
}

const PALETTE_KEY = /^pal(\d+)$/;

/**
 * The palette file a character is drawn with before anyone picks another, as
 * Ikemen GO draws player one: palette 1, which is what a quick versus asks for
 * (`system.go` l.6523, `selectPalno := 1`) and what the first button of the
 * select screen maps to (`start.lua`); when no `pal1` is named, the lowest
 * numbered one (`char.go` l.4888-4906, "roll over to the first available one").
 * `pal.defaults` is not read: the engine uses it only for a slot nobody chose a
 * colour for (`start.lua`, "default palette for AI or no-input selection"). The
 * same rule as character-viewer-web's decision 031. `null` when the `.def`
 * names none; the `pal` keys may come in any order.
 */
export function defaultPaletteFile(defText: string): string | null {
  const byNumber = new Map<number, string>();
  let inFilesSection = false;

  for (const rawLine of defText.split(/\r\n|\r|\n/)) {
    const line = rawLine.trim();
    const sectionMatch = line.match(/^\[([^\]]*)\]/);
    if (sectionMatch) {
      inFilesSection = sectionMatch[1].trim().toLowerCase() === "files";
      continue;
    }
    if (!inFilesSection) continue;
    const separatorIndex = line.indexOf("=");
    if (separatorIndex === -1) continue;
    const key = line.slice(0, separatorIndex).trim().toLowerCase();
    const value = (line.slice(separatorIndex + 1).split(";")[0] ?? "").trim();
    if (value === "") continue;
    const match = key.match(PALETTE_KEY);
    if (match === null) continue;
    const number = Number(match[1]);
    if (!byNumber.has(number)) byNumber.set(number, value);
  }

  const first = byNumber.get(1);
  if (first !== undefined) return first;
  if (byNumber.size === 0) return null;
  const lowest = Math.min(...byNumber.keys());
  return byNumber.get(lowest) ?? null;
}
