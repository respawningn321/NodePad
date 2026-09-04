/**
 * Utility functions — hit-test distance.
 *
 * Handle xy / collapsed height / facing Attach routing live in
 * `src/model/portGeometry.js`.
 */

/** Distance between two points */
export function dist(x1, y1, x2, y2) {
  return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
}

/** Check if point is near handle (for connection dragging) */
export function isNearHandle(clientX, clientY, handleX, handleY, threshold = 10) {
  return dist(clientX, clientY, handleX, handleY) < threshold;
}
