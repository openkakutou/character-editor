// Keeps a `<wuik-viewport>` fitted to its content. `resetToFit()` measures
// the viewport, so called while its section is hidden (every section but one
// is `hidden` in the workspace shell) it fits against a zero-size box and
// leaves the content tiny in a corner. A fit made while hidden is therefore
// repeated once, when the viewport first gets a size.

export interface ViewportFit {
  /** Fits the content now; if the viewport has no size yet, fits again when it gets one. */
  fit(): void;
  /** Stops watching the viewport's size. */
  destroy(): void;
}

function hasSize(viewport: HTMLElement): boolean {
  return viewport.offsetWidth > 0 && viewport.offsetHeight > 0;
}

/**
 * `resetToFit` is called through an optional chaining guard: this project's
 * test environment never registers the kit's custom elements against a plain
 * `document.createElement` mount (see docs/testing.md).
 */
function resetToFit(viewport: HTMLElement): void {
  (viewport as unknown as { resetToFit?: () => void }).resetToFit?.();
}

export function createViewportFit(viewport: HTMLElement): ViewportFit {
  let pending = false;
  const observer =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => {
          if (!pending || !hasSize(viewport)) return;
          pending = false;
          resetToFit(viewport);
        })
      : null;
  observer?.observe(viewport);

  return {
    fit() {
      resetToFit(viewport);
      pending = !hasSize(viewport);
    },
    destroy() {
      observer?.disconnect();
    },
  };
}
