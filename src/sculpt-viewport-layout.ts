/** CSS-pixel budget for the editor, excluding the actual header and dock.
 * A short landscape window can scroll rather than collapsing the canvas. */
export function sculptViewportHeight(viewport: number, stageTop: number, dockHeight: number, gap = 8): number {
  return Math.max(160, Math.floor(viewport - Math.max(0, stageTop) - dockHeight - gap));
}
