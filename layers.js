// Fontra visualization layer for an outward-facing, curvature-colored comb.
import {
  buildComb,
  contourSignedArea,
  contourToSegments,
  curvatureFactor,
} from "./geometry.js";
import { hexToRgba } from "./settings.js";

export const COMB_LAYER_ID = "fontra-curvature-comb.comb";

function editingGlyphSelector(selectionMode) {
  return (visContext) => visContext.glyphsBySelectionMode[selectionMode] || [];
}

export function createLayerDefinitions({ store, unitsPerEm, glyphSelector = editingGlyphSelector }) {
  return {
    combLayer: {
      identifier: COMB_LAYER_ID,
      name: "Curvature Comb",
      selectionFunc: glyphSelector("editing"),
      userSwitchable: true,
      defaultOn: true,
      zIndex: 450,
      screenParameters: { envelopeLineWidth: 1.5, ribLineWidth: 1 },
      draw: (visContext) => drawComb(visContext, store, unitsPerEm),
    },
  };
}

function drawComb({ context, positionedGlyph, parameters }, store, unitsPerEm) {
  const settings = store.get();
  if (!settings.showEnvelope && !settings.showRibs) return;
  const path = positionedGlyph.glyph?.path;
  if (!path?.numContours) return;

  const contours = [];
  let largestArea = 0;
  for (let i = 0; i < path.numContours; i++) {
    const contour = path.getUnpackedContour(i);
    const segments = contourToSegments(contour);
    const area = contour.isClosed ? contourSignedArea(segments) : 0;
    if (Math.abs(area) > Math.abs(largestArea)) largestArea = area;
    contours.push(segments);
  }

  // Properly wound glyph contours share the same filled-side direction, with
  // counter contours reversed. Use the largest closed contour as the outer
  // winding reference, then point all ribs toward the unfilled side.
  const outwardSign = largestArea > 0 ? -1 : 1;
  const upm = unitsPerEm();
  const curvatureScale = curvatureFactor(settings.combScale, upm);
  const combs = contours.map((segments) =>
    buildComb(segments, {
      samples: settings.samples,
      curvatureScale,
      maxRibLength: upm * 0.5,
      outwardSign,
    })
  );
  let maxCurvature = 0;
  for (const comb of combs) {
    for (const rib of comb.ribs) maxCurvature = Math.max(maxCurvature, rib.kappa);
    for (const line of comb.envelopes) {
      for (const point of line) maxCurvature = Math.max(maxCurvature, point.kappa);
    }
  }
  if (!(maxCurvature > 0)) return;

  const colorAt = (kappa, alpha) =>
    hexToRgba(interpolateHex(settings.startColor, settings.endColor, kappa / maxCurvature), alpha);

  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";

  if (settings.showRibs) {
    context.lineWidth = parameters.ribLineWidth;
    for (const comb of combs) {
      for (const rib of comb.ribs) {
        context.strokeStyle = colorAt(rib.kappa, settings.opacity * 0.55);
        context.beginPath();
        context.moveTo(rib.base.x, rib.base.y);
        context.lineTo(rib.tip.x, rib.tip.y);
        context.stroke();
      }
    }
  }

  if (settings.showEnvelope) {
    context.lineWidth = parameters.envelopeLineWidth;
    for (const comb of combs) {
      for (const line of comb.envelopes) {
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1];
          const b = line[i];
          context.strokeStyle = colorAt((a.kappa + b.kappa) / 2, settings.opacity);
          context.beginPath();
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.stroke();
        }
      }
    }
  }
  context.restore();
}

function interpolateHex(start, end, value) {
  const t = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const a = start.slice(1);
  const b = end.slice(1);
  const channels = [0, 2, 4].map((i) =>
    Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)
  );
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
