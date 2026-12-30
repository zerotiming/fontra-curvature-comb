// Fontra editor plugin entry point.
//
// Fontra calls init(editor, pluginPath, internals) when the glyph editor opens.
// `editor` is the editor controller, `pluginPath` the plugin's base URL
// (without trailing slash), and `internals` a few Fontra modules exposed to
// plugins (editor, core, webComponents namespaces).

import { GRADIENT_TOOL_ID, GradientTool } from "./gradient-tool.js";
import { COMB_LAYER_ID, GUIDE_LAYER_ID, createLayerDefinitions } from "./layers.js";
import { CurvatureCombPanel, PANEL_ID, createCurvatureCombPanel } from "./panel.js";
import { SettingsStore } from "./settings.js";

export { COMB_LAYER_ID, GRADIENT_TOOL_ID, GUIDE_LAYER_ID, PANEL_ID };

function getUnitsPerEm(editor) {
  const upm = editor.fontController?.unitsPerEm;
  return typeof upm === "number" && Number.isFinite(upm) && upm > 0 ? upm : 1000;
}

function setButtonTitle(identifier, title) {
  const button = document.querySelector(
    `.tool-button[data-tool="${identifier}"], .subtool-button[data-tool="${identifier}"]`
  );
  if (button) {
    button.title = title;
  }
}

export function init(editor, pluginPath, internals) {
  if (typeof editor.registerVisualizationLayerDefinition !== "function") {
    console.error(
      "Curvature Comb: this Fontra version is too old (missing registerVisualizationLayerDefinition). " +
        "Please update Fontra to 2026.12.0 or newer."
    );
    return;
  }

  const unitsPerEm = () => getUnitsPerEm(editor);
  const store = new SettingsStore({ unitsPerEm: unitsPerEm() });
  const tool = new GradientTool(editor, store);

  // Prefer Fontra's own glyph selector (it knows about editing mode); fall back
  // to the same logic if an older build doesn't expose internals.
  const glyphSelector =
    internals?.editor?.visualizationLayerDefinitions?.glyphSelector ||
    ((selectionMode) => (visContext) => visContext.glyphsBySelectionMode[selectionMode] || []);

  const { combLayer, guideLayer } = createLayerDefinitions({
    store,
    unitsPerEm,
    isToolActive: () => tool.isActive,
    getTool: () => tool,
    glyphSelector,
  });

  // The comb layer is registered first so it appears before the gradient guide
  // in the View menu. It is user-switchable and on by default.
  editor.registerVisualizationLayerDefinition(combLayer);
  editor.registerVisualizationLayerDefinition(guideLayer);

  editor.addEditTool(tool);
  setButtonTitle(tool.identifier, tool.name);

  // Panel. Setting `name` before adding gives the sidebar tab its tooltip.
  const panel = createCurvatureCombPanel(editor, store, tool);
  panel.name = "Curvature Comb";
  panel.iconPath = new URL("./icons/comb.svg", import.meta.url).href;
  editor.addSidebarPanel(panel, "right");
  const tab = document.querySelector(`.sidebar-tab[data-sidebar-name="${PANEL_ID}"]`);
  if (tab) {
    tab.title = "Curvature Comb";
  }

  // Any settings change repaints the canvas; the panel keeps itself in sync
  // through its own store subscription.
  store.subscribe(() => editor.canvasController.requestUpdate());

  // addEditTool() creates the new tool button with the "selected" class. Put
  // the selection back on whichever tool was actually active.
  editor.setSelectedTool(editor.selectedToolIdentifier || "pointer-tool");

  // Keep the panel's enabled checkbox in sync with the layer state, including
  // when the user toggles it from the View menu.
  return { store, tool, panel };
}

export default init;

// Re-exported for tests that want to inspect the panel class directly.
export { CurvatureCombPanel };
