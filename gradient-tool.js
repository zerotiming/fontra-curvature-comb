// A tiny edit tool: drag the A/B endpoints of the gradient axis directly on
// the glyph canvas. Hold Shift while dragging to snap the moving endpoint to
// a 45° direction from the fixed endpoint.

import {
  copyPoint,
  hitTestGradientHandle,
  moveGradientEndpoint,
} from "./geometry.js";

export const GRADIENT_TOOL_ID = "curvature-comb-gradient-tool";

const HIT_RADIUS_PX = 12;

function isPointerEvent(event) {
  return (
    !!event &&
    Number.isFinite(event.pageX) &&
    Number.isFinite(event.pageY)
  );
}

export class GradientTool {
  constructor(editor, store) {
    this.identifier = GRADIENT_TOOL_ID;
    this.name = "Curvature Comb Gradient Tool";
    this.editor = editor;
    this.store = store;
    this.canvasController = editor.canvasController;
    this.sceneController = editor.sceneController;
    this.sceneModel = editor.sceneModel;
    this.iconPath = new URL("./icons/gradient.svg", import.meta.url).href;

    this.isActive = false;
    this.hoverHandle = null;
    this.dragHandle = null;
    // The tool to return to when the panel button toggles the tool off again.
    this.returnToolIdentifier = undefined;
    this._listeners = new Set();
  }

  // --- state shared with the panel -----------------------------------------

  addListener(listener) {
    this._listeners.add(listener);
  }

  removeListener(listener) {
    this._listeners.delete(listener);
  }

  _notify() {
    for (const listener of [...this._listeners]) {
      listener(this);
    }
  }

  /** Toggle the tool from the panel, remembering the previously used tool. */
  toggleFromPanel() {
    if (this.isActive) {
      const target = this.returnToolIdentifier || "pointer-tool";
      this.editor.setSelectedTool(target);
    } else {
      this.returnToolIdentifier = this.editor.selectedToolIdentifier || "pointer-tool";
      this.editor.setSelectedTool(this.identifier);
    }
    this.canvasController.canvas?.focus?.();
  }

  // --- tool protocol ---------------------------------------------------------

  activate() {
    this.isActive = true;
    this.hoverHandle = null;
    this.dragHandle = null;
    this._setCursor("default");
    this._notify();
    this.canvasController.requestUpdate();
  }

  deactivate() {
    this.isActive = false;
    this.hoverHandle = null;
    this.dragHandle = null;
    this.returnToolIdentifier = undefined;
    this._setCursor("default");
    this._notify();
    this.canvasController.requestUpdate();
  }

  getContextMenuItems() {
    return [];
  }

  // Fontra's scene controller calls handleKeyDown unconditionally on the
  // selected tool. Escape leaves the gradient tool when no drag is in
  // progress; all other keys are left to Fontra's default handling.
  handleKeyDown(event) {
    if (!this.dragHandle && event?.key === "Escape") {
      this.toggleFromPanel();
    }
  }

  _setCursor(cursor) {
    const canvas = this.canvasController.canvas;
    if (canvas?.style) {
      canvas.style.cursor = cursor;
    }
  }

  _canEdit() {
    return !!this.sceneModel.selectedGlyph?.isEditing;
  }

  _glyphPoint(event) {
    if (!isPointerEvent(event)) {
      return undefined;
    }
    return this.sceneController.selectedGlyphPoint(event);
  }

  handleHover(event) {
    if (!this.isActive || !this._canEdit()) {
      return;
    }
    const point = this._glyphPoint(event);
    if (!point) {
      // Synthetic hover events ({}) or modifier-key events have no position:
      // keep the current hover state.
      return;
    }
    const { gradientStart, gradientEnd } = this.store.get();
    const handle = hitTestGradientHandle(
      point,
      gradientStart,
      gradientEnd,
      HIT_RADIUS_PX * this.sceneController.onePixelUnit
    );
    if (handle !== this.hoverHandle) {
      this.hoverHandle = handle;
      this.canvasController.requestUpdate();
    }
    if (!this.dragHandle) {
      this._setCursor(handle ? "grab" : "default");
    }
  }

  async handleDrag(eventStream, initialEvent) {
    if (!this.isActive || !this._canEdit()) {
      return;
    }
    const initialPoint = this._glyphPoint(initialEvent);
    if (!initialPoint) {
      return;
    }
    const settings = this.store.get();
    const handle = hitTestGradientHandle(
      initialPoint,
      settings.gradientStart,
      settings.gradientEnd,
      HIT_RADIUS_PX * this.sceneController.onePixelUnit
    );
    if (!handle) {
      return;
    }

    const baseStart = copyPoint(settings.gradientStart);
    const baseEnd = copyPoint(settings.gradientEnd);
    this.dragHandle = handle;
    this.hoverHandle = handle;
    this._setCursor("grabbing");
    this.canvasController.requestUpdate();

    let lastPoint = initialPoint;
    let lastConstrain = !!initialEvent.shiftKey;

    const apply = () => {
      if (!lastPoint) {
        return;
      }
      const moved = moveGradientEndpoint(
        baseStart,
        baseEnd,
        handle,
        lastPoint,
        lastConstrain
      );
      this.store.set({
        gradientStart: moved.start,
        gradientEnd: moved.end,
      });
    };

    try {
      for await (const event of eventStream) {
        const point = this._glyphPoint(event);
        if (point) {
          lastPoint = point;
        }
        if (typeof event?.shiftKey === "boolean") {
          lastConstrain = event.shiftKey;
        }
        if (point || event?.type === "keydown" || event?.type === "keyup") {
          apply();
        }
      }
    } finally {
      this.dragHandle = null;
      this._setCursor(this.hoverHandle ? "grab" : "default");
      this.canvasController.requestUpdate();
    }
  }
}
