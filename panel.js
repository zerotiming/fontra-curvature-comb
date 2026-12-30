// Right-sidebar panel for comb appearance and curvature color mapping.
import { clamp, normalizeHexColor, SETTING_LIMITS } from "./settings.js";
import { COMB_LAYER_ID } from "./layers.js";

export const PANEL_ID = "curvature-comb";
const PANEL_TAG = "curvature-comb-panel";

const TEMPLATE = `
  <style>
    :host { display:block; height:100%; overflow:auto; color:var(--ui-element-foreground-color); font-size:.9em }
    * { box-sizing:border-box }
    .panel { padding:1em; display:flex; flex-direction:column; gap:.5em }
    .title { font-size:1.05em; font-weight:bold }
    .section { font-weight:bold; margin-top:.5em; padding-top:.55em; border-top:1px solid var(--horizontal-rule-color) }
    .grid { display:grid; grid-template-columns:6.6em minmax(0,1fr); align-items:center; gap:.45em .5em }
    .grid>label { text-align:right; white-space:nowrap }
    .pair { display:flex; align-items:center; gap:.35em; min-width:0 }
    input[type=range] { flex:1; min-width:0; margin:0 }
    input[type=number] { width:4.5em }
    input[type=number], input[type=text] { background:var(--text-input-background-color); color:var(--text-input-foreground-color); border:1px solid var(--horizontal-rule-color); border-radius:.25em; padding:.2em .35em; font:inherit }
    input[type=color] { width:2.2em; height:1.7em; padding:0; border:1px solid var(--horizontal-rule-color); border-radius:.25em; background:none }
    .preview { height:1.8em; border:1px solid var(--horizontal-rule-color); border-radius:.3em; display:flex; justify-content:space-between; align-items:center; padding:0 .5em; color:white; font-size:.8em; font-weight:bold; text-shadow:0 0 3px #000 }
    .check { display:flex; align-items:center; gap:.4em; cursor:pointer }
    button { align-self:flex-end; padding:.4em .6em; color:inherit; background:var(--ui-element-background-color,#8882); border:1px solid var(--horizontal-rule-color); border-radius:.3em; font:inherit; cursor:pointer }
    .help { font-size:.86em; line-height:1.4; opacity:.85 }
  </style>
  <div class="panel">
    <div class="title">Curvature Comb</div>
    <label class="check"><input type="checkbox" data-role="enabled"> Show curvature comb</label>
    <div class="section">Comb</div>
    <div class="grid">
      <label>Scale</label><div class="pair"><input type="range" data-role="combScaleRange" min="0.005" max="1" step="0.005"><input type="number" data-role="combScaleNumber" min="0.005" max="1" step="0.005"></div>
      <label>Samples</label><div class="pair"><input type="number" data-role="samples" min="2" max="200" step="1"></div>
      <label>Opacity</label><div class="pair"><input type="range" data-role="opacityRange" min="0" max="1" step="0.01"><input type="number" data-role="opacityNumber" min="0" max="1" step="0.05"></div>
    </div>
    <label class="check"><input type="checkbox" data-role="showEnvelope"> Envelope</label>
    <label class="check"><input type="checkbox" data-role="showRibs"> Ribs</label>
    <div class="section">Curvature colors</div>
    <div class="preview" data-role="preview"><span>Low κ</span><span>High κ</span></div>
    <div class="grid">
      <label>Low curvature</label><div class="pair"><input type="color" data-role="startColorPicker"><input type="text" data-role="startColorHex" maxlength="7" spellcheck="false"></div>
      <label>High curvature</label><div class="pair"><input type="color" data-role="endColorPicker"><input type="text" data-role="endColorHex" maxlength="7" spellcheck="false"></div>
    </div>
    <div class="help">Ribs point away from the filled part of the glyph. Length and color follow absolute curvature: tighter turns produce longer ribs and move toward the high-curvature color. The color ramp is normalized to the highest curvature in the glyph being edited.</div>
    <button type="button" data-role="reset">Reset to defaults</button>
  </div>`;

export class CurvatureCombPanel extends HTMLElement {
  identifier = PANEL_ID;
  name = "Curvature Comb";

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.iconPath = new URL("./icons/comb.svg", import.meta.url).href;
    this.shadowRoot.innerHTML = TEMPLATE;
    this.controls = Object.fromEntries(
      [...this.shadowRoot.querySelectorAll("[data-role]")].map((element) => [element.dataset.role, element])
    );
  }

  setup(editor, store) {
    this.editor = editor;
    this.store = store;
    const c = this.controls;
    const layerSettings = editor.visualizationLayersSettings;
    c.enabled.checked = !!layerSettings.model[COMB_LAYER_ID];
    c.enabled.addEventListener("change", () => { layerSettings.model[COMB_LAYER_ID] = c.enabled.checked; });
    layerSettings.addKeyListener(COMB_LAYER_ID, (event) => { c.enabled.checked = !!event.newValue; });

    for (const [rangeRole, numberRole, key, limits] of [
      ["combScaleRange", "combScaleNumber", "combScale", SETTING_LIMITS.combScale],
      ["opacityRange", "opacityNumber", "opacity", SETTING_LIMITS.opacity],
    ]) {
      for (const element of [c[rangeRole], c[numberRole]]) {
        element.addEventListener("input", () => {
          const value = Number(element.value);
          if (Number.isFinite(value)) store.set({ [key]: clamp(value, limits.min, limits.max) });
        });
        element.addEventListener("change", () => this.refresh());
      }
    }
    c.samples.addEventListener("input", () => {
      const value = Number(c.samples.value);
      if (Number.isFinite(value)) store.set({ samples: value });
    });
    for (const key of ["showEnvelope", "showRibs"]) {
      c[key].addEventListener("change", () => store.set({ [key]: c[key].checked }));
    }
    for (const [key, pickerRole, hexRole] of [
      ["startColor", "startColorPicker", "startColorHex"],
      ["endColor", "endColorPicker", "endColorHex"],
    ]) {
      c[pickerRole].addEventListener("input", () => store.set({ [key]: c[pickerRole].value }));
      c[hexRole].addEventListener("input", () => {
        const color = normalizeHexColor(c[hexRole].value);
        c[hexRole].classList.toggle("invalid", !color && c[hexRole].value.trim() !== "");
        if (color) store.set({ [key]: color });
      });
      c[hexRole].addEventListener("change", () => this.refresh());
    }
    c.reset.addEventListener("click", () => store.reset());
    store.subscribe(() => this.refresh());
    this.refresh();
    return this;
  }

  toggle(on) { if (on) this.refresh(); }

  refresh() {
    if (!this.store) return;
    const s = this.store.get();
    const c = this.controls;
    c.combScaleRange.value = String(s.combScale);
    c.combScaleNumber.value = s.combScale.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
    c.samples.value = String(s.samples);
    c.opacityRange.value = String(s.opacity);
    c.opacityNumber.value = String(s.opacity);
    c.showEnvelope.checked = s.showEnvelope;
    c.showRibs.checked = s.showRibs;
    c.startColorPicker.value = s.startColor.toLowerCase();
    c.endColorPicker.value = s.endColor.toLowerCase();
    c.startColorHex.value = s.startColor;
    c.endColorHex.value = s.endColor;
    c.preview.style.background = `linear-gradient(90deg, ${s.startColor}, ${s.endColor})`;
    c.startColorHex.classList.remove("invalid");
    c.endColorHex.classList.remove("invalid");
  }
}

if (!customElements.get(PANEL_TAG)) customElements.define(PANEL_TAG, CurvatureCombPanel);

export function createCurvatureCombPanel(editor, store) {
  return document.createElement(PANEL_TAG).setup(editor, store);
}
