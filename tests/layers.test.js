import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  COMB_LAYER_ID,
  GUIDE_LAYER_ID,
  createLayerDefinitions,
} from "../layers.js";
import { SettingsStore } from "../settings.js";

function makeStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

function makeContext() {
  const calls = [];
  const state = {
    gradientStops: [],
    strokeStyles: [],
    arcs: [],
    texts: [],
    strokeCount: 0,
    fillCount: 0,
  };
  const context = {
    calls,
    state,
    globalAlpha: 1,
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    font: "",
    textAlign: "start",
    textBaseline: "alphabetic",
    save() {
      calls.push(["save"]);
    },
    restore() {
      calls.push(["restore"]);
    },
    createLinearGradient(x0, y0, x1, y1) {
      const gradient = {
        kind: "gradient",
        coords: [x0, y0, x1, y1],
        stops: [],
        addColorStop(offset, color) {
          gradient.stops.push([offset, color]);
        },
      };
      state.gradientStops.push(gradient);
      return gradient;
    },
    beginPath() {
      calls.push(["beginPath"]);
    },
    moveTo(x, y) {
      calls.push(["moveTo", x, y]);
    },
    lineTo(x, y) {
      calls.push(["lineTo", x, y]);
    },
    arc(x, y, r, start, end) {
      state.arcs.push({ x, y, r, start, end });
    },
    stroke() {
      state.strokeCount++;
      state.strokeStyles.push(context.strokeStyle);
    },
    fill() {
      state.fillCount++;
    },
    fillText(text, x, y) {
      state.texts.push({ text, x, y });
    },
    translate(x, y) {
      calls.push(["translate", x, y]);
    },
    scale(x, y) {
      calls.push(["scale", x, y]);
    },
    setLineDash(dash) {
      calls.push(["setLineDash", dash]);
    },
  };
  return context;
}

function makeCircleContour(R = 100) {
  const K = (4 / 3) * (Math.SQRT2 - 1) * R;
  const on = (x, y) => ({ x, y });
  const cubic = (x, y) => ({ x, y, type: "cubic" });
  return {
    isClosed: true,
    points: [
      on(R, 0),
      cubic(R, K),
      cubic(K, R),
      on(0, R),
      cubic(-K, R),
      cubic(-R, K),
      on(-R, 0),
      cubic(-R, -K),
      cubic(-K, -R),
      on(0, -R),
      cubic(K, -R),
      cubic(R, -K),
    ],
  };
}

function makePositionedGlyph(contours) {
  const path = {
    numContours: contours.length,
    getUnpackedContour: (index) => contours[index],
  };
  return { x: 0, y: 0, glyph: { path } };
}

function makeController() {
  return {
    onePixelUnit: 1,
    getViewBox: () => ({ xMin: -200, yMin: -200, xMax: 700, yMax: 900 }),
  };
}

function makeLayerParameters(layer, scale = 1) {
  return Object.fromEntries(
    Object.entries(layer.screenParameters || {}).map(([key, value]) => [key, value * scale])
  );
}

function setup(toolState = {}) {
  const store = new SettingsStore({ storage: makeStorage(), unitsPerEm: 1000 });
  const tool = { hoverHandle: null, dragHandle: null, ...toolState };
  const active = { value: false };
  const { combLayer, guideLayer } = createLayerDefinitions({
    store,
    unitsPerEm: () => 1000,
    isToolActive: () => active.value,
    getTool: () => tool,
  });
  return { store, tool, active, combLayer, guideLayer };
}

describe("layer definitions", () => {
  it("expose the expected metadata", () => {
    const { combLayer, guideLayer } = setup();
    assert.equal(combLayer.identifier, COMB_LAYER_ID);
    assert.equal(combLayer.name, "Curvature Comb");
    assert.equal(combLayer.userSwitchable, true);
    assert.equal(combLayer.defaultOn, true);
    assert.ok(combLayer.screenParameters.envelopeLineWidth > 0);
    assert.ok(combLayer.screenParameters.ribLineWidth > 0);

    assert.equal(guideLayer.identifier, GUIDE_LAYER_ID);
    assert.equal(guideLayer.userSwitchable, false);
    assert.ok(guideLayer.zIndex > combLayer.zIndex);
    assert.ok(guideLayer.screenParameters.handleRadius > 0);
  });

  it("select only the glyphs being edited", () => {
    const { combLayer } = setup();
    const editing = [{ name: "A" }];
    const others = [{ name: "B" }];
    const visContext = {
      glyphsBySelectionMode: { editing, selected: others, all: [...editing, ...others] },
    };
    assert.deepEqual(combLayer.selectionFunc(visContext, combLayer), editing);
    assert.deepEqual(
      combLayer.selectionFunc({ glyphsBySelectionMode: {} }, combLayer),
      []
    );
  });
});

describe("comb layer drawing", () => {
  it("strokes ribs and envelope with a plane-space linear gradient", () => {
    const { combLayer, store } = setup();
    const context = makeContext();
    combLayer.draw({
      context,
      positionedGlyph: makePositionedGlyph([makeCircleContour(100)]),
      parameters: makeLayerParameters(combLayer),
      model: {},
      controller: makeController(),
    });

    assert.equal(context.state.gradientStops.length, 1);
    const gradient = context.state.gradientStops[0];
    assert.deepEqual(gradient.coords, [0, 0, 500, 0]);
    assert.deepEqual(gradient.stops, [
      [0, "rgba(47, 124, 246, 0.9)"],
      [1, "rgba(245, 135, 31, 0.9)"],
    ]);
    // Ribs batch + 4 envelopes = 5 strokes, all using the gradient.
    assert.equal(context.state.strokeCount, 5);
    for (const style of context.state.strokeStyles) {
      assert.equal(style, gradient);
    }
    // At least some rib lines were emitted.
    assert.ok(context.calls.some(([name]) => name === "lineTo"));

    // Changing colors/opacity/axis is reflected immediately.
    store.set({
      startColor: "#000000",
      endColor: "#FFFFFF",
      opacity: 0.5,
      gradientStart: { x: 10, y: 20 },
      gradientEnd: { x: 110, y: 220 },
    });
    const context2 = makeContext();
    combLayer.draw({
      context: context2,
      positionedGlyph: makePositionedGlyph([makeCircleContour(100)]),
      parameters: makeLayerParameters(combLayer),
      model: {},
      controller: makeController(),
    });
    const gradient2 = context2.state.gradientStops[0];
    assert.deepEqual(gradient2.coords, [10, 20, 110, 220]);
    assert.deepEqual(gradient2.stops, [
      [0, "rgba(0, 0, 0, 0.5)"],
      [1, "rgba(255, 255, 255, 0.5)"],
    ]);
  });

  it("draws only the enabled parts", () => {
    const { combLayer, store } = setup();
    const glyph = makePositionedGlyph([makeCircleContour(100)]);
    const draw = () => {
      const context = makeContext();
      combLayer.draw({
        context,
        positionedGlyph: glyph,
        parameters: makeLayerParameters(combLayer),
        model: {},
        controller: makeController(),
      });
      return context;
    };

    store.set({ showRibs: false, showEnvelope: true });
    assert.equal(draw().state.strokeCount, 4);

    store.set({ showRibs: true, showEnvelope: false });
    assert.equal(draw().state.strokeCount, 1);

    store.set({ showRibs: false, showEnvelope: false });
    assert.equal(draw().state.strokeCount, 0);

    store.set({ showRibs: true, showEnvelope: true });
    assert.equal(draw().state.strokeCount, 5);
  });

  it("uses absolute curvature when requested", () => {
    const { combLayer, store } = setup();
    // Mirror the circle's y coordinates to make it run clockwise, so signed
    // and absolute curvature point to opposite sides.
    const clockwise = makeCircleContour(100);
    clockwise.points = clockwise.points.map((p) => ({ ...p, y: -p.y }));
    const glyph = makePositionedGlyph([clockwise]);
    const firstLineTo = () => {
      const context = makeContext();
      combLayer.draw({
        context,
        positionedGlyph: glyph,
        parameters: makeLayerParameters(combLayer),
        model: {},
        controller: makeController(),
      });
      return context.calls.find(([name]) => name === "lineTo");
    };

    store.set({ showEnvelope: false });
    const signed = firstLineTo();
    store.set({ absoluteCurvature: true });
    const absolute = firstLineTo();
    assert.ok(signed && absolute);

    // For the clockwise circle, signed ribs point inward (the negative
    // curvature side); absolute ribs point to the left of travel, outward.
    const R = 100;
    const distanceFromCenter = (point) => Math.hypot(point[1], point[2]);
    assert.ok(distanceFromCenter(signed) < R + 1e-6);
    assert.ok(distanceFromCenter(absolute) > R - 1e-6);
    assert.notDeepEqual(signed, absolute);
  });

  it("does nothing for glyphs without contours", () => {
    const { combLayer } = setup();
    for (const positionedGlyph of [
      makePositionedGlyph([]),
      { x: 0, y: 0, glyph: {} },
      { x: 0, y: 0, glyph: { path: null } },
    ]) {
      const context = makeContext();
      combLayer.draw({
        context,
        positionedGlyph,
        parameters: makeLayerParameters(combLayer),
        model: {},
        controller: makeController(),
      });
      assert.equal(context.state.gradientStops.length, 0);
      assert.equal(context.state.strokeCount, 0);
    }
  });
});

describe("gradient guide layer drawing", () => {
  const glyph = { x: 0, y: 0, glyph: {} };

  function drawGuide(env, parametersScale = 1) {
    const context = makeContext();
    env.guideLayer.draw({
      context,
      positionedGlyph: glyph,
      parameters: makeLayerParameters(env.guideLayer, parametersScale),
      model: {},
      controller: makeController(),
    });
    return context;
  }

  it("is hidden while the tool is inactive and the axis option is off", () => {
    const env = setup();
    const context = drawGuide(env);
    assert.equal(context.state.arcs.length, 0);
    assert.equal(context.state.strokeCount, 0);
    assert.equal(context.state.texts.length, 0);
  });

  it("is shown when the axis option is on, without the tool", () => {
    const env = setup();
    env.store.set({ showGradientAxis: true });
    const context = drawGuide(env);
    assert.equal(context.state.arcs.length, 2);
    assert.deepEqual(context.state.arcs.map((arc) => arc.r), [5, 5]);
    assert.deepEqual(context.state.texts.map((t) => t.text), ["A", "B"]);
    // Extension line (dashed) + solid segment + two handle outlines.
    assert.equal(context.state.strokeCount, 4);
    assert.ok(context.calls.some(([name, dash]) => name === "setLineDash" && dash.length === 2));
    // Handles are drawn at the configured plane positions.
    assert.equal(context.state.arcs[0].x, 0);
    assert.equal(context.state.arcs[0].y, 0);
    assert.equal(context.state.arcs[1].x, 500);
    assert.equal(context.state.arcs[1].y, 0);
  });

  it("is shown while the tool is active, even without the axis option", () => {
    const env = setup();
    env.active.value = true;
    const context = drawGuide(env);
    assert.equal(context.state.arcs.length, 2);
    assert.equal(context.state.texts.length, 2);
  });

  it("enlarges the hovered or dragged handle", () => {
    const env = setup();
    env.active.value = true;
    env.tool.hoverHandle = "start";
    let context = drawGuide(env);
    assert.ok(context.state.arcs[0].r > context.state.arcs[1].r);

    env.tool.hoverHandle = null;
    env.tool.dragHandle = "end";
    context = drawGuide(env);
    assert.ok(context.state.arcs[1].r > context.state.arcs[0].r);
  });

  it("follows gradient settings and screen scaling", () => {
    const env = setup();
    env.store.set({
      showGradientAxis: true,
      gradientStart: { x: 20, y: 30 },
      gradientEnd: { x: 20, y: 430 },
      startColor: "#FF0000",
      endColor: "#00FF00",
    });
    const context = drawGuide(env, 2);
    assert.equal(context.state.arcs[0].x, 20);
    assert.equal(context.state.arcs[0].y, 30);
    assert.equal(context.state.arcs[1].x, 20);
    assert.equal(context.state.arcs[1].y, 430);
    // Parameters are scaled by Fontra (screenParameters * 1/magnification).
    assert.deepEqual(context.state.arcs.map((arc) => arc.r), [10, 10]);
    const [firstGradient, secondGradient] = context.state.gradientStops;
    assert.deepEqual(firstGradient.stops, [
      [0, "rgba(255, 0, 0, 0.5)"],
      [1, "rgba(0, 255, 0, 0.5)"],
    ]);
    assert.deepEqual(secondGradient.stops, [
      [0, "rgba(255, 0, 0, 0.95)"],
      [1, "rgba(0, 255, 0, 0.95)"],
    ]);
  });

  it("still draws handles for a degenerate (zero length) gradient", () => {
    const env = setup();
    env.store.set({ showGradientAxis: true, gradientStart: { x: 40, y: 40 }, gradientEnd: { x: 40, y: 40 } });
    const context = drawGuide(env);
    assert.equal(context.state.arcs.length, 2);
    assert.equal(context.state.texts.length, 2);
    // No extension or solid line for a zero-length gradient; only handle outlines.
    assert.equal(context.state.strokeCount, 2);
  });
});
