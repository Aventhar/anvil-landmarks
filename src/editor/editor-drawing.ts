/**
 * Drawing in the scene editor: the drawing tools, the selected drawing layer's shapes as the
 * canvas draws and picks them (SketchHost), and adding drawing and fog layers.
 */

import { Layer } from "../scene/types";
import { SketchHost, SketchTool } from "../view/viewer-types";
import { DEFAULT_STYLE, DEFAULT_TEXT, Drawing, DrawShape, DrawStyle, emptyDrawing, movedShape, TextSpec } from "../drawing/model";
import { plannedDrawingPath, readDrawingFile, TextModal } from "./drawing-pane";
import { freeLayerName } from "../grid-presets";
import type { SceneEditor } from "./editor";

/** Drawing on a drawing layer, and adding drawing and fog layers. */
export class EditorDrawing {
	/** The drawing tool, while the canvas draws on the selected drawing layer. */
	sketchTool: SketchTool | null = null;
	drawToolButtons = new Map<SketchTool, HTMLElement>();
	drawToolsEl!: HTMLElement;
	/** How new shapes are drawn: the last line, width and fill set. */
	drawStyle: DrawStyle = { ...DEFAULT_STYLE };
	/** The size and font new text takes. */
	drawText: TextSpec = { ...DEFAULT_TEXT };
	/** The shape picked on the canvas, in the selected drawing layer. */
	pickedShape: number | null = null;
	/** A picked shape as it was when a drag began, so the drag moves it from there. */
	private moveBase: DrawShape | null = null;

	constructor(private editor: SceneEditor) {}

	/** A drawing tool picked: the canvas draws on the selected drawing layer. */
	setSketchTool(tool: SketchTool): void {
		if (!this.sketchLayer()) return;
		this.sketchTool = tool;
		if (tool !== "pick") this.pickShape(null);
		this.editor.setTool("draw");
	}

	/** The selected layer, when it's a drawing that can be drawn on: shown and unlocked. */
	private sketchLayer(): Layer | null {
		const state = this.editor.state;
		if (state?.selection.kind !== "layer") return null;
		const layer = state.draft.layers[state.selection.index];
		return layer?.content.kind === "drawing" && !layer.hidden && !layer.locked ? layer : null;
	}

	/** A drawing layer's drawing, read from its file the first time it's wanted. Null until then. */
	drawingOf(layer: Layer): Drawing | null {
		const state = this.editor.state;
		if (!state || layer.content.kind !== "drawing") return null;
		const file = layer.content.file;
		const drawing = state.drawings[file];
		if (drawing) return drawing;
		if (!this.editor.reading.has(file)) {
			this.editor.reading.add(file);
			void readDrawingFile(this.editor.app, file, state.target.file.path, this.drawingFallback()).then((read) => {
				this.editor.reading.delete(file);
				// A file that isn't there, or isn't a drawing, starts empty, the picture's size.
				const next = read ?? emptyDrawing(this.drawingFallback());
				if (!this.editor.state || this.editor.state.drawings[file]) return;
				this.editor.state.drawings[file] = next;
				if (read) this.editor.state.savedDrawings[file] = JSON.parse(JSON.stringify(read)) as Drawing;
				this.editor.history.reset(this.editor.snapshotDraft());
				this.editor.renderSelected();
				this.editor.viewer?.refreshLayers();
			});
		}
		return null;
	}

	/** The size a drawing takes when nothing says: the picture's, once the canvas has it. */
	drawingFallback(): { width: number; height: number } {
		return this.editor.viewer?.pictureSize() ?? { width: 1000, height: 1000 };
	}

	/** Picture pixels per drawing pixel, across and down, for a layer sized other than its drawing. */
	private drawingScale(layer: Layer, drawing: Drawing): { x: number; y: number } {
		if (!layer.size || !drawing.size.width || !drawing.size.height) return { x: 1, y: 1 };
		return { x: layer.size.width / drawing.size.width, y: layer.size.height / drawing.size.height };
	}

	private pickShape(index: number | null): void {
		if (this.pickedShape === index) return;
		this.pickedShape = index;
		this.editor.renderSelected();
		this.editor.viewer?.refreshLayers();
	}

	deletePickedShape(): void {
		const layer = this.sketchLayer();
		const drawing = layer ? this.drawingOf(layer) : null;
		if (!drawing || this.pickedShape === null || !drawing.shapes[this.pickedShape]) return;
		drawing.shapes.splice(this.pickedShape, 1);
		this.pickedShape = null;
		this.editor.changed(true, false);
		this.editor.renderSelected();
		this.editor.viewer?.refreshLayers();
	}

	/** What the canvas draws on: the selected drawing layer. */
	sketchHost(): SketchHost {
		const current = (): { layer: Layer; drawing: Drawing } | null => {
			const layer = this.sketchLayer();
			const drawing = layer ? this.drawingOf(layer) : null;
			return layer && drawing ? { layer, drawing } : null;
		};
		return {
			tool: () => (this.editor.tool === "draw" && current() ? this.sketchTool : null),
			drawing: () => current()?.drawing ?? null,
			toDrawing: (p) => {
				const c = current();
				if (!c) return p;
				const scale = this.drawingScale(c.layer, c.drawing);
				return { x: (p.x - c.layer.at.x) / scale.x, y: (p.y - c.layer.at.y) / scale.y };
			},
			fromDrawing: (p) => {
				const c = current();
				if (!c) return p;
				const scale = this.drawingScale(c.layer, c.drawing);
				return { x: c.layer.at.x + p.x * scale.x, y: c.layer.at.y + p.y * scale.y };
			},
			style: () => this.drawStyle,
			selected: () => this.pickedShape,
			select: (index) => this.pickShape(index),
			add: (shape) => {
				const c = current();
				if (!c) return;
				c.drawing.shapes.push(shape);
				this.editor.changed(true, false);
				this.editor.renderSelected();
				this.editor.viewer?.refreshLayers();
			},
			move: (index, dx, dy, done) => {
				const c = current();
				const shape = c?.drawing.shapes[index];
				if (!c || !shape) return;
				this.moveBase ??= JSON.parse(JSON.stringify(shape)) as DrawShape;
				c.drawing.shapes[index] = movedShape(this.moveBase, dx, dy);
				if (done) {
					this.moveBase = null;
					if (dx || dy) this.editor.changed(true, false);
				}
				this.editor.viewer?.refreshLayers();
			},
			placeText: (at) => {
				new TextModal(this.editor.app, (value) => {
					const c = current();
					if (!c) return;
					const style: DrawStyle = { stroke: "", width: 3, fill: this.drawStyle.stroke || "#000000" };
					c.drawing.shapes.push({ kind: "text", points: [at], closed: false, rotation: 0, style, text: { ...this.drawText, value } });
					this.editor.changed(true, false);
					this.pickShape(c.drawing.shapes.length - 1);
					this.editor.viewer?.refreshLayers();
				}).open();
			},
		};
	}

	/** Shows the drawing tools while a drawing layer is selected; leaving it stops drawing. */
	syncDrawTools(): void {
		const can = this.sketchLayer() !== null;
		this.drawToolsEl?.toggleClass("is-shown", can);
		if (!can && this.editor.tool === "draw") this.editor.setTool("select");
		if (!can) this.pickedShape = null;
	}

	/** Adds a drawing layer, on top, with a new drawing saved to the Drawings folder on Save. */
	addDrawingLayer(): void {
		const state = this.editor.state;
		if (!state) return;
		const name = freeLayerName("Drawing", state.draft.layers);
		const pending = new Set(Object.keys(state.drawings));
		const file = plannedDrawingPath(this.editor.app, this.editor.host.drawingsFolder(), state.target.file, name, (p) => pending.has(p));
		state.draft.layers.push({
			name,
			content: { kind: "drawing", file },
			at: { x: 0, y: 0 },
			size: null,
			scale: null,
			opacity: 1,
			hidden: false,
			locked: false,
			zoom: null,
		});
		state.drawings[file] = emptyDrawing(this.drawingFallback());
		state.selection = { kind: "layer", index: state.draft.layers.length - 1 };
		this.editor.changed(true, false);
		this.editor.renderAll();
		this.setSketchTool("freehand");
	}

	/** Adds a fog layer, on top, covering everything: it's cleared from the scene itself. */
	addFogLayer(): void {
		const state = this.editor.state;
		if (!state) return;
		state.draft.layers.push({
			name: freeLayerName("Fog", state.draft.layers),
			content: { kind: "fog", file: "", cleared: [], color: "", soft: 0 },
			at: { x: 0, y: 0 },
			size: null,
			scale: null,
			opacity: 1,
			hidden: false,
			locked: false,
			zoom: null,
		});
		state.selection = { kind: "layer", index: state.draft.layers.length - 1 };
		this.editor.changed(true, false);
		this.editor.renderAll();
	}
}
