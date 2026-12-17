/**
 * Drawing on a drawing layer, in the scene editor: the tools on the canvas, the
 * selected layer's drawing fields, and reading and saving drawings as SVG files.
 * See DESIGN.md, "Drawing".
 */

import { App, Setting, TFile, normalizePath } from "obsidian";
import { freePath } from "../anvil-folder";
import { addColorSwatch } from "../color-field";
import { DrawShape, DrawStyle, Drawing, drawingSvg, isBoxKind, plainColor, readDrawing, sameDrawing } from "../drawing/model";
import { Layer, Scene, Size } from "../scene/types";
import { findPicture } from "../view/picture";
import { SketchTool } from "../view/viewer";

export const DRAW_TOOLS: Array<{ tool: SketchTool; icon: string; label: string; hint: string }> = [
	{ tool: "pick", icon: "mouse-pointer-click", label: "Pick a shape", hint: "Click a shape to pick it; drag it to move it. Delete takes it away." },
	{
		tool: "path",
		icon: "pen-tool",
		label: "Draw lines",
		hint: "Click each point. Click the first again to close it, double-click or press Enter to finish; Backspace takes back the last, Esc stops.",
	},
	{ tool: "freehand", icon: "pencil", label: "Draw freehand", hint: "Drag to draw." },
	{ tool: "rect", icon: "square", label: "Draw a rectangle", hint: "Drag out a rectangle. Hold Shift for a square." },
	{ tool: "ellipse", icon: "circle", label: "Draw an ellipse", hint: "Drag out an ellipse. Hold Shift for a circle." },
	{ tool: "triangle", icon: "triangle", label: "Draw a triangle", hint: "Drag out a triangle. Hold Shift for equal sides." },
	{ tool: "hexagon", icon: "hexagon", label: "Draw a hexagon", hint: "Drag out a hexagon. Hold Shift for equal sides." },
];

/** Drawings by the file their layer names, as the editor holds them. */
export type Drawings = Record<string, Drawing>;

export const sameDrawings = (a: Drawings, b: Drawings): boolean =>
	Object.keys({ ...a, ...b }).every((file) => sameDrawing(a[file], b[file]));

export const copyDrawings = (d: Drawings): Drawings => JSON.parse(JSON.stringify(d)) as Drawings;

/** Reads each drawing layer's file. One that isn't there yet, or can't be read, is left out. */
export async function readDrawings(app: App, scene: Scene, sourcePath: string, fallback: Size): Promise<Drawings> {
	const drawings: Drawings = {};
	for (const layer of scene.layers) {
		if (layer.content.kind !== "drawing" || layer.content.file in drawings) continue;
		const drawing = await readDrawingFile(app, layer.content.file, sourcePath, fallback);
		if (drawing) drawings[layer.content.file] = drawing;
	}
	return drawings;
}

export async function readDrawingFile(app: App, path: string, sourcePath: string, fallback: Size): Promise<Drawing | null> {
	const file = findPicture(app, path, sourcePath);
	if (!(file instanceof TFile) || file.extension.toLowerCase() !== "svg") return null;
	try {
		return readDrawing(await app.vault.cachedRead(file), fallback);
	} catch {
		return null;
	}
}

/** Where a new drawing goes: the Anvil folder's Drawings, named for the scene's note and the layer. */
export function plannedDrawingPath(app: App, folder: string, note: TFile, layer: string, taken: (path: string) => boolean): string {
	const name = `${note.basename} - ${layer}`.replace(/[\\/:*?"<>|#^[\]]+/g, "-").trim();
	return freePath(normalizePath(`${folder}/${name}.svg`), (p) => app.vault.getAbstractFileByPath(p) !== null || taken(p));
}

/**
 * Writes the drawings that changed, creating files (and their folder) as needed.
 * Returns what couldn't be written.
 */
export async function writeDrawings(app: App, drawings: Drawings, saved: Drawings, sourcePath: string): Promise<string[]> {
	const failed: string[] = [];
	for (const [path, drawing] of Object.entries(drawings)) {
		if (sameDrawing(drawing, saved[path])) continue;
		const text = drawingSvg(drawing);
		try {
			const file = findPicture(app, path, sourcePath);
			if (file instanceof TFile) await app.vault.modify(file, text);
			else {
				const target = normalizePath(path);
				const slash = target.lastIndexOf("/");
				const folder = slash > 0 ? target.slice(0, slash) : "";
				if (folder && !app.vault.getFolderByPath(folder)) await app.vault.createFolder(folder);
				await app.vault.create(target, text);
			}
		} catch (error) {
			console.error(`Anvil-Landmarks: saving the drawing ${path} failed`, error);
			failed.push(path);
		}
	}
	return failed;
}

/** What the drawing fields change, and how they tell the editor. */
export interface DrawingFieldsContext {
	app: App;
	layer: Layer;
	drawing: Drawing | null;
	/** The shape picked on the canvas, or null: the fields change it, else the style new shapes take. */
	picked: number | null;
	style: DrawStyle;
	/** After a change: `step` when it's one for undo, `redraw` when the fields need drawing again. */
	changed(step: boolean, redraw: boolean): void;
	deletePicked(): void;
	/** Picks a drawing tool on the canvas. */
	draw(): void;
}

export function drawingFields(el: HTMLElement, ctx: DrawingFieldsContext): void {
	const { drawing, layer } = ctx;
	el.createDiv({ cls: "lm-editor-subheading", text: "Drawing" });
	if (layer.hidden || layer.locked) {
		el.createDiv({ cls: "lm-editor-hint", text: layer.locked ? "Unlock the layer to draw on it." : "Show the layer to draw on it." });
		return;
	}
	if (!drawing) {
		el.createDiv({ cls: "lm-editor-hint", text: "Reading the drawing…" });
		return;
	}
	const shape: DrawShape | null = ctx.picked !== null ? (drawing.shapes[ctx.picked] ?? null) : null;
	const count = drawing.shapes.length;
	new Setting(el)
		.setName(shape ? "The picked shape" : "New shapes")
		.setDesc(
			shape
				? "The fields below change it. Drag it on the canvas to move it."
				: `${count === 0 ? "No shapes yet" : count === 1 ? "1 shape" : `${count} shapes`}. Pick a drawing tool above the canvas; the fields below are how new shapes are drawn.`
		)
		.addButton((b) => (shape ? b.setButtonText("Delete it").setDestructive().onClick(() => ctx.deletePicked()) : b.setButtonText("Draw").onClick(() => ctx.draw())));

	const style = shape ? shape.style : ctx.style;
	const closed = !shape || isBoxKind(shape.kind) || shape.closed;
	const set = (change: (s: DrawStyle) => void, redraw: boolean): void => {
		change(style);
		// New shapes follow what was last set.
		if (shape) change(ctx.style);
		ctx.changed(shape !== null, redraw);
	};

	new Setting(el)
		.setName("Line color")
		.setDesc(style.stroke ? "" : "No line.")
		.then((setting) =>
			addColorSwatch(setting, {
				app: ctx.app,
				title: "Line color",
				value: style.stroke,
				unset: "transparent",
				pick: (value) => set((s) => (s.stroke = plainColor(value)), true),
			})
		)
		.addExtraButton((b) =>
			b
				.setIcon("x")
				.setTooltip("No line")
				.setDisabled(!style.stroke)
				.onClick(() => set((s) => (s.stroke = ""), true))
		);

	new Setting(el)
		.setName("Line width")
		.setDesc("In the picture's pixels: it grows as you zoom in, as the picture does.")
		.addSlider((s) =>
			s
				.setLimits(0.5, 40, 0.5)
				.setValue(style.width)
				.onChange((value) => set((st) => (st.width = value), false))
		);

	if (closed) {
		new Setting(el)
			.setName("Fill")
			.setDesc(style.fill ? "" : "None: just the outline.")
			.then((setting) =>
				addColorSwatch(setting, {
					app: ctx.app,
					title: "Fill color",
					value: style.fill,
					unset: "transparent",
					pick: (value) => set((s) => (s.fill = plainColor(value)), true),
				})
			)
			.addExtraButton((b) =>
				b
					.setIcon("x")
					.setTooltip("No fill")
					.setDisabled(!style.fill)
					.onClick(() => set((s) => (s.fill = ""), true))
			);
	}

	if (shape && isBoxKind(shape.kind)) {
		new Setting(el)
			.setName("Turned")
			.setDesc("Degrees clockwise, about its middle.")
			.addSlider((s) =>
				s
					.setLimits(-180, 180, 1)
					.setValue(shape.rotation)
					.onChange((value) => {
						shape.rotation = value;
						ctx.changed(true, false);
					})
			);
	}
}
