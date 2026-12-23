// A list of kit rows (`wuik-list-row`) as one tab stop: the row last used is
// the only one in the tab order, the arrow keys, Home and End move between the
// rows, and typing the start of a number or a name goes to the next row that
// has it. The rows are the ones the list holds when a key is pressed, so a
// list built again, or one that shows and hides rows, needs nothing more.
const ROW_SELECTOR = "wuik-list-row";
/** A pause this long between two keys starts a new search. */
const TYPE_AHEAD_RESET_MS = 700;

function innerButton(row: HTMLElement): HTMLButtonElement | null {
  return row.shadowRoot?.querySelector("button") ?? null;
}

/** Whether a part of the list between the row and the list itself is hidden: a hidden screen around the whole list does not count. */
function hiddenInsideList(row: HTMLElement, list: HTMLElement): boolean {
  let part = row.parentElement;
  while (part !== null && part !== list) {
    if (part.hidden) return true;
    part = part.parentElement;
  }
  return false;
}

function visibleRows(list: HTMLElement): HTMLElement[] {
  const rows = [...list.querySelectorAll<HTMLElement>(ROW_SELECTOR)];
  return rows.filter((row) => !hiddenInsideList(row, list));
}

/** The words of a row's text, lower case: "State 200 (type: S)" gives state, 200, type, s. */
function wordsOf(row: HTMLElement): string[] {
  const text = (row.textContent ?? "").toLowerCase();
  return text.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
}

export function attachListNavigation(list: HTMLElement): void {
  let current: HTMLElement | null = null;
  let typed = "";
  let typedAt = 0;

  function tabStopRow(rows: HTMLElement[]): HTMLElement | null {
    if (current !== null && rows.includes(current)) return current;
    return rows[0] ?? null;
  }

  function paint(): void {
    const rows = visibleRows(list);
    const stop = tabStopRow(rows);
    for (const row of list.querySelectorAll<HTMLElement>(ROW_SELECTOR)) {
      const button = innerButton(row);
      if (button) button.tabIndex = row === stop ? 0 : -1;
    }
  }

  function moveTo(row: HTMLElement): void {
    current = row;
    paint();
    innerButton(row)?.focus();
  }

  function rowOfEvent(event: Event): HTMLElement | null {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return null;
    return target.closest<HTMLElement>(ROW_SELECTOR);
  }

  function typeAhead(rows: HTMLElement[], from: number, key: string): void {
    const now = Date.now();
    if (now - typedAt > TYPE_AHEAD_RESET_MS) typed = "";
    typedAt = now;
    typed += key.toLowerCase();
    // A new search starts after the current row; one that goes on may stay on it.
    const start = typed.length === 1 ? from + 1 : from;
    for (let step = 0; step < rows.length; step += 1) {
      const row = rows[(start + step) % rows.length] as HTMLElement;
      if (wordsOf(row).some((word) => word.startsWith(typed))) {
        moveTo(row);
        return;
      }
    }
  }

  list.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const row = rowOfEvent(event);
    if (row === null) return;
    const rows = visibleRows(list);
    const from = rows.indexOf(row);
    if (from < 0) return;
    const last = rows.length - 1;
    let next: number;
    if (event.key === "ArrowDown") next = Math.min(from + 1, last);
    else if (event.key === "ArrowUp") next = Math.max(from - 1, 0);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else if (event.key.length === 1 && event.key !== " ") {
      event.preventDefault();
      typeAhead(rows, from, event.key);
      return;
    } else return;
    event.preventDefault();
    moveTo(rows[next] as HTMLElement);
  });

  // A click or a focus from elsewhere makes that row the tab stop too.
  list.addEventListener("focusin", (event) => {
    const row = rowOfEvent(event);
    if (row === null || row === current) return;
    current = row;
    paint();
  });

  // The kit's rows build their inner button when connected, and rows come and
  // go: paint again after each change of the list.
  new MutationObserver(paint).observe(list, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden"],
  });
  paint();
}
