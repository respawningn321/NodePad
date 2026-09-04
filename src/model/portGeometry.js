/**
 * Port geometry — collapsed height, path / Flow / Attach handle xy,
 * facing Attach-port routing.
 *
 * Path eligibility (File seal, Head-has-no-top, Flow-only-on-Groups, polarity)
 * lives on Document path (`edge.js`). Attach-port eligibility lives on the
 * Context-layer graph (`contextEdges.js`). This module is positions only.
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
    // Match applyNodeFrameStyles: collapsed chrome is a fixed height,
    // not the expanded stored height.
    return getCollapsedHeight(isHead);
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

/** Mid attach handle on the left or right side (distinct from path top/bottom). */
export function getAttachHandle(node, isHead = false, side = 'left') {
  const y = node.position.y + getNodeVisualHeight(node, isHead) / 2;
  if (side === 'right') {
    return { x: node.position.x + (node.width || 0), y };
  }
  return { x: node.position.x, y };
}

/**
 * Group Flow port — left/right, above attach diamonds so the families never share a hit target.
 */
export function getFlowHandle(node, isHead = false, side = 'left') {
  const y = node.position.y + getNodeVisualHeight(node, isHead) * 0.28;
  if (side === 'right') {
    return { x: node.position.x + (node.width || 0), y };
  }
  return { x: node.position.x, y };
}

/**
 * Facing left/right ports for a Context-layer line (attach or link).
 * Computed from live centers each paint — not stored on the edge — so
 * moving a Plan past a document (or another Plan) swaps the ports.
 * Equal centers: from-right → to-left.
 */
export function nearestAttachSides(fromNode, toNode) {
  const fromCx = (fromNode?.position?.x || 0) + ((fromNode?.width || 0) / 2);
  const toCx = (toNode?.position?.x || 0) + ((toNode?.width || 0) / 2);
  if (fromCx <= toCx) return { fromSide: 'right', toSide: 'left' };
  return { fromSide: 'left', toSide: 'right' };
}

/**
 * Facing-side route for an attach or link line.
 * @returns {{ fromSide: 'left'|'right', toSide: 'left'|'right', from: {x:number,y:number}, to: {x:number,y:number} }}
 */
export function contextEdgeRoute(fromNode, toNode, opts = {}) {
  const sides = nearestAttachSides(fromNode, toNode);
  return {
    fromSide: sides.fromSide,
    toSide: sides.toSide,
    from: getAttachHandle(fromNode, !!opts.fromIsHead, sides.fromSide),
    to: getAttachHandle(toNode, !!opts.toIsHead, sides.toSide)
  };
}

export { COLLAPSED_HEIGHT, HEAD_COLLAPSED_HEIGHT };
