import { beforeAll, describe, expect, it } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { createHomeView } from "./home-view.ts";
import { SECTION_IDS } from "./sections.ts";

beforeAll(async () => {
  await initAppI18n();
});

function mountHome(): HTMLElement {
  const home = createHomeView({
    fileInput: { onLoaded: () => undefined },
    wizard: { onCreated: () => undefined },
  });
  document.body.appendChild(home.element);
  return home.element;
}

describe("home view", () => {
  it("says what the editor does in one sentence and what each section is for", () => {
    const root = mountHome();

    expect(root.querySelector(".home__hint")?.textContent).toBe(
      "Open a MUGEN or Ikemen GO character folder to change it, or start a new one.",
    );
    const lines = Array.from(
      root.querySelectorAll(".home__sections li"),
      (li) => li.textContent,
    );
    expect(lines).toHaveLength(SECTION_IDS.length);
    expect(lines[0]).toBe(
      "Identity: Name, author and the files that make up the character.",
    );
    expect(lines.at(-1)).toBe(
      "Save: Review the problems found, then save the character files.",
    );
  });

  it("tells that changes leave the browser as downloaded files", () => {
    const root = mountHome();

    expect(root.querySelector(".home__note")?.textContent).toBe(
      "Nothing is uploaded. Saving downloads the changed files, to put back in the character's folder.",
    );
  });
});
