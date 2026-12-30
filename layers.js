// Fontra visualization layers: the curvature comb itself, and an always-
// available gradient axis guide with draggable A/B endpoint handles.

import { buildComb, contourToSegments, curvatureFactor } from "./geometry.js";
import { hexToRgba } from "./settings.js";

export const COMB_LAYER_ID = "fontra-curvature-comb.comb";
export const GUIDE_LAYER_ID = "fontra-curvature-comb.gradient-guide";

// Very tiny radii of curvature can produce absurdly long ribs (numerically
// correct, visually useless). Cap ribs at half the em square.
const MAX_RIB_LENGTH_EM = 0.5;

// Same shape as Fontra's glyphSelector(selectionMode) factory: returns a
// selection function that picks the editing glyphs.
function editingGlyphSelector(selectionMode) {
  return (visContext) => visContext.glyphsBySelectionMode[selectionMode] || [];
}

export function createLayerDefinitions({
  store,
  unitsPerEm,
  isToolActive = () => false,
  getTool = () => undefined,
  glyphSelector = editingGlyphSelector,
}) {
  const selectionFunc = glyphSelector("editing");

  const combLayer = {
    identifier: COMB_LAYER_ID,
    name: "Curvature Comb",
    selectionFunc,
    userSwitchable: true,
    defaultOn: true,
    zIndex: 450,
    screenParameters: {
      envelopeLineWidth: 1.5,
      ribLineWidth: 1,
    },
    draw: (visContext) => drawComb(visContext, store, unitsPerEm),
  };

  const guideLayer = {
    identifier: GUIDE_LAYER_ID,
    name: "Curvature Comb Gradient Axis",
    selectionFunc,
    userSwitchable: false,
    zIndex: 650,
    screenParameters: {
      handleRadius: 5,
      handleStrokeWidth: 1.5,
      guideLineWidth: 1.25,
      dashLength: 4,
      gapLength: 4,
      labelFontSize: 11,
      labelOffset: 7,
    },
    draw: (visContext) =>
      drawGradientGuide(visContext, store, isToolActive, getTool),
  };

  return { combLayer, guideLayer };
}

function drawComb({ context, positionedGlyph, parameters }, store, unitsPerEm) {
  const settings = store.get();
  if (!settings.showEnvelope && !settings.showRibs) {
    return;
  }
  const path = positionedGlyph.glyph?.path;
  if (!path?.numContours) {
    return;
  }

  const upm = unitsPerEm();
  const curvatureScale = curvatureFactor(settings.combScale, upm);
  const envelopes = [];
  const ribs = [];

  for (let contourIndex = 0; contourIndex < path.numContours; contourIndex++) {
    const contour = path.getUnpackedContour(contourIndex);
    const segments = contourToSegments(contour);
    const comb = buildComb(segments, {
      samples: settings.samples,
      curvatureScale,
      maxRibLength: upm * MAX_RIB_LENGTH_EM,
      mode: settings.absoluteCurvature ? "absolute" : "signed",
    });
    envelopes.push(...comb.envelopes);
    ribs.push(...comb.ribs);
  }

  if (!envelopes.length) {
    return;
  }

  // Canvas linear gradients are defined in the same (glyph) coordinate space
  // as everything else in this layer. The stroke style itself carries the
  // colors and opacity, so both ribs and envelope follow the plane gradient.
  const gradient = context.createLinearGradient(
    settings.gradientStart.x,
    settings.gradientStart.y,
    settings.gradientEnd.x,
    settings.gradientEnd.y
  );
  gradient.addColorStop(0, hexToRgba(settings.startColor, settings.opacity));
  gradient.addColorStop(1, hexToRgba(settings.endColor, settings.opacity));

  context.save();
  context.strokeStyle = gradient;

  if (settings.showRibs && ribs.length) {
    context.globalAlpha = 0.55;
    context.lineWidth = parameters.ribLineWidth;
    context.lineCap = "round";
    context.beginPath();
    for (const rib of ribs) {
      context.moveTo(rib.base.x, rib.base.y);
      context.lineTo(rib.tip.x, rib.tip.y);
    }
    context.stroke();
  }

  if (settings.showEnvelope) {
    context.globalAlpha = 1;
    context.lineWidth = parameters.envelopeLineWidth;
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const envelope of envelopes) {
      context.beginPath();
      envelope.forEach((point, index) => {
        if (index === 0) {
          context.moveTo(point.x, point.y);
        } else {
          context.lineTo(point.x, point.y);
        }
      });
      context.stroke();
    }
  }

  context.restore();
}

function drawGradientGuide(
  { context, positionedGlyph, parameters, controller },
  store,
  isToolActive,
  getTool
) {
  const settings = store.get();
  const tool = getTool();
  const toolActive = !!isToolActive();
  if (!settings.showGradientAxis && !toolActive) {
    return;
  }

  const start = settings.gradientStart;
  const end = settings.gradientEnd;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const onePixel = controller.onePixelUnit;

  const gradient = (alpha) => {
    const g = context.createLinearGradient(start.x, start.y, end.x, end.y);
    g.addColorStop(0, hexToRgba(settings.startColor, alpha));
    g.addColorStop(1, hexToRgba(settings.endColor, alpha));
    return g;
  };

  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";

  if (length > 1e-6) {
    const ux = dx / length;
    const uy = dy / length;

    // Dotted extension of the gradient axis across the visible canvas, to
    // make the plane direction readable even when the handles are off-screen.
    if (typeof controller.getViewBox === "function") {
      const viewBox = controller.getViewBox();
      const xMin = viewBox.xMin - (positionedGlyph.x || 0);
      const xMax = viewBox.xMax - (positionedGlyph.x || 0);
      const yMin = viewBox.yMin - (positionedGlyph.y || 0);
      const yMax = viewBox.yMax - (positionedGlyph.y || 0);
      const mx = (start.x + end.x) / 2;
      const my = (start.y + end.y) / 2;
      const reach = 2 * Math.hypot(xMax - xMin, yMax - yMin);
      context.save();
      context.strokeStyle = gradient(0.5);
      context.lineWidth = parameters.guideLineWidth;
      context.setLineDash([parameters.dashLength, parameters.gapLength]);
      context.beginPath();
      context.moveTo(mx - ux * reach, my - uy * reach);
      context.lineTo(mx + ux * reach, my + uy * reach);
      context.stroke();
      context.restore();
    }

    // Solid segment from A to B.
    context.strokeStyle = gradient(0.95);
    context.lineWidth = parameters.guideLineWidth;
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();
  }

  const handles = [
    { name: "A", point: start, color: settings.startColor, key: "start" },
    { name: "B", point: end, color: settings.endColor, key: "end" },
  ];

  for (const handle of handles) {
    const hot =
      toolActive &&
      tool &&
      (tool.dragHandle === handle.key || tool.hoverHandle === handle.key);
    const radius = parameters.handleRadius * (hot ? 1.25 : 1);

    context.beginPath();
    context.arc(handle.point.x, handle.point.y, radius, 0, 2 * Math.PI);
    context.fillStyle = handle.color;
    context.fill();
    context.lineWidth = parameters.handleStrokeWidth;
    context.strokeStyle = hot ? "#FFFFFF" : "rgba(255, 255, 255, 0.9)";
    context.stroke();

    // Upright label next to the handle (undo the canvas y-flip for text).
    const offset = radius + parameters.labelOffset * onePixel;
    context.save();
    context.translate(handle.point.x + offset, handle.point.y + offset);
    context.scale(1, -1);
    context.font = `bold ${parameters.labelFontSize}px sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = handle.color;
    context.fillText(handle.name, 0, 0);
    context.restore();
  }

  context.restore();
}
