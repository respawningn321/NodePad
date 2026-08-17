/**
 * Utility functions — geometry helpers
 */

/** Normal node collapsed: header only */
const COLLAPSED_HEIGHT = 36;
/** HEAD collapsed: header + visible title/note line */
const HEAD_COLLAPSED_HEIGHT = 58;

/** Collapsed visual height for a node */
export function getCollapsedHeight(isHead = false) {
  return isHead ? HEAD_COLLAPSED_HEIGHT : COLLAPSED_HEIGHT;
}

/** Visual height used for handle placement and edge routing */
export function getNodeVisualHeight(node, isHead = false) {
  if (node.collapsed) {
    // Prefer measured/stored collapsed height (HEAD is taller)
    return node.height || getCollapsedHeight(isHead);
  }
  return node.height || 160;
}

/** Calculate bottom handle position on a node */
export function getBottomHandle(node, isHead = false) {
  return {
    x: node.position.x + node.width / 2,
    y: node.position.y + getNodeVisualHeight(node, isHead)
  };
}

/** Calculate top handle position on a node */
export function getTopHandle(node) {
  return {
    x: node.position.x + node.width / 2,
    y: node.position.y
  };
}

/** Left-mid attach handle (distinct from path top/bottom). */
export function getAttachHandle(node, isHead = false) {
  return {
    x: node.position.x,
    y: node.position.y + getNodeVisualHeight(node, isHead) / 2
  };
}

/** Distance between two points */
export function dist(x1, y1, x2, y2) {
  return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
}

/** Check if point is near handle (for connection dragging) */
export function isNearHandle(clientX, clientY, handleX, handleY, threshold = 10) {
  return dist(clientX, clientY, handleX, handleY) < threshold;
}

export { COLLAPSED_HEIGHT, HEAD_COLLAPSED_HEIGHT };
