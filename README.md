# Curvature Comb for Fontra

A [Fontra](https://fontra.xyz/) glyph editor plugin that draws a **curvature comb** on the glyph you are editing, colored by a **linear gradient defined by two points in the glyph plane**.

![Curvature Comb plugin in the Fontra glyph editor](docs/screenshot.png)

The comb's ribs and envelope follow the curve's curvature. The gradient is anchored to two points, **A** and **B**, in glyph coordinates: everything near A gets the start color, everything near B gets the end color, and the color blends linearly along the A → B direction. Drag the A/B handles directly on the canvas, type coordinates, or fit the axis to the glyph's bounds.

## Features

- **Curvature comb** for every cubic and quadratic segment of the glyph being edited, with an envelope and individual ribs. Straight segments produce no ribs.
- **Plane-space linear gradient** for the comb: two endpoints A and B in font units plus start/end colors. The gradient stays fixed to the glyph — it does not move when you zoom or pan.
- **Gradient tool**: drag the A and B handles on the canvas, with hover highlighting, grab/grabbing cursors, and `Shift` to snap the moving endpoint to 45° increments from the fixed endpoint.
- **Guide layer**: the A–B axis, a dotted extension across the visible canvas, and labeled, color-coded handles. It appears automatically while the gradient tool is active, and can optionally stay visible with other tools.
- **Sidebar panel** with scale, samples per segment, opacity, envelope/ribs toggles, signed or absolute curvature, gradient preview, color pickers and hex fields, numeric A/B coordinates, and Horizontal / Vertical / Diagonal fits to the selected glyph.
- **Signed or absolute curvature**: signed mode shows which way the curve turns; absolute mode draws all ribs on the left-hand side of the drawing direction.
- **Persistent settings** in the browser's `localStorage`; **layer visibility** stays in sync with Fontra's own View menu toggle.
- **Modern Fontra plugin API**: `plugin.json` manifest with `entry-points` and `minimum-fontra-version`, `editor.registerVisualizationLayerDefinition()` (including the `internals` argument), and dynamic registration of layers, an edit tool, and a sidebar panel.
- **No build step and no runtime dependencies**: plain ES modules.

## Requirements

- **Fontra 2026.12.0 or newer** (`minimum-fontra-version` in `plugin.json`). The plugin relies on `entry-points` in the manifest, the `internals` argument passed to plugin entry points, and `editor.registerVisualizationLayerDefinition()`. It has been tested with Fontra `2026.12.2.dev10+g53614b4cd`.
- **Node.js 18+** only if you want to run the unit tests or the optional `serve.mjs` helper. Fontra does not need Node to run the plugin.

## Installation

Fontra plugins are enabled per browser profile in Fontra's **Plugin Manager**: open the **Fontra** menu → **Plugin Manager** → **+**, enter the plugin address, and reload the editor page when Fontra asks (reloading clears the undo history, so add the plugin before you start editing).

### 1. From GitHub (recommended)

1. Open Fontra in your browser.
2. Go to **Fontra → Plugin Manager → +** and enter:

   ```text
   zerotiming/fontra-curvature-comb
   ```

3. Confirm, then reload the editor page when Fontra asks.

That is all. Fontra expands the `owner/repo` shorthand to `https://cdn.jsdelivr.net/gh/zerotiming/fontra-curvature-comb@latest` and loads `plugin.json`, `init.js`, and the icons straight from jsDelivr's CDN. Nothing needs to be copied or installed locally.

Enter the shorthand `zerotiming/fontra-curvature-comb` (or a full jsDelivr URL such as `https://cdn.jsdelivr.net/gh/zerotiming/fontra-curvature-comb@v1.0.0`). Do not paste the `https://github.com/...` page URL: Fontra would treat it as the plugin base and request `plugin.json` from the GitHub web page instead of from the CDN.

**Releases and updates:** `@latest` resolves to the newest release tag, so Fontra loads a tagged release (currently `v1.0.0`). To publish a new version, push a new version tag to the repository. To test the latest state of the `main` branch instead, enter the full URL `https://cdn.jsdelivr.net/gh/zerotiming/fontra-curvature-comb@main`; jsDelivr caches branch files for up to about 12 hours, so branch updates can take a while to appear.

### 2. Local development: serve this folder with `npm run serve`

Useful when you want to run the plugin from a local checkout without copying it:

```sh
cd fontra-curvature-comb
npm run serve
# Curvature Comb plugin served at http://127.0.0.1:8124
```

Then add `http://localhost:8124` in **Fontra → Plugin Manager → +**. The helper is a small zero-dependency static file server (`serve.mjs`). It sends permissive CORS headers, because the Fontra editor usually runs on a different port than the plugin server. Keep it running while you use Fontra.

Options:

```sh
node serve.mjs --port 8125        # default port is 8124; 0 picks a free port
node serve.mjs --host 0.0.0.0     # default host is 127.0.0.1 (loopback only)
```

The helper serves the entire plugin folder on your machine (including docs and tests). Only bind it to a non-loopback address on a network you trust.

### 3. Local development: Fontra's `--plugins-dir`

1. Copy the whole plugin folder into a directory of your choice, for example `path/to/fontra-plugins/fontra-curvature-comb`. The folder name becomes part of the plugin address, so the example below uses `/plugins/fontra-curvature-comb` (if you rename the folder to `curvature-comb`, use `/plugins/curvature-comb`). Copy the files as a real folder, not a symlink or junction: Fontra only serves files that resolve inside the plugins directory.
2. Start Fontra with the plugins directory:

   ```sh
   fontra --plugins-dir path/to/fontra-plugins filesystem path/to/YourFont.ufo
   ```

3. In the editor, open **Fontra → Plugin Manager → +** and enter the address `/plugins/fontra-curvature-comb`, then reload the page when prompted.

Fontra's plugin file route only serves web asset types (`.js`, `.json`, `.svg`, `.css`, and a few more), which is everything the plugin loads at runtime. The README, docs, tests, and `serve.mjs` are not needed there. Fontra caches plugin files until the server is restarted, so restart Fontra after updating the plugin files.

### 4. Any other HTTPS host

The Plugin Manager also accepts full `http(s)://` URLs for plugins hosted anywhere. If the files `plugin.json`, `init.js`, and the rest are at the root of a GitHub repository, you can enter `owner/repo`, which Fontra expands to `https://cdn.jsdelivr.net/gh/owner/repo@latest`. To serve the plugin from a subfolder or to pin a branch, tag, or commit, enter the full URL, for example:

```text
https://cdn.jsdelivr.net/gh/owner/repo@main/fontra-curvature-comb
```

The `docs/`, `tests/`, and `serve.mjs` files are not needed for hosting.

## Usage

### Showing the comb

1. Open a font in Fontra and double-click a glyph on the canvas so you are **editing** it (the glyph must be in editing mode; merely selecting it in the Glyph Search panel is not enough).
2. The comb is on by default and appears in blue → orange along the default gradient.
3. Toggle it from **View → Glyph editor appearance → Curvature Comb**, or from the **Show curvature comb** checkbox in the plugin panel. Both stay in sync. The choice is remembered by Fontra.

### The Curvature Comb panel

The panel lives in the right sidebar under the comb icon and the tooltip "Curvature Comb". If the sidebar is collapsed, click the right sidebar tab strip to open it.

| Control | Default | What it does |
| --- | --- | --- |
| Show curvature comb | on | Same as **View → Glyph editor appearance → Curvature Comb**. |
| Scale | 1 | Rib length multiplier, 0.05 – 10. |
| Samples | 20 | Number of samples per curved segment, 2 – 200. Higher values give a smoother envelope. |
| Opacity | 0.9 | Opacity of the comb, 0 – 1. Ribs are drawn at 55% of this value, the envelope at the full value. |
| Envelope | on | Draws the outline through the comb tips. |
| Ribs | on | Draws one rib per sample from the curve to the tip. |
| Absolute curvature (κ) | off | Off: signed curvature (ribs point toward the center of curvature). On: all ribs use \|κ\| and lie on the left-hand side of the drawing direction. |
| Start color / End color | `#2F7CF6` / `#F5871F` | Color at point A and at point B. Every field accepts a picker or hex (`#RGB` or `#RRGGBB`). Invalid hex text is flagged and the previous color is kept. |
| Point A / Point B | (0, 0) / (0.5 × UPM, 0) | Gradient endpoints in glyph coordinates (font units, y up). Values are clamped to ±100 × UPM. |
| Horizontal / Vertical / Diagonal | — | Fits A and B to the selected glyph's bounds: left→right at mid-height, bottom→top at mid-width, or bottom-left→top-right. Falls back to `controlBounds` when the glyph has no bounds, then to a placeholder box spanning 0 – 0.5 UPM horizontally and −0.2 – 0.8 UPM vertically. |
| Show gradient axis when not dragging | off | Keeps the guide layer (axis, dotted extension, A/B handles) visible while another tool is active. |
| Drag endpoints / Done dragging | — | Toggles the gradient tool. |
| Reset to defaults | — | Restores every comb and gradient setting to its default and clears the stored settings entry. It does not change the layer's on/off state. |

The gradient preview strip under "Gradient plane" always shows the current start → end color blend, with A on the left and B on the right.

### Dragging the gradient endpoints

- Click **Drag endpoints** in the panel (it changes to **Done dragging**), or pick **Curvature Comb Gradient Tool** from the editor toolbar. While the gradient tool is active, the guide layer shows the A–B axis and the two colored handles, even if "Show gradient axis when not dragging" is off.
- Hover near a handle (within 12 screen pixels) to get a grab cursor; drag to move it. The other endpoint stays fixed. Coordinates update in the panel and are saved immediately.
- Hold **Shift** while dragging to snap the moving endpoint to the nearest 45° direction from the fixed endpoint, keeping the current distance from it. Press or release Shift during the drag to toggle snapping.
- Click **Done dragging** (or select another tool) to return to the tool you were using before. Pressing **Escape** while the gradient tool is active — and not dragging — also leaves the tool.
- The tool only responds while the glyph is in editing mode. Everything else (arrow keys and other shortcuts) behaves as usual.
- The guide layer is not user-switchable: it is always registered, and draws only while the gradient tool is active or when **Show gradient axis when not dragging** is checked.

### Reading the comb

Each rib starts on the curve and extends toward the curve's center of curvature: to the left of the drawing direction where the curve turns left, to the right where it turns right. Ribs grow longer where the curve is tighter, shrink to nothing at inflection points, and switch sides where curvature changes sign. Straight segments have zero curvature and get no ribs or envelope. With **Absolute curvature** enabled, all ribs use \|κ\| and therefore point to the left-hand side of the drawing direction.

### How the gradient is applied

The comb is stroked with a canvas linear gradient created from point A to point B in glyph coordinates. A point on a rib is colored by projecting it onto the A → B line:

- at or before A: the start color;
- at or beyond B: the end color;
- in between: a linear blend between the two.

Consequently the color depends only on the position along the A → B direction; the iso-color lines run perpendicular to A–B. Because the gradient lives in glyph coordinates, zooming and panning the canvas never shifts the colors. If A and B coincide, the canvas gradient is degenerate and the comb is not painted — keep A and B apart (the fit buttons always separate them, and the default axis is 0.5 UPM long).

## Settings and persistence

Settings are stored in the browser's `localStorage`, scoped to the origin (scheme + host + port) Fontra is served from. They are not saved inside the font file, and they apply to every glyph and every font you open from that origin in that browser profile.

| `localStorage` key | Contents |
| --- | --- |
| `fontra-curvature-comb.settings.v1` | JSON object with all comb and gradient settings: `combScale`, `samples`, `opacity`, `showEnvelope`, `showRibs`, `absoluteCurvature`, `gradientStart` `{x, y}`, `gradientEnd` `{x, y}`, `startColor`, `endColor`, `showGradientAxis`. Stored values are validated and clamped when loaded, so a corrupt or partial entry falls back to defaults. |
| `fontra-editor-visualization-layers.fontra-curvature-comb.comb` | `"true"` or `"false"`: whether the comb layer is shown. Managed by Fontra through the panel checkbox and the View menu. Defaults to on. |

**Reset to defaults** removes the `fontra-curvature-comb.settings.v1` entry and restores the defaults listed above. Changing settings is not part of Fontra's undo history. To start completely fresh, also remove the layer-visibility key or toggle the layer off and on again.

## How it works

`init(editor, pluginPath, internals)` in `init.js` wires four pieces together:

1. **Two visualization layers**, registered with `editor.registerVisualizationLayerDefinition()`:

   | Identifier | Name | User-switchable | Default | zIndex | Drawn when |
   | --- | --- | --- | --- | --- | --- |
   | `fontra-curvature-comb.comb` | Curvature Comb | yes | on | 450 | The glyph is in editing mode and the layer is enabled. |
   | `fontra-curvature-comb.gradient-guide` | Curvature Comb Gradient Axis | no | always registered | 650 | The glyph is in editing mode and the gradient tool is active, or **Show gradient axis when not dragging** is on. |

   The glyph selection function comes from `internals.editor.visualizationLayerDefinitions.glyphSelector("editing")`, with an equivalent fallback if `internals` is missing. The comb draws only the contours of the editing glyph itself (`positionedGlyph.glyph.path.getUnpackedContour(i)`). Its zIndex of 450 places it above background and context glyph layers, below Fontra's 500-level edit outlines and handles, and below the guide layer at 650.

2. **An edit tool**, `GradientTool` (`curvature-comb-gradient-tool`), registered with `editor.addEditTool()`, which handles hover/drag on the A and B handles.

3. **A sidebar panel**, `<curvature-comb-panel>`, registered with `editor.addSidebarPanel(panel, "right")`. It renders in an open shadow root, uses the plugin's own SVG icons (`icons/comb.svg`, `icons/gradient.svg`), and picks up Fontra's theme CSS variables (such as `--ui-element-foreground-color`) so it follows the editor's light or dark theme.

4. **A settings store**, `SettingsStore`, backed by `localStorage`, shared by the layers, the tool, and the panel. Any change triggers a canvas repaint.

### Comb math

For a parametric curve P(t) with first derivative P′ and second derivative P″, the signed curvature is

```text
κ = (x′·y″ − y′·x″) / (x′² + y′²)^(3/2)
```

and the left-hand unit normal is `n = (−y′, x′) / |P′|`. At each sample the comb tip is placed at

```text
tip = P + n · offset
offset = κ · 0.02 · UPM² · combScale        (signed mode)
offset = |κ| · 0.02 · UPM² · combScale       (absolute mode)
```

so curvature (which has units of 1/font-unit) becomes a length in font units, scaled by UPM² so the comb looks similar across fonts with different UPM values. The factor `0.02` means a curve with a radius of 20% of the UPM produces a comb roughly 10% of the UPM tall at scale 1. In absolute mode, and on the negative side in signed mode, the offset is limited to `|offset| ≤ 0.5 × UPM` so that tiny radii of curvature do not produce absurdly long ribs; no rib is drawn where the offset is effectively zero. Curvature at a segment's endpoints uses the limiting value from just inside the segment when the derivative vanishes (for example at a cusp), so endpoint ribs never become `NaN`.

Segments are decomposed the same way Fontra decomposes contours: cubic segments have two or more cubic off-curves (the outer two are used as handles), quadratic segments follow the usual implied on-curve midpoints, and an all-off-curve quadratic contour is closed with a synthetic start point.

The gradient is a single `CanvasRenderingContext2D.createLinearGradient(A.x, A.y, B.x, B.y)` with stops `hexToRgba(startColor, opacity)` at 0 and `hexToRgba(endColor, opacity)` at 1. It is used as the stroke style for both the envelope (full opacity, 1.5 px line) and the ribs (multiplied by `globalAlpha = 0.55`, 1 px lines).

## Limitations

- **Editing mode only**: the comb is not drawn for a glyph that is merely selected in the Glyph Search panel, and it is not drawn for background or reference glyphs.
- **Own contours only**: components are not decomposed; the comb covers the glyph's own path contours. Lines are skipped because their curvature is zero.
- **Single glyph**: one gradient and one set of comb settings apply to all glyphs; there are no per-glyph presets.
- **Browser-local settings**: settings do not travel with the font and are not shared between browsers or machines. There is no undo for settings changes.
- **Gradient guide is not switchable**: the guide layer is not listed in the View menu. It is controlled by the gradient tool's active state and the **Show gradient axis when not dragging** option.
- **Coordinates are glyph coordinates**: if your font uses a large italic angle, unusual UPM, or transferred outlines, choose A and B accordingly (or use the fit buttons).

## Development

Everything is plain ESM JavaScript; there is no bundler and no runtime dependency. Run the tests with Node's built-in test runner:

```sh
npm test
# tests 79 / pass 79 / fail 0  (geometry, settings, layer drawing, gradient tool)
```

The tests cover the pure geometry (segment decomposition, curvature, sampling, gradient helpers), settings validation and persistence, the layer definitions and drawing calls (with a mock 2D context), and the gradient tool protocol (activation, hit testing, dragging, Shift snapping, tool toggling, Escape).

### Files

| File | Purpose |
| --- | --- |
| `plugin.json` | Fontra plugin manifest: name, version, license, `minimum-fontra-version: "2026.12.0"`, keywords, `entry-points` (`editor` → `init.js` / `init`). |
| `package.json` | Package metadata and scripts: `npm test` (`node --test`), `npm run serve` (`node serve.mjs`). |
| `init.js` | Plugin entry point. Creates the store, tool, layers, and panel and registers them with the editor. |
| `settings.js` | Defaults, limits, sanitizing, hex color helpers, and the `localStorage`-backed `SettingsStore`. |
| `geometry.js` | Pure geometry: contour → segments, Bézier evaluation, signed curvature, comb sampling, gradient projection, endpoint fitting, handle hit-testing, and the Shift-snap move. |
| `layers.js` | Visualization layer definitions and the canvas drawing code for the comb and the gradient guide. |
| `gradient-tool.js` | The `GradientTool` edit tool. |
| `panel.js` | The `<curvature-comb-panel>` sidebar panel. |
| `icons/comb.svg`, `icons/gradient.svg` | Toolbar and sidebar icons. |
| `serve.mjs` | Zero-dependency static server with CORS headers for `npm run serve`. |
| `docs/screenshot.png` | The screenshot at the top of this README. |
| `tests/*.test.js` | Unit tests (`node --test`). |

## License

[MIT](LICENSE)
