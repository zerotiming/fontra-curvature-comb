import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DEFAULT_CURVATURE_SCALE,
  buildComb,
  contourToSegments,
  copyPoint,
  curvatureAt,
  curvatureFactor,
  evaluateSegment,
  gradientPointsForBounds,
  gradientT,
  hitTestGradientHandle,
  midpoint,
  moveGradientEndpoint,
  sampleCombSegment,
} from "../geometry.js";

const on = (x, y) => ({ x, y });
const cubic = (x, y) => ({ x, y, type: "cubic" });
const quad = (x, y) => ({ x, y, type: "quad" });
const circleK = (4 / 3) * (Math.SQRT2 - 1);

function near(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message ?? "near"}: expected ${actual} to be within ${tolerance} of ${expected}`
  );
}

describe("contourToSegments", () => {
  it("decomposes lines between consecutive on-curve points", () => {
    const contour = {
      isClosed: true,
      points: [on(0, 0), on(100, 0), on(100, 100), on(0, 100)],
    };
    const segments = contourToSegments(contour);
    assert.equal(segments.length, 4);
    assert.deepEqual(
      segments.map((s) => s.type),
      ["line", "line", "line", "line"]
    );
    assert.deepEqual(segments[0].points, [on(0, 0), on(100, 0)]);
    assert.deepEqual(segments[3].points, [on(0, 100), on(0, 0)]);
  });

  it("decomposes cubic segments", () => {
    const contour = {
      isClosed: true,
      points: [on(0, 0), cubic(0, 100), cubic(100, 100), on(100, 0), on(0, 0)],
    };
    const segments = contourToSegments(contour);
    assert.equal(segments.length, 2);
    assert.equal(segments[0].type, "cubic");
    assert.deepEqual(segments[0].points, [on(0, 0), on(0, 100), on(100, 100), on(100, 0)]);
    assert.equal(segments[1].type, "line");
  });

  it("treats a single cubic off-curve as a quadratic segment", () => {
    const contour = {
      isClosed: false,
      points: [on(0, 0), cubic(50, 100), on(100, 0)],
    };
    const segments = contourToSegments(contour);
    assert.equal(segments.length, 1);
    assert.equal(segments[0].type, "quad");
    assert.deepEqual(segments[0].points, [on(0, 0), on(50, 100), on(100, 0)]);
  });

  it("keeps only the outer handles of a cubic with extra off-curves", () => {
    const contour = {
      isClosed: false,
      points: [on(0, 0), cubic(10, 100), cubic(50, 150), cubic(90, 100), on(100, 0)],
    };
    const segments = contourToSegments(contour);
    assert.equal(segments.length, 1);
    assert.equal(segments[0].type, "cubic");
    assert.deepEqual(segments[0].points, [on(0, 0), on(10, 100), on(90, 100), on(100, 0)]);
  });

  it("inserts implied on-curve midpoints between consecutive quad off-curves", () => {
    const contour = {
      isClosed: false,
      points: [on(0, 0), quad(50, 100), quad(100, 100), on(200, 0)],
    };
    const segments = contourToSegments(contour);
    assert.equal(segments.length, 2);
    assert.deepEqual(
      segments.map((s) => s.type),
      ["quad", "quad"]
    );
    assert.deepEqual(segments[0].points, [on(0, 0), on(50, 100), on(75, 100)]);
    assert.deepEqual(segments[1].points, [on(75, 100), on(100, 100), on(200, 0)]);
  });

  it("rotates closed contours that start with off-curves", () => {
    const contour = {
      isClosed: true,
      points: [quad(50, 100), on(100, 0), quad(0, 100), on(0, 0)],
    };
    const segments = contourToSegments(contour);
    assert.equal(segments.length, 2);
    assert.deepEqual(segments[0], {
      type: "quad",
      points: [on(100, 0), on(0, 100), on(0, 0)],
    });
    assert.deepEqual(segments[1], {
      type: "quad",
      points: [on(0, 0), on(50, 100), on(100, 0)],
    });
  });

  it("decomposes an all-off-curve quadratic blob", () => {
    const contour = {
      isClosed: true,
      points: [quad(0, 0), quad(100, 0), quad(50, 100)],
    };
    const segments = contourToSegments(contour);
    assert.equal(segments.length, 3);
    for (const segment of segments) {
      assert.equal(segment.type, "quad");
    }
    // First control is points[0], start is midpoint(points[2], points[0]).
    assert.deepEqual(segments[0].points[0], on(25, 50));
    assert.deepEqual(segments[0].points[1], on(0, 0));
    assert.deepEqual(segments[0].points[2], on(50, 0));
    assert.deepEqual(segments[2].points[2], on(25, 50));
  });

  it("ignores leading and trailing off-curves on open contours", () => {
    const leading = contourToSegments({
      isClosed: false,
      points: [cubic(-50, 50), on(0, 0), on(100, 0)],
    });
    assert.equal(leading.length, 1);
    assert.equal(leading[0].type, "line");

    const trailing = contourToSegments({
      isClosed: false,
      points: [on(0, 0), on(100, 0), cubic(150, 50)],
    });
    assert.equal(trailing.length, 1);
    assert.equal(trailing[0].type, "line");
  });

  it("returns an empty list for degenerate input", () => {
    assert.deepEqual(contourToSegments(undefined), []);
    assert.deepEqual(contourToSegments({ points: [] }), []);
    assert.deepEqual(contourToSegments({ points: [on(0, 0)] }), []);
    assert.deepEqual(
      contourToSegments({ isClosed: false, points: [cubic(0, 0), cubic(10, 10)] }),
      []
    );
  });
});

describe("evaluateSegment", () => {
  it("evaluates lines", () => {
    const segment = { type: "line", points: [on(0, 0), on(10, 20)] };
    const p = evaluateSegment(segment, 0.5);
    assert.deepEqual([p.x, p.y, p.dx, p.dy, p.ddx, p.ddy], [5, 10, 10, 20, 0, 0]);
  });

  it("evaluates quadratic segments", () => {
    const segment = { type: "quad", points: [on(0, 0), on(1, 2), on(2, 0)] };
    const p = evaluateSegment(segment, 0.5);
    near(p.x, 1, 1e-12);
    near(p.y, 1, 1e-12);
    near(p.dx, 2, 1e-12);
    near(p.dy, 0, 1e-12);
    near(p.ddx, 0, 1e-12);
    near(p.ddy, -8, 1e-12);
  });

  it("evaluates cubic segments", () => {
    const segment = { type: "cubic", points: [on(0, 0), on(0, 10), on(10, 10), on(10, 0)] };
    const p0 = evaluateSegment(segment, 0);
    assert.deepEqual([p0.x, p0.y], [0, 0]);
    const p1 = evaluateSegment(segment, 1);
    near(p1.x, 10, 1e-12);
    near(p1.y, 0, 1e-12);
    const mid = evaluateSegment(segment, 0.5);
    near(mid.x, 5, 1e-12);
    near(mid.y, 7.5, 1e-12);
    near(mid.dx, 15, 1e-12);
    near(mid.dy, 0, 1e-12);
    near(mid.ddx, 0, 1e-12);
    near(mid.ddy, -60, 1e-12);
  });
});

describe("curvature", () => {
  it("is zero on straight lines", () => {
    assert.equal(curvatureAt({ type: "line", points: [on(0, 0), on(10, 20)] }, 0.3).kappa, 0);
  });

  it("computes -1 at t=0.5 for the reference quadratic", () => {
    const segment = { type: "quad", points: [on(-1, 0), on(0, 1), on(1, 0)] };
    const sample = curvatureAt(segment, 0.5);
    near(sample.x, 0, 1e-12);
    near(sample.y, 0.5, 1e-12);
    near(sample.kappa, -1, 1e-12);
    // Direction is +x, so the left normal points +y.
    near(sample.nx, 0, 1e-12);
    near(sample.ny, 1, 1e-12);
  });

  it("matches 1/R for a cubic approximation of a circle (R = 100)", () => {
    const R = 100;
    const k = circleK * R;
    // Quarter arc from (R, 0) to (0, R), turning left (counter-clockwise).
    const segment = {
      type: "cubic",
      points: [on(R, 0), on(R, k), on(k, R), on(0, R)],
    };
    const expected = 1 / R;
    for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      near(curvatureAt(segment, t).kappa, expected, expected * 0.03, `t=${t}`);
    }
    near(curvatureAt(segment, 0.5).kappa, expected, expected * 0.007, "midpoint");
    // Endpoints of the standard cubic approximation are slightly off, but
    // within a few percent.
    for (const t of [0, 1]) {
      near(curvatureAt(segment, t).kappa, expected, expected * 0.04, `endpoint t=${t}`);
    }
  });

  it("reports the inward normal for a counter-clockwise arc", () => {
    const R = 100;
    const k = circleK * R;
    const segment = {
      type: "cubic",
      points: [on(R, 0), on(R, k), on(k, R), on(0, R)],
    };
    const sample = curvatureAt(segment, 0);
    // At (R, 0) moving in +y, the left normal points to -x (toward the center).
    near(sample.nx, -1, 1e-9);
    near(sample.ny, 0, 1e-9);
    assert.ok(sample.kappa > 0);
  });

  it("handles degenerate segments without NaN", () => {
    const zero = { type: "cubic", points: [on(5, 5), on(5, 5), on(5, 5), on(5, 5)] };
    const sample = curvatureAt(zero, 0.5);
    assert.equal(sample.kappa, 0);
    assert.ok(Number.isFinite(sample.x) && Number.isFinite(sample.y));
    assert.ok(Number.isFinite(sample.nx) && Number.isFinite(sample.ny));
  });

  it("uses the limiting direction for zero-speed endpoints (cusp handles)", () => {
    // P1 == P0: speed is zero at t=0, but the curve still leaves in a
    // well-defined direction (towards P2 - P0).
    const cusp = { type: "cubic", points: [on(0, 0), on(0, 0), on(100, 0), on(100, 100)] };
    const sample = curvatureAt(cusp, 0);
    assert.ok(Number.isFinite(sample.kappa) && sample.kappa !== 0);
    near(sample.nx, 0, 1e-3);
    near(sample.ny, 1, 1e-3);
    // A sample exactly at the cusp still gets a rib.
    const sampled = sampleCombSegment(cusp, { samples: 2, curvatureScale: 1 });
    assert.equal(sampled.ribs.length, 3);
  });
});

describe("curvatureFactor", () => {
  it("uses 0.02 * UPM² * scale", () => {
    assert.equal(DEFAULT_CURVATURE_SCALE, 0.02);
    assert.equal(curvatureFactor(1, 1000), 20000);
    assert.equal(curvatureFactor(2, 1000), 40000);
    assert.equal(curvatureFactor(1, 2048), 0.02 * 2048 * 2048);
  });

  it("falls back for invalid input", () => {
    assert.equal(curvatureFactor(0, 1000), 20000);
    assert.equal(curvatureFactor(-3, 1000), 20000);
    assert.equal(curvatureFactor(NaN, 1000), 20000);
    assert.equal(curvatureFactor(1, 0), 20000);
    assert.equal(curvatureFactor(1, -10), 20000);
  });
});

describe("sampleCombSegment / buildComb", () => {
  const downwardQuad = { type: "quad", points: [on(-1, 0), on(0, 1), on(1, 0)] };

  it("skips line segments", () => {
    assert.equal(
      sampleCombSegment({ type: "line", points: [on(0, 0), on(10, 10)] }),
      null
    );
  });

  it("produces samples + 1 envelope points and ribs", () => {
    const sampled = sampleCombSegment(downwardQuad, { samples: 8, curvatureScale: 1 });
    assert.equal(sampled.envelope.length, 9);
    assert.ok(sampled.ribs.length > 0);
    for (const rib of sampled.ribs) {
      assert.ok(Number.isFinite(rib.base.x) && Number.isFinite(rib.base.y));
      assert.ok(Number.isFinite(rib.tip.x) && Number.isFinite(rib.tip.y));
      assert.ok(rib.t >= 0 && rib.t <= 1);
    }
  });

  it("draws signed ribs on the concave side and absolute ribs on the left side", () => {
    const signed = sampleCombSegment(downwardQuad, {
      samples: 2,
      curvatureScale: 0.5,
      mode: "signed",
    });
    const absolute = sampleCombSegment(downwardQuad, {
      samples: 2,
      curvatureScale: 0.5,
      mode: "absolute",
    });
    // At t=0.5: base (0, 0.5), kappa -1, left normal (0, 1).
    // Signed: offset -0.5 -> below the curve. Absolute: +0.5 -> above.
    const signedMid = signed.envelope[1];
    near(signedMid.x, 0, 1e-12);
    near(signedMid.y, 0, 1e-12);
    const absoluteMid = absolute.envelope[1];
    near(absoluteMid.x, 0, 1e-12);
    near(absoluteMid.y, 1, 1e-12);

    // Ribs on the opposite side have the same geometry in both modes.
    assert.equal(signed.ribs.length, absolute.ribs.length);
  });

  it("clamps rib length symmetrically in signed mode", () => {
    const sampled = sampleCombSegment(downwardQuad, {
      samples: 2,
      curvatureScale: 100,
      maxRibLength: 0.25,
      mode: "signed",
    });
    near(sampled.envelope[1].y, 0.5 - 0.25, 1e-12);

    const absolute = sampleCombSegment(downwardQuad, {
      samples: 2,
      curvatureScale: 100,
      maxRibLength: 0.25,
      mode: "absolute",
    });
    near(absolute.envelope[1].y, 0.5 + 0.25, 1e-12);
  });

  it("omits zero-length ribs and produces finite envelopes for degenerate curves", () => {
    const degenerate = { type: "cubic", points: [on(1, 1), on(1, 1), on(1, 1), on(1, 1)] };
    const sampled = sampleCombSegment(degenerate, { samples: 4, curvatureScale: 1 });
    assert.equal(sampled.ribs.length, 0);
    assert.equal(sampled.envelope.length, 5);
    for (const point of sampled.envelope) {
      assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
    }
  });

  it("buildComb aggregates envelopes and ribs over segments", () => {
    const contour = {
      isClosed: true,
      points: [on(0, 0), cubic(0, 100), cubic(100, 100), on(100, 0)],
    };
    const segments = contourToSegments(contour);
    const comb = buildComb(segments, { samples: 5, curvatureScale: 1 });
    assert.equal(comb.envelopes.length, 1); // one cubic + one line
    assert.equal(comb.envelopes[0].length, 6);
    assert.ok(comb.ribs.length > 0);
    assert.deepEqual(buildComb([], {}), { envelopes: [], ribs: [] });
  });
});

describe("gradient helpers", () => {
  it("gradientT projects and clamps onto the A→B axis", () => {
    const A = on(0, 0);
    const B = on(100, 0);
    assert.equal(gradientT(on(0, 0), A, B), 0);
    assert.equal(gradientT(on(50, 0), A, B), 0.5);
    assert.equal(gradientT(on(50, 80), A, B), 0.5);
    assert.equal(gradientT(on(100, 0), A, B), 1);
    assert.equal(gradientT(on(-40, 10), A, B), 0);
    assert.equal(gradientT(on(140, 10), A, B), 1);
    // Degenerate axis: treat everything as the end color.
    assert.equal(gradientT(on(10, 10), on(5, 5), on(5, 5)), 1);
    // Diagonal axis.
    near(gradientT(on(25, 25), on(0, 0), on(100, 100)), 0.25, 1e-12);
  });

  it("gradientPointsForBounds fits each mode to the rectangle", () => {
    const bounds = { xMin: 10, yMin: -20, xMax: 110, yMax: 180 };
    assert.deepEqual(gradientPointsForBounds(bounds, "horizontal"), {
      start: on(10, 80),
      end: on(110, 80),
    });
    assert.deepEqual(gradientPointsForBounds(bounds, "vertical"), {
      start: on(60, -20),
      end: on(60, 180),
    });
    assert.deepEqual(gradientPointsForBounds(bounds, "diagonal"), {
      start: on(10, -20),
      end: on(110, 180),
    });
    assert.deepEqual(gradientPointsForBounds(bounds, "diagonal-down"), {
      start: on(10, 180),
      end: on(110, -20),
    });
    assert.deepEqual(gradientPointsForBounds(bounds, "unknown"), {
      start: on(10, 80),
      end: on(110, 80),
    });
  });

  it("hitTestGradientHandle picks the nearest handle within the radius", () => {
    const start = on(0, 0);
    const end = on(100, 0);
    assert.equal(hitTestGradientHandle(on(3, 4), start, end, 10), "start");
    assert.equal(hitTestGradientHandle(on(95, -4), start, end, 10), "end");
    assert.equal(hitTestGradientHandle(on(50, 0), start, end, 10), null);
    assert.equal(hitTestGradientHandle(on(11, 0), start, end, 10), null);
    assert.equal(hitTestGradientHandle(null, start, end, 10), null);
    // Exactly on the boundary still hits.
    assert.equal(hitTestGradientHandle(on(10, 0), start, end, 10), "start");
    // Nearest wins when both are in range; exact ties go to the start handle.
    assert.equal(hitTestGradientHandle(on(4, 0), on(0, 0), on(10, 0), 100), "start");
    assert.equal(hitTestGradientHandle(on(5, 0), on(0, 0), on(10, 0), 100), "start");
    assert.equal(hitTestGradientHandle(on(5.1, 0), on(0, 0), on(10, 0), 100), "end");
  });

  it("moveGradientEndpoint moves one endpoint and leaves the other alone", () => {
    const start = on(0, 0);
    const end = on(100, 0);

    const movedEnd = moveGradientEndpoint(start, end, "end", on(80, 60));
    assert.deepEqual(movedEnd, { start: on(0, 0), end: on(80, 60) });
    assert.notEqual(movedEnd.start, start);
    assert.notEqual(movedEnd.end, end);
    assert.deepEqual(end, on(100, 0)); // input not mutated

    const movedStart = moveGradientEndpoint(start, end, "start", on(10, 20));
    assert.deepEqual(movedStart, { start: on(10, 20), end: on(100, 0) });
  });

  it("moveGradientEndpoint snaps to 45° steps and keeps the distance when constrained", () => {
    const start = on(0, 0);
    const end = on(100, 0);

    // Nearly horizontal -> snaps to horizontal, same distance from the fixed point.
    const horizontal = moveGradientEndpoint(start, end, "end", on(100, 10), true);
    near(horizontal.end.x, Math.hypot(100, 10), 1e-9);
    near(horizontal.end.y, 0, 1e-9);

    // 40 degrees -> snaps to 45 degrees.
    const distance = 100;
    const angle = (40 * Math.PI) / 180;
    const target = on(distance * Math.cos(angle), distance * Math.sin(angle));
    const diagonal = moveGradientEndpoint(start, end, "end", target, true);
    near(diagonal.end.x, distance * Math.SQRT1_2, 1e-9);
    near(diagonal.end.y, distance * Math.SQRT1_2, 1e-9);

    // Moving the start point uses the end point as pivot.
    const pivotEnd = on(200, 100);
    const startTarget = on(190, 112);
    const moved = moveGradientEndpoint(on(100, 100), pivotEnd, "start", startTarget, true);
    const expectedLength = Math.hypot(190 - 200, 112 - 100);
    const expectedAngle = Math.round(Math.atan2(112 - 100, 190 - 200) / (Math.PI / 4)) * (Math.PI / 4);
    near(moved.start.x, 200 + Math.cos(expectedAngle) * expectedLength, 1e-9);
    near(moved.start.y, 100 + Math.sin(expectedAngle) * expectedLength, 1e-9);
    assert.deepEqual(moved.end, on(200, 100));
  });

  it("moveGradientEndpoint handles zero-length constraint safely", () => {
    const fixed = on(50, 50);
    const result = moveGradientEndpoint(fixed, fixed, "end", fixed, true);
    assert.deepEqual(result.start, fixed);
    assert.deepEqual(result.end, fixed);
  });
});

describe("small helpers", () => {
  it("copyPoint and midpoint", () => {
    assert.deepEqual(copyPoint({ x: 3, y: 4, type: "cubic" }), { x: 3, y: 4 });
    assert.deepEqual(copyPoint(undefined), { x: 0, y: 0 });
    assert.deepEqual(midpoint(on(0, 0), on(10, 20)), on(5, 10));
  });
});
