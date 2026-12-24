// The Export section's body (UX flow 001, step 5): every problem found, each
// with a way to reach the faulty element, then the files that would be
// exported. The Export button itself lives in the toolbar.
import { onLocaleChange, t } from "../i18n/i18n.ts";
import { tCount } from "../i18n/plural.ts";
import { createProblemView } from "../problems/problem-view.ts";
import type { ExportController } from "../save/export-controller.ts";
import type { ValidationIssue } from "../validation/character-validation.ts";
import type { ValidationStore } from "../validation/validation-store.ts";
import { sectionTitle } from "./section-text.ts";
import { sheetProgressText } from "./sheet-progress.ts";

export interface OutputSectionOptions {
  validation: ValidationStore;
  controller: ExportController;
  /** Takes the user to the faulty element of `issue`. */
  onGoToIssue: (issue: ValidationIssue) => void;
}

function severityLabel(issue: ValidationIssue): string {
  return issue.severity === "error"
    ? t("output.severity.error", "Error")
    : t("output.severity.warning", "Warning");
}

/** Renders the section into `root` and keeps it current; returns a function that stops that. */
export function renderOutputSection(
  root: HTMLElement,
  options: OutputSectionOptions,
): () => void {
  const { validation, controller } = options;
  root.replaceChildren();
  root.classList.add("output-section");

  const problemsHeading = document.createElement("h2");

  problemsHeading.className = "editor-title";
  const summary = document.createElement("p");
  summary.className = "output-section__summary";
  const problemList = document.createElement("ul");
  problemList.className = "output-section__problems";
  const filesHeading = document.createElement("h2");
  filesHeading.className = "editor-title";
  const filesNote = document.createElement("p");
  filesNote.className = "output-section__note";
  const fileList = document.createElement("ul");
  fileList.className = "output-section__files";
  root.append(
    problemsHeading,
    summary,
    problemList,
    filesHeading,
    filesNote,
    fileList,
  );

  function render(): void {
    problemsHeading.textContent = t("output.problems", "Problems");
    filesHeading.textContent = t("output.files", "Files to export");

    const issues = validation.issues;
    const totals = validation.totals();
    if (issues.length === 0) {
      summary.textContent = validation.hasRun
        ? t("output.noProblem", "No problem found.")
        : "";
    } else {
      summary.textContent = [
        tCount("output.errors", totals.errors, {
          one: "{{count}} error",
          other: "{{count}} errors",
        }),
        tCount("output.warnings", totals.warnings, {
          one: "{{count}} warning",
          other: "{{count}} warnings",
        }),
      ].join(", ");
    }

    // The errors first: what blocks the save is not to be found below the warnings.
    const errorsFirst = [
      ...issues.filter((issue) => issue.severity === "error"),
      ...issues.filter((issue) => issue.severity !== "error"),
    ];
    problemList.replaceChildren(
      ...errorsFirst.map((issue) => {
        const item = document.createElement("li");
        item.className = `output-section__problem output-section__problem--${issue.severity}`;
        item.dataset.issue = issue.id;
        const badge = document.createElement("wuik-badge");
        badge.setAttribute(
          "variant",
          issue.severity === "error" ? "error" : "warning",
        );
        badge.setAttribute("label", severityLabel(issue));
        const text = document.createElement("span");
        text.className = "output-section__message";
        text.textContent = t("output.issueLine", "{{section}} — {{message}}", {
          section: sectionTitle(issue.section),
          message: issue.message,
        });
        item.append(badge, text);
        if (issue.problem?.detail) {
          // The raw text of a failure is available, never the message itself.
          item.appendChild(
            createProblemView(issue.problem, { detailsOnly: true }).element,
          );
        }
        if (issue.section !== "output") {
          const go = document.createElement("wuik-button");
          go.setAttribute("variant", "secondary");
          go.dataset.action = "go-to-issue";
          go.textContent = t("output.goTo", "Go to problem");
          go.setAttribute(
            "aria-label",
            t("output.goToLabel", "Go to problem: {{message}}", {
              message: issue.message,
            }),
          );
          go.addEventListener("click", () => options.onGoToIssue(issue));
          item.appendChild(go);
        }
        return item;
      }),
    );

    const files = controller.files;
    const sheetBytes = controller.sheetBytes;
    if (sheetBytes !== null) {
      // A big sprite sheet takes seconds to write: said, with a progress, while the page stays usable.
      filesNote.textContent = sheetProgressText(sheetBytes);
      const progress = document.createElement("wuik-progress");
      progress.setAttribute("label", filesNote.textContent);
      fileList.replaceChildren(progress);
      return;
    }
    if (files === null) {
      // Not computed yet is not the same as blocked.
      const blocked = issues.some((i) => i.section === "output");
      filesNote.textContent = blocked
        ? t(
            "output.noFiles",
            "The files cannot be prepared until the problem above is fixed.",
          )
        : t("output.preparing", "Preparing files…");
      fileList.replaceChildren();
      return;
    }
    filesNote.textContent = t(
      "output.filesNote",
      "Use Save in the toolbar to download all of them.",
    );
    fileList.replaceChildren(
      ...files.map((file) => {
        const item = document.createElement("li");
        item.className = "output-section__file";
        const name = document.createElement("span");
        name.textContent = t(
          "save.fileNameWithStatus",
          "{{fileName}} ({{status}})",
          {
            fileName: file.fileName,
            status: file.unchanged
              ? t("save.unchanged", "unchanged")
              : t("save.modified", "modified"),
          },
        );
        const download = document.createElement("wuik-button");
        download.setAttribute("variant", "secondary");
        download.dataset.action = "download-file";
        download.textContent = t("save.download", "Download");
        download.setAttribute(
          "aria-label",
          t("save.downloadFile", "Download {{fileName}}", {
            fileName: file.fileName,
          }),
        );
        download.addEventListener("click", () => controller.download(file));
        item.append(name, download);
        return item;
      }),
    );
  }

  render();
  const stops = [
    validation.subscribe(render),
    controller.subscribe(render),
    onLocaleChange(render),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
