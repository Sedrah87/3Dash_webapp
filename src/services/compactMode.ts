/**
 * Compact view for small dashboard cards (`?view=compact`): the plan from
 * above with lamp buttons, without panel, clock, menus or camera control.
 */
const params = new URLSearchParams(window.location.search);

export const COMPACT = params.get('view') === 'compact';
export const COMPACT_TEXTURES = params.get('textures') !== '0';

/** Ask the surrounding dashboard card to open Home Assistant's own dialog. */
export function openMoreInfo(entityId: string): void {
  if (window.parent === window) return;
  window.parent.postMessage({ type: '3dash-more-info', entityId }, window.location.origin);
}
