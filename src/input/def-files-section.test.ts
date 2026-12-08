import { describe, expect, it } from "vitest";
import { parseDefFileReferences } from "./def-files-section.ts";

describe("parseDefFileReferences", () => {
  it("reads the sprite/anim/cns/cmd/sound keys from a [Files] section, ignoring [Info] and unrelated keys", () => {
    const src = `[Info]
name = "Kung Fu Man"
author = "Elecbyte"

[Files]
cmd = kfm.cmd
cns = kfm.cns
sprite = kfm.sff
anim = kfm.air
sound = kfm.snd
model = kfm.glb
st1 = kfm_extra1.st
pal1 = kfm1.act
`;

    expect(parseDefFileReferences(src)).toEqual({
      spriteFile: "kfm.sff",
      animationFile: "kfm.air",
      constantsFile: "kfm.cns",
      commandFile: "kfm.cmd",
      soundFile: "kfm.snd",
      modelFile: "kfm.glb",
    });
  });

  it("matches the section/key names case-insensitively, as real .def files do", () => {
    const src = `[FILES]
SPRITE = Kfm.SFF
Anim = kfm.AIR
CNS = kfm.CNS
Model = Kfm.GLB ; the 3D model
`;

    expect(parseDefFileReferences(src)).toEqual({
      spriteFile: "Kfm.SFF",
      animationFile: "kfm.AIR",
      constantsFile: "kfm.CNS",
      commandFile: "",
      soundFile: "",
      modelFile: "Kfm.GLB",
    });
  });

  it("leaves a key empty when the [Files] section doesn't set it (e.g. no .cmd referenced at all)", () => {
    const src = `[Files]
sprite = kfm.sff
anim = kfm.air
cns = kfm.cns
`;

    expect(parseDefFileReferences(src)).toEqual({
      spriteFile: "kfm.sff",
      animationFile: "kfm.air",
      constantsFile: "kfm.cns",
      commandFile: "",
      soundFile: "",
      modelFile: "",
    });
  });

  it("returns every field empty when there is no [Files] section at all", () => {
    const src = `[Info]
name = "No Files Section"
`;

    expect(parseDefFileReferences(src)).toEqual({
      spriteFile: "",
      animationFile: "",
      constantsFile: "",
      commandFile: "",
      soundFile: "",
      modelFile: "",
    });
  });

  it("ignores a same-named key that appears outside the [Files] section", () => {
    const src = `[Info]
sprite = not-a-files-entry.sff

[Files]
sprite = kfm.sff
`;

    expect(parseDefFileReferences(src).spriteFile).toBe("kfm.sff");
  });

  it("keeps the first value of a key repeated in the [Files] section, like the character parser", () => {
    const src = `[Files]
sprite = first.sff
anim = first.air
model = first.glb
sprite = second.sff
anim = second.air
model = second.glb
`;

    const references = parseDefFileReferences(src);
    expect(references.spriteFile).toBe("first.sff");
    expect(references.animationFile).toBe("first.air");
    expect(references.modelFile).toBe("first.glb");
  });
  it("reads only the first [Files] section, like the character parser", () => {
    const src = `[Files]
sprite = kfm.sff
[Files]
cmd = missing.cmd
model = hero.glb
`;

    const references = parseDefFileReferences(src);
    expect(references.spriteFile).toBe("kfm.sff");
    expect(references.commandFile).toBe("");
    expect(references.modelFile).toBe("");
  });

  it("removes a pair of double quotes around a file name, like the character parser", () => {
    const src = `[Files]
sprite = "kfm.sff"   ; quoted
model = "hero
anim = "
`;

    const references = parseDefFileReferences(src);
    expect(references.spriteFile).toBe("kfm.sff");
    expect(references.modelFile).toBe('"hero');
    expect(references.animationFile).toBe('"');
  });
});
