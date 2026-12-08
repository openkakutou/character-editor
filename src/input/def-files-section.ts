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
