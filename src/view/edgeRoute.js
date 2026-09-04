/**
 * Edge geometry — cubic (default) or orthogonal PCB routes.
 */

const PAD = 8;
const STUB = 24;
const MAX_DETOUR = 4;
const EPS = 0.51;

function almostEq(a, b, eps = EPS) {
  return Math.abs(a - b) < eps;
}

function copyPt(p) {
  return { x: p.x, y: p.y };
}

function manhattan(from, to) {
  return Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
}

function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function validRect(r) {
  return (
    r &&
    Number.isFinite(r.x) &&
    Number.isFinite(r.y) &&
    Number.isFinite(r.width) &&
    Number.isFinite(r.height) &&
    r.width > 0 &&
    r.height > 0
  );
}

function inflate(r, pad = PAD) {
  return {
    x: r.x - pad,
    y: r.y - pad,
    width: r.width + pad * 2,
    height: r.height + pad * 2
  };
}

function mergeColinear(points) {
  if (!points || points.length === 0) return [];
  const compact = [copyPt(points[0])];
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i];
    const last = compact[compact.length - 1];
    if (almostEq(last.x, p.x) && almostEq(last.y, p.y)) continue;
    compact.push(copyPt(p));
  }
  const out = [compact[0]];
  for (let i = 1; i < compact.length; i += 1) {
    const p = compact[i];
    if (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const colinear =
        (almostEq(a.x, b.x) && almostEq(b.x, p.x)) ||
        (almostEq(a.y, b.y) && almostEq(b.y, p.y));
      if (colinear) {
        out[out.length - 1] = p;
        continue;
      }
    }
    out.push(p);
  }
  return out;
}

function polylineLength(points) {
  let n = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    n += dist(points[i], points[i + 1]);
  }
  return n;
}

function turnCount(points) {
  let turns = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const dx0 = points[i].x - points[i - 1].x;
    const dy0 = points[i].y - points[i - 1].y;
    const dx1 = points[i + 1].x - points[i].x;
    const dy1 = points[i + 1].y - points[i].y;
    if (dx0 * dy1 - dy0 * dx1 !== 0) turns += 1;
  }
  return turns;
}

function polylineD(points) {
  if (!points.length) return 'M 0 0';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) {
    d += ` L ${points[i].x} ${points[i].y}`;
  }
  return d;
}

function samplePolyline(points, t) {
  if (!points.length) return { x: 0, y: 0 };
  if (points.length === 1 || t <= 0) return copyPt(points[0]);
  if (t >= 1) return copyPt(points[points.length - 1]);
  const total = polylineLength(points);
  if (total <= 0) return copyPt(points[0]);
  let remain = total * t;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const len = dist(a, b);
    if (remain <= len) {
      const u = len === 0 ? 0 : remain / len;
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
    }
    remain -= len;
  }
  return copyPt(points[points.length - 1]);
}

/** Control points match the pre-PCB vertical cubic. */
function cubicBezierPoint(from, to, t) {
  const dy = Math.abs(to.y - from.y);
  const controlOffset = Math.max(40, dy * 0.45);
  const p0 = from;
  const p1 = { x: from.x, y: from.y + controlOffset };
  const p2 = { x: to.x, y: to.y - controlOffset };
  const p3 = to;
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y
  };
}

/** Control points match the pre-PCB side cubic. */
function attachBezierPoint(from, to, t) {
  const mx = (from.x + to.x) / 2;
  const p0 = from;
  const p1 = { x: mx, y: from.y };
  const p2 = { x: mx, y: to.y };
  const p3 = to;
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y
  };
}

function cubicVerticalD(from, to) {
  const dy = Math.abs(to.y - from.y);
  const controlOffset = Math.max(40, dy * 0.45);
  return `M ${from.x} ${from.y} C ${from.x} ${from.y + controlOffset}, ${to.x} ${to.y - controlOffset}, ${to.x} ${to.y}`;
}

function cubicSideD(from, to) {
  const mx = (from.x + to.x) / 2;
  return `M ${from.x} ${from.y} C ${mx} ${from.y}, ${mx} ${to.y}, ${to.x} ${to.y}`;
}

function cubicRoute(from, to, kind) {
  const d = kind === 'side' ? cubicSideD(from, to) : cubicVerticalD(from, to);
  const route = {
    d,
    points: [copyPt(from), copyPt(to)],
    style: 'cubic',
    kind,
    from: copyPt(from),
    to: copyPt(to),
    mid: { x: 0, y: 0 }
  };
  route.mid = sampleRoute(route, 0.5);
  return route;
}

function segmentHits(a, b, rect) {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  const rx0 = rect.x;
  const ry0 = rect.y;
  const rx1 = rect.x + rect.width;
  const ry1 = rect.y + rect.height;
  if (almostEq(a.x, b.x)) {
    const x = a.x;
    if (x <= rx0 || x >= rx1) return false;
    return Math.min(maxY, ry1) - Math.max(minY, ry0) > 0.5;
  }
  if (almostEq(a.y, b.y)) {
    const y = a.y;
    if (y <= ry0 || y >= ry1) return false;
    return Math.min(maxX, rx1) - Math.max(minX, rx0) > 0.5;
  }
  return false;
}

function crossingCount(points, inflated) {
  let n = 0;
  for (const r of inflated) {
    let hit = false;
    for (let i = 0; i < points.length - 1; i += 1) {
      if (segmentHits(points[i], points[i + 1], r)) {
        hit = true;
        break;
      }
    }
    if (hit) n += 1;
  }
  return n;
}

function firstLastDir(points, kind) {
  if (!points || points.length < 2) return false;
  const a = points[0];
  const b = points[1];
  const c = points[points.length - 2];
  const d = points[points.length - 1];
  if (kind === 'side') {
    return almostEq(a.y, b.y) && almostEq(c.y, d.y);
  }
  return almostEq(a.x, b.x) && almostEq(c.x, d.x);
}

function vhv(from, to, midY) {
  const y = midY == null ? (from.y + to.y) / 2 : midY;
  return mergeColinear([from, { x: from.x, y }, { x: to.x, y }, to]);
}

function hvh(from, to, midX) {
  const x = midX == null ? (from.x + to.x) / 2 : midX;
  return mergeColinear([from, { x, y: from.y }, { x, y: to.y }, to]);
}

function stubbedVertical(from, to) {
  const down = to.y >= from.y ? 1 : -1;
  const aY = from.y + down * STUB;
  const bY = to.y - down * STUB;
  if ((down > 0 && aY >= bY) || (down < 0 && aY <= bY)) return vhv(from, to);
  const midY = (aY + bY) / 2;
  return mergeColinear([
    from,
    { x: from.x, y: aY },
    { x: from.x, y: midY },
    { x: to.x, y: midY },
    { x: to.x, y: bY },
    to
  ]);
}

function stubbedSide(from, to) {
  const out = to.x >= from.x ? 1 : -1;
  const aX = from.x + out * STUB;
  const bX = to.x - out * STUB;
  if ((out > 0 && aX >= bX) || (out < 0 && aX <= bX)) return hvh(from, to);
  const midX = (aX + bX) / 2;
  return mergeColinear([
    from,
    { x: aX, y: from.y },
    { x: midX, y: from.y },
    { x: midX, y: to.y },
    { x: bX, y: to.y },
    to
  ]);
}

/** Port-respecting jog around one obstacle. */
function jogAround(from, to, rect, kind, side) {
  const r = inflate(rect, PAD);
  if (kind === 'side') {
    const y = side === 'top' ? r.y : r.y + r.height;
    const out = to.x >= from.x ? 1 : -1;
    const enterX = out > 0 ? r.x : r.x + r.width;
    const exitX = out > 0 ? r.x + r.width : r.x;
    return mergeColinear([
      from,
      { x: enterX, y: from.y },
      { x: enterX, y },
      { x: exitX, y },
      { x: exitX, y: to.y },
      to
    ]);
  }
  const x = side === 'left' ? r.x : r.x + r.width;
  const down = to.y >= from.y ? 1 : -1;
  const enterY = down > 0 ? r.y : r.y + r.height;
  const exitY = down > 0 ? r.y + r.height : r.y;
  return mergeColinear([
    from,
    { x: from.x, y: enterY },
    { x, y: enterY },
    { x, y: exitY },
    { x: to.x, y: exitY },
    to
  ]);
}

function addCandidate(list, points, kind) {
  const merged = mergeColinear(points);
  if (merged.length < 2) return;
  if (!firstLastDir(merged, kind)) return;
  list.push(merged);
}

function pickBest(candidates, inflated, from, to) {
  const man = Math.max(1, manhattan(from, to));
  const detourLimit = man * MAX_DETOUR + 80;
  const scored = candidates.map((points) => ({
    points,
    turns: turnCount(points),
    length: polylineLength(points),
    crossings: crossingCount(points, inflated)
  }));
  // Prefer a local route (no crazy detours). Crossings are OK when every
  // local option hits a node — the line still paints under it.
  const local = scored.filter((c) => c.length <= detourLimit);
  const pool = local.length ? local : scored;
  pool.sort((a, b) => {
    if (a.crossings !== b.crossings) return a.crossings - b.crossings;
    if (a.turns !== b.turns) return a.turns - b.turns;
    return a.length - b.length;
  });
  return pool[0] ? pool[0].points : mergeColinear([from, to]);
}

function unionRects(rects) {
  if (!rects.length) return null;
  let x0 = rects[0].x;
  let y0 = rects[0].y;
  let x1 = rects[0].x + rects[0].width;
  let y1 = rects[0].y + rects[0].height;
  for (let i = 1; i < rects.length; i += 1) {
    const r = rects[i];
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.width);
    y1 = Math.max(y1, r.y + r.height);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

function pcbRoute(from, to, kind, obstacles) {
  const valid = obstacles.filter(validRect);
  const inflated = valid.map((r) => inflate(r, PAD));
  const candidates = [];
  const preferred = kind === 'side' ? hvh(from, to) : vhv(from, to);
  if (kind === 'side') {
    addCandidate(candidates, preferred, kind);
    addCandidate(candidates, stubbedSide(from, to), kind);
    addCandidate(candidates, hvh(from, to, from.x + (to.x >= from.x ? STUB : -STUB)), kind);
    addCandidate(candidates, hvh(from, to, to.x - (to.x >= from.x ? STUB : -STUB)), kind);
  } else {
    addCandidate(candidates, preferred, kind);
    addCandidate(candidates, stubbedVertical(from, to), kind);
    addCandidate(candidates, vhv(from, to, from.y + (to.y >= from.y ? STUB : -STUB)), kind);
    addCandidate(candidates, vhv(from, to, to.y - (to.y >= from.y ? STUB : -STUB)), kind);
  }
  const hitting = valid.filter(
    (r) => crossingCount(preferred, [inflate(r, PAD)]) > 0
  );
  const cluster = unionRects(hitting);
  const jogTargets = cluster ? [...hitting, cluster] : hitting;
  for (const rect of jogTargets) {
    if (kind === 'side') {
      addCandidate(candidates, jogAround(from, to, rect, kind, 'top'), kind);
      addCandidate(candidates, jogAround(from, to, rect, kind, 'bottom'), kind);
    } else {
      addCandidate(candidates, jogAround(from, to, rect, kind, 'left'), kind);
      addCandidate(candidates, jogAround(from, to, rect, kind, 'right'), kind);
    }
  }
  if (candidates.length === 0) {
    addCandidate(candidates, kind === 'side' ? hvh(from, to) : vhv(from, to), kind);
  }
  const points = pickBest(candidates, inflated, from, to);
  const route = {
    d: polylineD(points),
    points,
    style: 'pcb',
    kind,
    from: copyPt(from),
    to: copyPt(to),
    mid: { x: 0, y: 0 }
  };
  route.mid = sampleRoute(route, 0.5);
  return route;
}

/**
 * Route a connection between two ports.
 *
 * @param {{
 *   from?: { x: number, y: number },
 *   to?: { x: number, y: number },
 *   kind?: 'vertical' | 'side',
 *   style?: 'cubic' | 'pcb',
 *   obstacles?: { x: number, y: number, width: number, height: number }[]
 * }} [opts]
 * @returns {{
 *   d: string,
 *   points: { x: number, y: number }[],
 *   mid: { x: number, y: number },
 *   style: 'cubic' | 'pcb',
 *   kind: 'vertical' | 'side',
 *   from: { x: number, y: number },
 *   to: { x: number, y: number }
 * }}
 */
export function routeEdge(opts = {}) {
  const from = opts.from && Number.isFinite(opts.from.x) ? opts.from : { x: 0, y: 0 };
  const to = opts.to && Number.isFinite(opts.to.x) ? opts.to : { x: 0, y: 0 };
  const kind = opts.kind === 'side' ? 'side' : 'vertical';
  const style = opts.style === 'pcb' ? 'pcb' : 'cubic';
  const obstacles = Array.isArray(opts.obstacles) ? opts.obstacles : [];
  if (style === 'pcb') return pcbRoute(from, to, kind, obstacles);
  return cubicRoute(from, to, kind);
}

/**
 * Point at t∈[0,1] along the visible route (same geometry as `d`).
 * @param {{ style?: string, kind?: string, from?: {x:number,y:number}, to?: {x:number,y:number}, points?: {x:number,y:number}[] }} route
 * @param {number} t
 */
export function sampleRoute(route, t) {
  const u = Math.max(0, Math.min(1, Number(t) || 0));
  if (!route) return { x: 0, y: 0 };
  if (route.style === 'pcb') return samplePolyline(route.points || [], u);
  const from = route.from || { x: 0, y: 0 };
  const to = route.to || { x: 0, y: 0 };
  if (route.kind === 'side') return attachBezierPoint(from, to, u);
  return cubicBezierPoint(from, to, u);
}
