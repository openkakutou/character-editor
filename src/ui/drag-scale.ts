/**
 * How many screen pixels one CSS pixel of `element` takes: a `<wuik-viewport>`
 * zooms what it holds with a transform, so a pointer that moved 40 pixels over
 * a stage zoomed 4 times moved 10 of the picture's own. 1 where nothing is laid
 * out.
 */
export function dragScale(element: HTMLElement): number {
  const drawn = element.getBoundingClientRect().width;
  const own = element.offsetWidth;
  if (drawn === 0 || own === 0) return 1;
  return drawn / own;
}
