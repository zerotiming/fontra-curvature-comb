// Right-sidebar panel: comb appearance controls and the gradient plane editor.

import { gradientPointsForBounds } from "./geometry.js";
import { clamp, normalizeHexColor, SETTING_LIMITS } from "./settings.js";
import { COMB_LAYER_ID } from "./layers.js";

export const PANEL_ID = "curvature-comb";
const PANEL_TAG = "curvature-comb-panel";

function formatNumber(value, decimals = 2) {
  const f = 10 ** decimals;
  return String(Math.round(value * f) / f);
}

const STYLES = `
  :host {
    display: block;
    height: 100%;
    overflow: hidden auto;
    color: var(--ui-element-foreground-color);
    font-size: 0.9em;
  }

  * {
    box-sizing: border-box;
  }

  .panel {
    padding: 1em;
    display: flex;
    flex-direction: column;
    gap: 0.45em;
  }

  .panel-title {
    font-weight: bold;
    font-size: 1.05em;
  }

  .section-title {
    font-weight: bold;
    margin-top: 0.6em;
    padding-top: 0.55em;
    border-top: 1px solid var(--horizontal-rule-color);
  }

  .form-grid {
    display: grid;
    grid-template-columns: 6.6em minmax(0, 1fr);
    align-items: center;
    gap: 0.4em 0.5em;
  }

  .form-grid > label {
    text-align: right;
    white-space: nowrap;
  }

  .pair {
    display: flex;
    align-items: center;
    gap: 0.3em;
    min-width: 0;
  }

  .pair input[type="range"] {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
  }

  .pair input[type="number"] {
    flex: 0 0 auto;
    width: 4.3em;
  }

  .coords span {
    opacity: 0.7;
    font-size: 0.85em;
  }

  .coords input[type="number"] {
    width: 4.4em;
    flex: 1 1 auto;
    min-width: 0;
  }

  input[type="number"],
  input[type="text"] {
    background-color: var(--text-input-background-color);
    color: var(--text-input-foreground-color);
    border: 1px solid transparent;
    border-radius: 0.25em;
    outline: none;
    padding: 0.15em 0.35em;
    font: inherit;
  }

  input[type="number"]:focus,
  input[type="text"]:focus {
    border-color: #2f7cf6;
  }

  input.invalid {
    border-color: #e5484d;
  }

  input[type="color"] {
    flex: 0 0 auto;
    width: 2.2em;
    height: 1.7em;
    padding: 0;
    border: 1px solid var(--horizontal-rule-color);
    border-radius: 0.25em;
    background: none;
    cursor: pointer;
  }

  input[type="color"]::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  input[type="color"]::-webkit-color-swatch {
    border: none;
  }

  .gradient-preview {
    height: 1.7em;
    border-radius: 0.3em;
    border: 1px solid var(--horizontal-rule-color);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 0.5em;
    font-size: 0.8em;
    font-weight: bold;
    color: #fff;
    text-shadow: 0 0 3px #000, 0 0 2px #000;
    user-select: none;
  }

  label.checkbox {
    display: flex;
    align-items: center;
    gap: 0.4em;
    cursor: pointer;
    user-select: none;
  }

  label.checkbox input {
    margin: 0;
    accent-color: #2f7cf6;
  }

  .button-row {
    display: flex;
    gap: 0.35em;
    flex-wrap: wrap;
  }

  button {
    flex: 1 1 auto;
    padding: 0.38em 0.5em;
    border-radius: 0.3em;
    border: 1px solid var(--horizontal-rule-color);
    background-color: var(--ui-element-background-color, #8882);
    color: var(--ui-element-foreground-color);
    font: inherit;
    cursor: pointer;
    white-space: nowrap;
  }

  button:hover {
    border-color: #2f7cf6;
  }

  button.primary {
    background-color: #2f7cf6;
    border-color: #2f7cf6;
    color: #fff;
    font-weight: bold;
  }

  button.primary:hover {
    background-color: #1f6ae0;
  }

  button.primary.active {
    background-color: #e5484d;
    border-color: #e5484d;
  }

  button.secondary {
    flex: 0 0 auto;
    opacity: 0.85;
  }

  .reset-row {
    display: flex;
    justify-content: flex-end;
    margin-top: 0.2em;
  }

  .help {
    margin-top: 0.6em;
    padding-top: 0.55em;
    border-top: 1px solid var(--horizontal-rule-color);
    font-size: 0.86em;
    line-height: 1.4;
    opacity: 0.85;
  }

  .help p {
    margin: 0 0 0.5em 0;
  }

  kbd {
    font-family: inherit;
    font-size: 0.9em;
    padding: 0 0.25em;
    border: 1px solid var(--horizontal-rule-color);
    border-radius: 0.2em;
  }
`;

const TEMPLATE = `
  <style>${STYLES}</style>
  <div class="panel">
    <div class="panel-title">Curvature Comb</div>
    <label class="checkbox" title="Show or hide the comb (also available in View → Glyph editor appearance → Curvature Comb)">
      <input type="checkbox" data-role="enabled"> Show curvature comb
    </label>

    <div class="section-title">Comb</div>
    <div class="form-grid">
      <label>Scale</label>
      <div class="pair">
        <input type="range" data-role="combScaleRange" min="0.05" max="10" step="0.05" title="Scales the rib length">
        <input type="number" data-role="combScaleNumber" min="0.05" max="10" step="0.05" title="Scales the rib length">
      </div>
      <label>Samples</label>
      <div class="pair">
        <input type="number" data-role="samples" min="2" max="200" step="1" title="Samples per curved segment">
      </div>
      <label>Opacity</label>
      <div class="pair">
        <input type="range" data-role="opacityRange" min="0" max="1" step="0.01" title="Comb opacity">
        <input type="number" data-role="opacityNumber" min="0" max="1" step="0.05" title="Comb opacity">
      </div>
    </div>
    <label class="checkbox"><input type="checkbox" data-role="showEnvelope"> Envelope</label>
    <label class="checkbox"><input type="checkbox" data-role="showRibs"> Ribs</label>
    <label class="checkbox" title="Draw all ribs on the left-hand side instead of the signed curvature side">
      <input type="checkbox" data-role="absoluteCurvature"> Absolute curvature (|κ|)
    </label>

    <div class="section-title">Gradient plane</div>
    <div class="gradient-preview" data-role="preview"><span>A</span><span>B</span></div>
    <div class="form-grid">
      <label>Start color</label>
      <div class="pair">
        <input type="color" data-role="startColorPicker" title="Gradient color at point A">
        <input type="text" data-role="startColorHex" maxlength="7" spellcheck="false" title="Hex color for point A">
      </div>
      <label>End color</label>
      <div class="pair">
        <input type="color" data-role="endColorPicker" title="Gradient color at point B">
        <input type="text" data-role="endColorHex" maxlength="7" spellcheck="false" title="Hex color for point B">
      </div>
      <label>Point A</label>
      <div class="pair coords">
        <span>X</span><input type="number" data-role="startX" data-point="start" data-axis="x" step="1" title="A: x in glyph coordinates">
        <span>Y</span><input type="number" data-role="startY" data-point="start" data-axis="y" step="1" title="A: y in glyph coordinates">
      </div>
      <label>Point B</label>
      <div class="pair coords">
        <span>X</span><input type="number" data-role="endX" data-point="end" data-axis="x" step="1" title="B: x in glyph coordinates">
        <span>Y</span><input type="number" data-role="endY" data-point="end" data-axis="y" step="1" title="B: y in glyph coordinates">
      </div>
    </div>

    <div class="button-row">
      <button type="button" data-role="fitHorizontal" title="Put A and B at the left and right middle of the selected glyph's bounds">Horizontal</button>
      <button type="button" data-role="fitVertical" title="Put A and B at the bottom and top middle of the selected glyph's bounds">Vertical</button>
      <button type="button" data-role="fitDiagonal" title="Put A at the bottom-left and B at the top-right of the selected glyph's bounds">Diagonal</button>
    </div>
    <label class="checkbox" title="Also show the gradient axis and A/B handles when the gradient tool is not active">
      <input type="checkbox" data-role="showGradientAxis"> Show gradient axis when not dragging
    </label>
    <div class="button-row">
      <button type="button" class="primary" data-role="toggleTool">Drag endpoints</button>
    </div>
    <div class="reset-row">
      <button type="button" class="secondary" data-role="reset" title="Restore all comb and gradient settings to their defaults">Reset to defaults</button>
    </div>

    <div class="help">
      <p><b>Reading the comb:</b> each rib starts on the curve and extends toward its center of curvature: to the left of the drawing direction where the curve turns left, to the right where it turns right. Ribs grow longer where the curve is tighter and switch sides where curvature changes sign. Tick <i>Absolute curvature</i> to always draw them on the left of the drawing direction.</p>
      <p><b>Gradient plane:</b> the comb is painted with a linear gradient from point A to point B, both in glyph coordinates. Click <i>Drag endpoints</i>, then drag the A and B handles on the canvas; hold <kbd>Shift</kbd> to snap to 45°. You can also type coordinates or fit the axis to the selected glyph.</p>
      <p>The comb uses only the contours of the glyph being edited; components are not included. Settings are saved in this browser.</p>
    </div>
  </div>
`;

export class CurvatureCombPanel extends HTMLElement {
  identifier = PANEL_ID;
  name = "Curvature Comb";

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.iconPath = new URL("./icons/comb.svg", import.meta.url).href;
    this.shadowRoot.innerHTML = TEMPLATE;
    this.controls = {};
    for (const element of this.shadowRoot.querySelectorAll("[data-role]")) {
      this.controls[element.dataset.role] = element;
    }
    this._bound = false;
  }

  /** Called once by the plugin entry point after construction. */
  setup(editor, store, tool) {
    this.editor = editor;
    this.store = store;
    this.tool = tool;

    if (!this._bound) {
      this._bound = true;
      this._bindControls();
    }
    this._refresh(false);
    this._refreshToolState();
    return this;
  }

  toggle(on, focus) {
    if (on) {
      this._refresh(true);
      this._refreshToolState();
    }
  }

  // --- binding ---------------------------------------------------------------

  _bindControls() {
    const c = this.controls;
    const layersSettings = this.editor.visualizationLayersSettings;

    // Enabled checkbox <-> Fontra's visualization layer setting.
    c.enabled.checked = !!layersSettings.model[COMB_LAYER_ID];
    c.enabled.addEventListener("change", () => {
      layersSettings.model[COMB_LAYER_ID] = c.enabled.checked;
    });
    layersSettings.addKeyListener(COMB_LAYER_ID, (event) => {
      c.enabled.checked = !!event.newValue;
    });

    this._bindPair(c.combScaleRange, c.combScaleNumber, "combScale", SETTING_LIMITS.combScale, 2);
    this._bindPair(c.opacityRange, c.opacityNumber, "opacity", SETTING_LIMITS.opacity, 2);

    c.samples.addEventListener("input", () => {
      const value = readNumberInput(c.samples);
      if (value !== undefined) {
        this.store.set({ samples: value });
      }
    });
    c.samples.addEventListener("change", () => this._refresh(false));

    for (const [role, key] of [
      ["showEnvelope", "showEnvelope"],
      ["showRibs", "showRibs"],
      ["absoluteCurvature", "absoluteCurvature"],
      ["showGradientAxis", "showGradientAxis"],
    ]) {
      c[role].addEventListener("change", () => {
        this.store.set({ [key]: c[role].checked });
      });
    }

    this._bindColor(c.startColorPicker, c.startColorHex, "startColor");
    this._bindColor(c.endColorPicker, c.endColorHex, "endColor");

    for (const role of ["startX", "startY", "endX", "endY"]) {
      const input = c[role];
      input.addEventListener("input", () => {
        const value = readNumberInput(input);
        if (value === undefined) {
          return;
        }
        const settings = this.store.get();
        const isStart = input.dataset.point === "start";
        const current = isStart ? settings.gradientStart : settings.gradientEnd;
        const next = { x: current.x, y: current.y, [input.dataset.axis]: value };
        this.store.set(isStart ? { gradientStart: next } : { gradientEnd: next });
      });
      input.addEventListener("change", () => this._refresh(false));
    }

    c.fitHorizontal.addEventListener("click", () => this._fitGradient("horizontal"));
    c.fitVertical.addEventListener("click", () => this._fitGradient("vertical"));
    c.fitDiagonal.addEventListener("click", () => this._fitGradient("diagonal"));

    c.toggleTool.addEventListener("click", () => this.tool.toggleFromPanel());
    c.reset.addEventListener("click", () => this.store.reset());

    this.store.subscribe(() => this._refresh(true));
    this.tool.addListener(() => this._refreshToolState());
  }

  _bindPair(rangeElement, numberElement, key, limits, decimals) {
    const apply = (element) => {
      const value = readNumberInput(element);
      if (value === undefined) {
        return;
      }
      this.store.set({ [key]: clamp(value, limits.min, limits.max) });
    };
    rangeElement.addEventListener("input", () => apply(rangeElement));
    numberElement.addEventListener("input", () => apply(numberElement));
    rangeElement.addEventListener("change", () => this._refresh(false));
    numberElement.addEventListener("change", () => this._refresh(false));
    // Keep the number field's precision predictable; the stored value itself is
    // sanitized by the settings store.
    numberElement.dataset.decimals = String(decimals);
  }

  _bindColor(picker, hexInput, key) {
    picker.addEventListener("input", () => {
      this.store.set({ [key]: picker.value });
    });
    hexInput.addEventListener("input", () => {
      const normalized = normalizeHexColor(hexInput.value);
      hexInput.classList.toggle("invalid", !normalized && hexInput.value.trim() !== "");
      if (normalized) {
        this.store.set({ [key]: normalized });
      }
    });
    hexInput.addEventListener("change", () => {
      hexInput.classList.remove("invalid");
      this._refresh(false);
    });
  }

  // --- actions ---------------------------------------------------------------

  _unitsPerEm() {
    const upm = this.editor.fontController?.unitsPerEm;
    if (typeof upm === "number" && Number.isFinite(upm) && upm > 0) {
      return upm;
    }
    return this.store.unitsPerEm || 1000;
  }

  _getReferenceBounds() {
    const glyph = this.editor.sceneModel?.getSelectedPositionedGlyph?.()?.glyph;
    for (const bounds of [glyph?.bounds, glyph?.controlBounds]) {
      if (
        bounds &&
        ["xMin", "yMin", "xMax", "yMax"].every((key) => Number.isFinite(bounds[key]))
      ) {
        return bounds;
      }
    }
    const upm = this._unitsPerEm();
    return { xMin: 0, yMin: -0.2 * upm, xMax: 0.5 * upm, yMax: 0.8 * upm };
  }

  _fitGradient(mode) {
    const { start, end } = gradientPointsForBounds(this._getReferenceBounds(), mode);
    this.store.set({ gradientStart: start, gradientEnd: end });
  }

  // --- syncing controls from state -------------------------------------------

  _refresh(skipFocused) {
    if (!this.store) {
      return;
    }
    const settings = this.store.get();
    const c = this.controls;
    const active = this.shadowRoot.activeElement;
    const set = (element, value) => {
      if (skipFocused && element === active) {
        return;
      }
      element.value = value;
    };
    const setChecked = (element, value) => {
      if (skipFocused && element === active) {
        return;
      }
      element.checked = value;
    };

    const setNumber = (element, value, decimals) => {
      set(element, formatNumber(value, decimals));
    };

    set(c.combScaleRange, String(settings.combScale));
    setNumber(c.combScaleNumber, settings.combScale, 2);
    set(c.samples, String(settings.samples));
    set(c.opacityRange, String(settings.opacity));
    setNumber(c.opacityNumber, settings.opacity, 2);

    setChecked(c.showEnvelope, settings.showEnvelope);
    setChecked(c.showRibs, settings.showRibs);
    setChecked(c.absoluteCurvature, settings.absoluteCurvature);
    setChecked(c.showGradientAxis, settings.showGradientAxis);

    set(c.startColorPicker, settings.startColor.toLowerCase());
    set(c.endColorPicker, settings.endColor.toLowerCase());
    set(c.startColorHex, settings.startColor);
    set(c.endColorHex, settings.endColor);
    if (!(skipFocused && c.startColorHex === active)) {
      c.startColorHex.classList.remove("invalid");
    }
    if (!(skipFocused && c.endColorHex === active)) {
      c.endColorHex.classList.remove("invalid");
    }

    c.preview.style.background = `linear-gradient(90deg, ${settings.startColor}, ${settings.endColor})`;

    setNumber(c.startX, settings.gradientStart.x, 2);
    setNumber(c.startY, settings.gradientStart.y, 2);
    setNumber(c.endX, settings.gradientEnd.x, 2);
    setNumber(c.endY, settings.gradientEnd.y, 2);
  }

  _refreshToolState() {
    if (!this.tool) {
      return;
    }
    const active = !!this.tool.isActive;
    const button = this.controls.toggleTool;
    button.textContent = active ? "Done dragging" : "Drag endpoints";
    button.classList.toggle("active", active);
    button.title = active
      ? "Stop dragging gradient endpoints and return to the previous tool"
      : "Drag gradient endpoints A and B on the canvas (hold Shift to snap to 45°)";
  }
}

function readNumberInput(input) {
  const raw = input.value.trim();
  if (raw === "") {
    return undefined;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

if (!customElements.get(PANEL_TAG)) {
  customElements.define(PANEL_TAG, CurvatureCombPanel);
}

export function createCurvatureCombPanel(editor, store, tool) {
  return document.createElement(PANEL_TAG).setup(editor, store, tool);
}
