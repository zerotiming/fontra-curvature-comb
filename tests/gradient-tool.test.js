import { test, suite } from "node:test";
import assert from "node:assert/strict";

import { GradientTool, GRADIENT_TOOL_ID } from "../gradient-tool.js";
import { SettingsStore, STORAGE_KEY } from "../settings.js";

// Screen = (1000 + x, 1000 - y), so glyph coordinates are y-up.
const SCREEN_ORIGIN = { x: 1000, y: 1000 };
function screen(gx, gy) {
  return { pageX: SCREEN_ORIGIN.x + gx, pageY: SCREEN_ORIGIN.y - gy };
}

function makeStorage() {
  const data = new Map();
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

function makeHarness({ onePixelUnit = 1 } = {}) {
  const calls = { requestUpdate: 0, setSelectedTool: [] };
  const canvas = {
    style: { cursor: "" },
    focused: 0,
    focus() {
      this.focused++;
    },
  };
  const editor = {
    selectedToolIdentifier: "pointer-tool",
    canvasController: {
      canvas,
      requestUpdate() {
        calls.requestUpdate++;
      },
    },
    sceneController: {
      onePixelUnit,
      selectedGlyphPoint(event) {
        return {
          x: event.pageX - SCREEN_ORIGIN.x,
          y: SCREEN_ORIGIN.y - event.pageY,
        };
      },
    },
    sceneModel: { selectedGlyph: { isEditing: true } },
    setSelectedTool(identifier) {
      this.selectedToolIdentifier = identifier;
      calls.setSelectedTool.push(identifier);
    },
  };
  const storage = makeStorage();
  const store = new SettingsStore({ storage, unitsPerEm: 1000 });
  const tool = new GradientTool(editor, store);
  return { editor, store, tool, storage, calls, canvas };
}

async function* streamOf(events) {
  for (const event of events) {
    yield event;
  }
}

suite("GradientTool", () => {
  test("exposes the Fontra tool protocol", () => {
    const { tool } = makeHarness();
    assert.equal(tool.identifier, GRADIENT_TOOL_ID);
    assert.equal(tool.name, "Curvature Comb Gradient Tool");
    assert.match(tool.iconPath, /icons\/gradient\.svg$/);
    // Fontra calls handleKeyDown unconditionally on the selected tool.
    assert.equal(typeof tool.handleKeyDown, "function");
    assert.equal(typeof tool.handleHover, "function");
    assert.equal(typeof tool.handleDrag, "function");
    assert.equal(typeof tool.activate, "function");
    assert.equal(typeof tool.deactivate, "function");
    assert.deepEqual(tool.getContextMenuItems(), []);
  });

  test("toggleFromPanel activates and returns to the previous tool", () => {
    const { editor, tool, calls, canvas } = makeHarness();
    editor.selectedToolIdentifier = "pen-tool-cubic";

    tool.toggleFromPanel();
    assert.deepEqual(calls.setSelectedTool, [GRADIENT_TOOL_ID]);
    assert.equal(tool.returnToolIdentifier, "pen-tool-cubic");
    assert.equal(canvas.focused, 1);

    // The editor activates the tool after selecting it.
    tool.activate();
    assert.equal(tool.isActive, true);

    tool.toggleFromPanel();
    assert.deepEqual(calls.setSelectedTool, [GRADIENT_TOOL_ID, "pen-tool-cubic"]);
    // deactivate() is what the editor calls when switching away.
    tool.deactivate();
    assert.equal(tool.isActive, false);
    assert.equal(tool.returnToolIdentifier, undefined);
  });

  test("toggleFromPanel falls back to the pointer tool", () => {
    const { tool, calls } = makeHarness();
    tool.activate(); // selected from the toolbar: no previous tool recorded
    tool.toggleFromPanel();
    assert.deepEqual(calls.setSelectedTool, ["pointer-tool"]);
  });

  test("activate/deactivate notify listeners and request a redraw", () => {
    const { tool, calls } = makeHarness();
    const seen = [];
    tool.addListener((t) => seen.push(t.isActive));

    tool.activate();
    tool.deactivate();
    assert.deepEqual(seen, [true, false]);
    assert.ok(calls.requestUpdate >= 2);

    const listener = () => seen.push("removed");
    tool.addListener(listener);
    tool.removeListener(listener);
    tool.activate();
    assert.deepEqual(seen, [true, false, true]);
  });

  test("Escape leaves the tool unless a drag is in progress", () => {
    const { editor, tool, calls } = makeHarness();
    editor.selectedToolIdentifier = "pen-tool";
    tool.toggleFromPanel();
    tool.activate();
    assert.equal(tool.isActive, true);

    tool.handleKeyDown({ key: "a" });
    assert.equal(tool.isActive, true);
    assert.equal(calls.setSelectedTool.length, 1);

    tool.handleKeyDown({ key: "Escape" });
    assert.deepEqual(calls.setSelectedTool, [GRADIENT_TOOL_ID, "pen-tool"]);
    tool.deactivate();

    tool.activate(); // no recorded previous tool -> pointer-tool
    tool.dragHandle = "start";
    tool.handleKeyDown({ key: "Escape" });
    assert.deepEqual(calls.setSelectedTool, [GRADIENT_TOOL_ID, "pen-tool"]);
    tool.dragHandle = null;
    tool.handleKeyDown({ key: "Escape" });
    assert.deepEqual(calls.setSelectedTool, [GRADIENT_TOOL_ID, "pen-tool", "pointer-tool"]);
  });

  test("handleHover only reports a hit inside the pixel radius", () => {
    const { tool, canvas, calls } = makeHarness({ onePixelUnit: 2 });
    tool.activate();

    // 20 glyph units away <= 12px * 2 units/px = 24
    tool.handleHover(screen(20, 0));
    assert.equal(tool.hoverHandle, "start");
    assert.equal(canvas.style.cursor, "grab");

    // 30 units away > 24: no handle
    tool.handleHover(screen(470, 0)); // 30 units from B at (500, 0)
    assert.equal(tool.hoverHandle, null);
    assert.equal(canvas.style.cursor, "default");

    tool.handleHover(screen(505, -5)); // ~7 units from B
    assert.equal(tool.hoverHandle, "end");

    // Synthetic events without coordinates keep the current hover state.
    const before = calls.requestUpdate;
    tool.handleHover({});
    assert.equal(tool.hoverHandle, "end");
    assert.equal(calls.requestUpdate, before);
  });

  test("handleHover is inert when inactive or not editing", () => {
    const { editor, tool, canvas } = makeHarness();
    tool.handleHover(screen(0, 0));
    assert.equal(tool.hoverHandle, null);
    assert.equal(canvas.style.cursor, "");

    tool.activate();
    editor.sceneModel.selectedGlyph = { isEditing: false };
    tool.handleHover(screen(0, 0));
    assert.equal(tool.hoverHandle, null);
    assert.equal(canvas.style.cursor, "default"); // set by activate()
  });

  test("handleDrag moves the start handle and leaves the end alone", async () => {
    const { tool, store, canvas } = makeHarness();
    tool.activate();

    const snapshots = [];
    const unsubscribe = store.subscribe((settings) =>
      snapshots.push({
        start: settings.gradientStart,
        end: settings.gradientEnd,
        cursor: canvas.style.cursor,
        dragHandle: tool.dragHandle,
      })
    );

    await tool.handleDrag(
      streamOf([{ ...screen(120, 80), shiftKey: false }]),
      { ...screen(0, 0), shiftKey: false }
    );
    unsubscribe();

    assert.deepEqual(store.get().gradientStart, { x: 120, y: 80 });
    assert.deepEqual(store.get().gradientEnd, { x: 500, y: 0 });
    assert.equal(snapshots.length, 1);
    assert.equal(snapshots[0].cursor, "grabbing");
    assert.equal(snapshots[0].dragHandle, "start");
    assert.equal(tool.dragHandle, null);
    // hoverHandle is still "start" from the drag, so the cursor reverts to grab.
    assert.equal(tool.hoverHandle, "start");
    assert.equal(canvas.style.cursor, "grab");
  });

  test("handleDrag ignores pointer downs away from both handles", async () => {
    const { tool, store, canvas } = makeHarness();
    tool.activate();
    const before = store.get();

    await tool.handleDrag(
      streamOf([{ ...screen(250, 250), shiftKey: false }]),
      { ...screen(250, 250), shiftKey: false }
    );
    assert.equal(store.get(), before);
    assert.equal(tool.dragHandle, null);
    assert.equal(canvas.style.cursor, "default");
  });

  test("handleDrag does nothing when inactive or not editing", async () => {
    const { editor, tool, store } = makeHarness();
    const before = store.get();
    await tool.handleDrag(streamOf([screen(100, 100)]), screen(0, 0));
    assert.equal(store.get(), before);

    tool.activate();
    editor.sceneModel.selectedGlyph = { isEditing: false };
    await tool.handleDrag(streamOf([screen(100, 100)]), screen(0, 0));
    assert.equal(store.get(), before);
    assert.equal(tool.dragHandle, null);
  });

  test("Shift snaps the moving end to 45 degrees and key events toggle it", async () => {
    const { tool, store } = makeHarness();
    tool.activate();

    const snapshots = [];
    const unsubscribe = store.subscribe((settings) =>
      snapshots.push([{ ...settings.gradientEnd }, { ...settings.gradientStart }])
    );

    const events = [
      // free move to glyph (600, 100)
      { ...screen(600, 100), shiftKey: false },
      // Shift pressed mid-drag: same last point, constrained
      { type: "keydown", key: "Shift", shiftKey: true },
      // Shift released mid-drag: back to the free position
      { type: "keyup", key: "Shift", shiftKey: false },
      // move with Shift held to glyph (650, 600): nearest 45 degree direction
      { ...screen(650, 600), shiftKey: true },
    ];
    await tool.handleDrag(streamOf(events), {
      ...screen(500, 0),
      shiftKey: false,
    });
    unsubscribe();

    assert.equal(snapshots.length, 4);

    // 1. free position
    assert.ok(Math.abs(snapshots[0][0].x - 600) < 0.02);
    assert.ok(Math.abs(snapshots[0][0].y - 100) < 0.02);

    // 2. constrained to 0 degrees, same distance from A
    const freeLength = Math.hypot(600, 100);
    assert.ok(Math.abs(snapshots[1][0].x - freeLength) < 0.02, snapshots[1][0]);
    assert.ok(Math.abs(snapshots[1][0].y) < 0.02, snapshots[1][0]);

    // 3. released: the free position comes back
    assert.ok(Math.abs(snapshots[2][0].x - 600) < 0.02);
    assert.ok(Math.abs(snapshots[2][0].y - 100) < 0.02);

    // 4. snapped to the 45 degree diagonal, length preserved
    const length = Math.hypot(650, 600);
    const component = length / Math.SQRT2;
    assert.ok(Math.abs(snapshots[3][0].x - component) < 0.02, snapshots[3][0]);
    assert.ok(Math.abs(snapshots[3][0].y - component) < 0.02, snapshots[3][0]);
    assert.ok(Math.abs(Math.hypot(snapshots[3][0].x, snapshots[3][0].y) - length) < 0.02);

    // A stayed at the origin the whole time.
    assert.deepEqual(store.get().gradientStart, { x: 0, y: 0 });
    assert.deepEqual(snapshots[3][1], { x: 0, y: 0 });
  });

  test("a completed drag is persisted to storage", async () => {
    const { tool, storage, store } = makeHarness();
    tool.activate();
    await tool.handleDrag(
      streamOf([{ ...screen(40, 60), shiftKey: false }]),
      { ...screen(500, 0), shiftKey: false }
    );

    const saved = JSON.parse(storage.getItem(STORAGE_KEY));
    assert.deepEqual(saved.gradientEnd, { x: 40, y: 60 });
    assert.deepEqual(saved.gradientStart, { x: 0, y: 0 });
  });
});
