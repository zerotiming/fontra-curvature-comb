// Fontra editor plugin entry point.
//
// Fontra calls init(editor, pluginPath, internals) when the glyph editor opens.
// `editor` is the editor controller, `pluginPath` the plugin's base URL
// (without trailing slash), and `internals` a few Fontra modules exposed to
// plugins (editor, core, webComponents namespaces).

import { COMB_LAYER_ID, createLayerDefinitions } from "./layers.js";
import { CurvatureCombPanel, PANEL_ID, createCurvatureCombPanel } from "./panel.js";
import { SettingsStore } from "./settings.js";

export { COMB_LAYER_ID, PANEL_ID };

function getUnitsPerEm(editor) {
  try {
    const upm = editor.fontController?.unitsPerEm;
    return typeof upm === "number" && Number.isFinite(upm) && upm > 0 ? upm : 1000;
  } catch {
    // Fontra 2026.12.1 exposes fontController before its model is ready.
    return 1000;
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
  // Do not inspect fontController here: Fontra may still be initializing it.
  const store = new SettingsStore();

  // Prefer Fontra's own glyph selector (it knows about editing mode); fall back
  // to the same logic if an older build doesn't expose internals.
  const glyphSelector =
    internals?.editor?.visualizationLayerDefinitions?.glyphSelector ||
    ((selectionMode) => (visContext) => visContext.glyphsBySelectionMode[selectionMode] || []);

  const { combLayer } = createLayerDefinitions({
    store,
    unitsPerEm,
    glyphSelector,
  });

  editor.registerVisualizationLayerDefinition(combLayer);

  // Panel. Setting `name` before adding gives the sidebar tab its tooltip.
  const panel = createCurvatureCombPanel(editor, store);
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

  // Keep the panel's enabled checkbox in sync with the layer state, including
  // when the user toggles it from the View menu.
  return { store, panel };
}

export default init;

// Re-exported for tests that want to inspect the panel class directly.
export { CurvatureCombPanel };
