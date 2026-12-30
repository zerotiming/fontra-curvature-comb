// Pure geometry for the curvature comb. No DOM or Fontra dependencies, so
// everything in this file can be unit-tested with plain Node.

// Curvature has units of 1/font-unit. Multiplying it by this factor (times
// UPM² and the user's scale setting) turns it into a comb height in font units.
// The default makes a curve with a radius of 20% of the UPM produce a comb of
// about 10% of the UPM.
export const DEFAULT_CURVATURE_SCALE = 0.02;

const SPEED2_EPSILON = 1e-18;
const ENDPOINT_CURVATURE_T = 1e-4;

/** Return {x, y} copy of a point-like object, with finite coordinates. */
export function copyPoint(p) {
  return { x: Number(p?.x) || 0, y: Number(p?.y) || 0 };
}

export function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function samePoint(a, b) {
  return Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;
}

/**
 * Turn an unpacked Fontra contour into a list of simple segments.
 *
 * `contour.points` entries are on-curve points without `type`, and off-curve
 * points with `type: "cubic"` or `type: "quad"`. The result has segments of
 * the form {type: "line" | "quad" | "cubic", points: [{x, y}, ...]} with 2, 3
 * or 4 points respectively. Consecutive quadratic off-curves get the usual
 * implied on-curve midpoints, and an all-off-curve quad contour is closed via
 * a synthetic start point, matching Fontra's own path decomposition.
 */
export function contourToSegments(contour) {
  const points = contour?.points;
  if (!Array.isArray(points) || points.length < 2) {
    return [];
  }

  const isClosed = !!contour.isClosed;
  const firstOnCurve = points.findIndex((p) => !p.type);

  if (firstOnCurve < 0) {
    // No on-curve points at all: a TrueType-style quadratic blob.
    if (!points.every((p) => p.type === "quad")) {
      return [];
    }
    const n = points.length;
    const start = midpoint(points[n - 1], points[0]);
    const segments = [];
    let current = start;
    for (let i = 0; i < n; i++) {
      const control = copyPoint(points[i]);
      const end = i === n - 1 ? start : midpoint(control, points[i + 1]);
      segments.push({ type: "quad", points: [current, control, end] });
      current = end;
    }
    return segments;
  }

  // Rotate closed contours so they start at an on-curve point, and append the
  // start point to close the loop. For open contours, leading off-curves
  // before the first on-curve point are dangling and ignored.
  const sequence = isClosed
    ? [...points.slice(firstOnCurve), ...points.slice(0, firstOnCurve), points[firstOnCurve]]
    : points.slice(firstOnCurve);

  const segments = [];
  let current = copyPoint(sequence[0]);
  let offCurves = [];

  for (let i = 1; i < sequence.length; i++) {
    const point = sequence[i];
    if (point.type) {
      offCurves.push({ ...copyPoint(point), type: point.type });
      continue;
    }

    const end = copyPoint(point);

    if (offCurves.length === 0) {
      if (!samePoint(current, end)) {
        segments.push({ type: "line", points: [current, end] });
      }
    } else if (offCurves.length >= 2 && offCurves.at(-1).type === "cubic") {
      // Same rule as Fontra's path decomposition: a cubic segment has two or
      // more cubic off-curves; only the outer ones are kept. A single handle
      // (even a "cubic" one) falls back to a quadratic segment.
      segments.push({
        type: "cubic",
        points: [
          current,
          copyPoint(offCurves[0]),
          copyPoint(offCurves[offCurves.length - 1]),
          end,
        ],
      });
    } else {
      segments.push(...quadraticChain(current, offCurves, end));
    }

    current = end;
    offCurves = [];
  }

  // Trailing off-curves on an open contour are dangling; ignore them.
  return segments;
}

function quadraticChain(start, offCurves, end) {
  const segments = [];
  let current = start;
  for (let i = 0; i < offCurves.length - 1; i++) {
    const control = copyPoint(offCurves[i]);
    const mid = midpoint(control, offCurves[i + 1]);
    segments.push({ type: "quad", points: [current, control, mid] });
    current = mid;
  }
  segments.push({
    type: "quad",
    points: [current, copyPoint(offCurves[offCurves.length - 1]), end],
  });
  return segments;
}

/** Evaluate position, first derivative and second derivative at parameter t. */
export function evaluateSegment(segment, t) {
  const p = segment.points;
  const u = 1 - t;
  if (segment.type === "cubic" && p.length >= 4) {
    const [p0, p1, p2, p3] = p;
    const uu = u * u;
    const tt = t * t;
    return {
      x: uu * u * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + tt * t * p3.x,
      y: uu * u * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + tt * t * p3.y,
      dx: 3 * uu * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * tt * (p3.x - p2.x),
      dy: 3 * uu * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * tt * (p3.y - p2.y),
      ddx:
        6 * u * (p2.x - 2 * p1.x + p0.x) + 6 * t * (p3.x - 2 * p2.x + p1.x),
      ddy:
        6 * u * (p2.y - 2 * p1.y + p0.y) + 6 * t * (p3.y - 2 * p2.y + p1.y),
    };
  }
  if (segment.type === "quad" && p.length >= 3) {
    const [p0, p1, p2] = p;
    return {
      x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
      dx: 2 * u * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
      dy: 2 * u * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
      ddx: 2 * (p2.x - 2 * p1.x + p0.x),
      ddy: 2 * (p2.y - 2 * p1.y + p0.y),
    };
  }
  // Line (or unknown type): no curvature.
  const [p0, p1] = p;
  return {
    x: p0.x + (p1.x - p0.x) * t,
    y: p0.y + (p1.y - p0.y) * t,
    dx: p1.x - p0.x,
    dy: p1.y - p0.y,
    ddx: 0,
    ddy: 0,
  };
}

/**
 * Signed curvature at t, plus the left-hand unit normal of the direction of
 * travel. At a non-regular endpoint (zero speed) the limiting curvature and
 * direction from just inside the segment are used, so cusped handles don't
 * produce NaN or a missing endpoint rib.
 */
export function curvatureAt(segment, t) {
  const exact = evaluateSegment(segment, t);
  let { dx, dy, ddx, ddy } = exact;
  let speed2 = dx * dx + dy * dy;

  if (!(speed2 > SPEED2_EPSILON) && segment.type !== "line") {
    const tNear = t <= 0.5 ? ENDPOINT_CURVATURE_T : 1 - ENDPOINT_CURVATURE_T;
    const near = evaluateSegment(segment, tNear);
    const nearSpeed2 = near.dx * near.dx + near.dy * near.dy;
    if (nearSpeed2 > SPEED2_EPSILON) {
      dx = near.dx;
      dy = near.dy;
      ddx = near.ddx;
      ddy = near.ddy;
      speed2 = nearSpeed2;
    }
  }

  if (!(speed2 > SPEED2_EPSILON)) {
    return { x: exact.x, y: exact.y, kappa: 0, nx: 0, ny: 0, speed: 0 };
  }

  const speed = Math.sqrt(speed2);
  const cross = dx * ddy - dy * ddx;
  let kappa = cross / (speed2 * speed);
  if (!Number.isFinite(kappa)) {
    kappa = 0;
  }
  return {
    x: exact.x,
    y: exact.y,
    kappa,
    nx: -dy / speed,
    ny: dx / speed,
    speed,
  };
}

/** Convert the user's comb scale (1 = default) into a curvature factor. */
export function curvatureFactor(combScale, unitsPerEm = 1000) {
  const upm = positiveOr(unitsPerEm, 1000);
  const scale = positiveOr(combScale, 1);
  return DEFAULT_CURVATURE_SCALE * upm * upm * scale;
}

function positiveOr(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Sample the comb of one segment.
 *
 * Returns null for lines (their curvature is zero everywhere). Otherwise
 * returns { envelope, ribs }, with envelope being the polyline through the
 * comb tips from t=0 to t=1, and ribs a list of {base, tip, kappa, t}.
 */
export function sampleCombSegment(segment, options = {}) {
  if (!segment || segment.type === "line") {
    return null;
  }

  const {
    samples = 20,
    curvatureScale = 1,
    maxRibLength = Infinity,
    mode = "signed",
  } = options;

  const count = Math.max(1, Math.round(samples));
  const scale = Number.isFinite(curvatureScale) ? curvatureScale : 1;
  const maxLength =
    Number.isFinite(maxRibLength) && maxRibLength > 0 ? maxRibLength : Infinity;
  const absolute = mode === "absolute";

  const envelope = [];
  const ribs = [];

  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const sample = curvatureAt(segment, t);
    let offset = sample.kappa * scale;
    if (absolute) {
      offset = Math.abs(offset);
      if (offset > maxLength) offset = maxLength;
    } else if (offset > maxLength) {
      offset = maxLength;
    } else if (offset < -maxLength) {
      offset = -maxLength;
    }

    const base = { x: sample.x, y: sample.y };
    const tip = {
      x: sample.x + sample.nx * offset,
      y: sample.y + sample.ny * offset,
    };
    envelope.push(tip);
    if (Math.abs(offset) > 1e-9 && sample.speed > 0) {
      ribs.push({ base, tip, kappa: sample.kappa, t });
    }
  }

  return { envelope, ribs };
}

/**
 * Build comb geometry for a list of segments.
 *
 * Returns { envelopes, ribs }: envelopes is an array of polylines (one per
 * curved segment) and ribs is a flat list of {base, tip, kappa, t}.
 */
export function buildComb(segments, options = {}) {
  const envelopes = [];
  const ribs = [];
  for (const segment of segments || []) {
    const sampled = sampleCombSegment(segment, options);
    if (!sampled) {
      continue;
    }
    envelopes.push(sampled.envelope);
    ribs.push(...sampled.ribs);
  }
  return { envelopes, ribs };
}

// --- Gradient plane helpers -------------------------------------------------

/**
 * Project a point onto the gradient axis start→end. Returns a value clamped
 * to [0, 1], where 0 is the start color and 1 is the end color. This mirrors
 * how canvas linear gradients paint, and is handy for tests and previews.
 */
export function gradientT(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length2 = dx * dx + dy * dy;
  if (!(length2 > 1e-12)) {
    return 1;
  }
  const t = ((point.x - start.x) * dx + (point.y - start.y) * dy) / length2;
  return Math.max(0, Math.min(1, t));
}

/** Return the gradient endpoint positions fitted to a glyph bounds rectangle. */
export function gradientPointsForBounds(bounds, mode = "horizontal") {
  const { xMin, yMin, xMax, yMax } = bounds;
  const cx = (xMin + xMax) / 2;
  const cy = (yMin + yMax) / 2;
  switch (mode) {
    case "vertical":
      return {
        start: { x: roundTo(cx, 1), y: roundTo(yMin, 1) },
        end: { x: roundTo(cx, 1), y: roundTo(yMax, 1) },
      };
    case "diagonal":
      return {
        start: { x: roundTo(xMin, 1), y: roundTo(yMin, 1) },
        end: { x: roundTo(xMax, 1), y: roundTo(yMax, 1) },
      };
    case "diagonal-down":
      return {
        start: { x: roundTo(xMin, 1), y: roundTo(yMax, 1) },
        end: { x: roundTo(xMax, 1), y: roundTo(yMin, 1) },
      };
    case "horizontal":
    default:
      return {
        start: { x: roundTo(xMin, 1), y: roundTo(cy, 1) },
        end: { x: roundTo(xMax, 1), y: roundTo(cy, 1) },
      };
  }
}

function roundTo(value, decimals = 0) {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

/** Which gradient handle (if any) is within hitRadius of point? */
export function hitTestGradientHandle(point, start, end, hitRadius) {
  if (!point) {
    return null;
  }
  const dStart = Math.hypot(point.x - start.x, point.y - start.y);
  const dEnd = Math.hypot(point.x - end.x, point.y - end.y);
  const nearest = Math.min(dStart, dEnd);
  if (nearest > hitRadius) {
    return null;
  }
  return dStart <= dEnd ? "start" : "end";
}

/**
 * Move one gradient endpoint. The other endpoint stays fixed. With
 * `constrain` (Shift), the moving endpoint is placed at the same distance
 * from the fixed endpoint, snapped to the nearest 45° direction.
 */
export function moveGradientEndpoint(start, end, handle, point, constrain = false) {
  let moving = copyPoint(point);
  const fixed = handle === "start" ? end : start;
  if (constrain) {
    const dx = moving.x - fixed.x;
    const dy = moving.y - fixed.y;
    const length = Math.hypot(dx, dy);
    if (length > 1e-9) {
      const step = Math.PI / 4;
      const angle = Math.round(Math.atan2(dy, dx) / step) * step;
      moving = {
        x: fixed.x + Math.cos(angle) * length,
        y: fixed.y + Math.sin(angle) * length,
      };
    }
  }
  return handle === "start"
    ? { start: moving, end: copyPoint(end) }
    : { start: copyPoint(start), end: moving };
}
