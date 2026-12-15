/** Gap kept between the revealed item and the edge of the rail (the rail's own `px-4` / `scroll-px-4`). */
const EDGE_PX = 16;

/**
 * Scrolls the rail (and only the rail) so that its pressed item is fully visible. Same idea as
 * `scrollIntoView({ inline: 'nearest', block: 'nearest' })`, but it moves nothing but the rail's own `scrollLeft`:
 * `scrollIntoView` would also scroll the page when the rail is partly below the fold on load.
 */
export function revealPressed(rail: HTMLElement): void {
  const pressed = rail.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!pressed) return;
  const box = rail.getBoundingClientRect();
  const item = pressed.getBoundingClientRect();
  if (item.left < box.left + EDGE_PX) rail.scrollLeft += item.left - box.left - EDGE_PX;
  else if (item.right > box.right - EDGE_PX) rail.scrollLeft += item.right - box.right + EDGE_PX;
}
