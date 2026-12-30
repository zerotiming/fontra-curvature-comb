# Curvature Comb for Fontra

A [Fontra](https://fontra.xyz/) glyph editor plugin that draws a curvature comb pointing away from the filled parts of a glyph. Rib length and color both follow the absolute curvature value.

## Install

In Fontra, open **Fontra → Plugin Manager → +**, enter `zerotiming/fontra-curvature-comb`, then reload the editor when prompted. This uses the latest tagged release through jsDelivr. Fontra 2026.12.0 or newer is required.

To pin a release, enter `https://cdn.jsdelivr.net/gh/zerotiming/fontra-curvature-comb@v1.1.0`. The GitHub page URL itself is not a plugin address.

## Use

Open a glyph for editing. The comb appears by default and can also be toggled from **View → Glyph editor appearance → Curvature Comb** or the panel checkbox in the right sidebar.

- **Scale:** starts at `0.1`; adjustable from `0.005` to `1`. This controls rib amplitude.
- **Samples:** samples per curved segment, from 2 to 200.
- **Opacity:** overall opacity; ribs are drawn at 55% of this value.
- **Envelope / Ribs:** show the line through the tips and individual ribs.
- **Curvature colors:** choose the low and high curvature colors. The ramp maps absolute curvature from zero to the maximum sampled curvature of the glyph currently being edited. The endpoints are recalculated for each glyph.
- **Reset:** restores defaults. Settings are stored in this browser and do not modify the font.

The comb points away from the filled side of properly wound closed contours, including counters. Components are not decomposed, and straight segments have zero curvature so they receive no ribs. On open contours, the plugin uses the glyph's outer contour winding as its direction reference.

## Local development

Run `npm run serve` in this folder, then add `http://localhost:8124` in Fontra's Plugin Manager. Node.js 18+ is required for the optional server and tests; the plugin itself has no runtime dependencies or build step.

```sh
npm test
```

## License

MIT. See [LICENSE](LICENSE).
