/**
 * Drawing on a drawing layer, in the scene editor: the tools on the canvas, the
 * selected layer's drawing fields, and reading and saving drawings as SVG files.
 * See DESIGN.md, "Drawing".
 */

import { App, Modal, Setting, TFile, TextAreaComponent, normalizePath } from "obsidian";
import { freePath } from "../kit/paths";
import { plural } from "../kit/text";
import { addColorSwatch } from "../color-field";
import { DrawShape, DrawStyle, Drawing, TEXT_FONTS, TextFont, TextSpec, drawingSvg, isBoxKind, plainColor, readDrawing, sameDrawing } from "../drawing/model";
import { Layer, Scene, Size } from "../scene/types";
import { findPicture } from "../view/picture";
import { SketchTool } from "../view/viewer-types";
import { descriptionsAsHelp } from "../kit/ui/fields";

export const DRAW_TOOLS: Array<{ tool: SketchTool; icon: string; label: string; hint: string }> = [
	{ tool: "pick", icon: "mouse-pointer-click", label: "Pick a shape", hint: "Click a shape to pick it; drag it to move it. Delete takes it away." },
	{
		tool: "path",
		icon: "pen-tool",
		label: "Draw lines",
		hint: "Click each point. Click the first again to close it, double-click or press Enter to finish; Backspace takes back the last, Esc stops.",
	},
	{ tool: "freehand", icon: "pencil", label: "Draw freehand", hint: "Drag to draw." },
	{ tool: "text", icon: "type", label: "Add text", hint: "Click where the text starts, then type it. It takes the line color." },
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
	/** The size and font new text takes: what was last set on text. */
	text: TextSpec;
	/** The colors last used in drawings, newest first. */
	recent: readonly string[];
	/** A color was used: it goes first among the recent ones. */
	usedColor(color: string): void;
}

/** The recent colors as small swatches before a color field's own; a click uses one. */
function addRecentColors(setting: Setting, recent: readonly string[], current: string, use: (color: string) => void): void {
	const shown = recent.filter((c) => c.toLowerCase() !== current.toLowerCase()).slice(0, 5);
	if (shown.length === 0) return;
	const row = setting.controlEl.createDiv({ cls: "lm-recent-colors" });
	for (const color of shown) {
		const swatch = row.createEl("button", { cls: "lm-recent-color", attr: { "aria-label": `Use ${color}`, title: color } });
		swatch.setCssProps({ "--lm-recent-color": color });
		swatch.addEventListener("click", (evt) => {
			evt.preventDefault();
			use(color);
		});
	}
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
				? "The fields below change it. Drag it on the picture to move it."
				: `${count === 0 ? "No shapes yet" : plural(count, "shape")}. Pick a drawing tool above the picture; the fields below are how new shapes are drawn.`
		)
		.addButton((b) => (shape ? b.setButtonText("Delete it").setDestructive().onClick(() => ctx.deletePicked()) : b.setButtonText("Draw").onClick(() => ctx.draw())));

	if (shape?.kind === "text") return textFields(el, ctx, shape);

	const style = shape ? shape.style : ctx.style;
	const closed = !shape || isBoxKind(shape.kind) || shape.closed;
	const set = (change: (s: DrawStyle) => void, redraw: boolean): void => {
		change(style);
		// New shapes follow what was last set.
		if (shape) change(ctx.style);
		ctx.changed(shape !== null, redraw);
	};

	const stroke = (color: string): void => {
		ctx.usedColor(color);
		set((s) => (s.stroke = color), true);
	};
	const fill = (color: string): void => {
		ctx.usedColor(color);
		set((s) => (s.fill = color), true);
	};

	new Setting(el)
		.setName("Line color")
		.setDesc(style.stroke ? "" : "No line.")
		.then((setting) => {
			addRecentColors(setting, ctx.recent, style.stroke, stroke);
			addColorSwatch(setting, {
				app: ctx.app,
				title: "Line color",
				value: style.stroke,
				unset: "transparent",
				pick: (value) => stroke(plainColor(value)),
			});
		})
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
			.then((setting) => {
				addRecentColors(setting, ctx.recent, style.fill, fill);
				addColorSwatch(setting, {
					app: ctx.app,
					title: "Fill color",
					value: style.fill,
					unset: "transparent",
					pick: (value) => fill(plainColor(value)),
				});
			})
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

const FONT_NAMES: Record<TextFont, string> = { "sans-serif": "Sans-serif", serif: "Serif", monospace: "Monospace", cursive: "Handwriting" };

/** A picked text's fields: its words, size, font, color, outline and turn. */
function textFields(el: HTMLElement, ctx: DrawingFieldsContext, shape: DrawShape): void {
	const text = (shape.text ??= { ...ctx.text });
	const { style } = shape;
	const color = (change: (s: DrawStyle) => void, used: string): void => {
		if (used) ctx.usedColor(used);
		change(style);
		ctx.changed(true, true);
	};

	new Setting(el)
		.setName("Text")
		.setDesc("New lines make more lines.")
		.addTextArea((t) =>
			t.setValue(text.value).onChange((value) => {
				// Empty text would vanish: it keeps what it last said.
				if (!value.trim()) return;
				text.value = value;
				ctx.changed(true, false);
			})
		);
	new Setting(el)
		.setName("Size")
		.setDesc("In the drawing's pixels: it grows as you zoom in, as the picture does.")
		.addSlider((s) =>
			s
				.setLimits(6, 300, 1)
				.setValue(text.size)
				.onChange((value) => {
					text.size = ctx.text.size = value;
					ctx.changed(true, false);
				})
		);
	new Setting(el)
		.setName("Font")
		.setDesc("A drawing is a picture file, so its text uses the kinds of font every device has.")
		.addDropdown((d) => {
			for (const font of TEXT_FONTS) d.addOption(font, FONT_NAMES[font]);
			d.setValue(text.font).onChange((value) => {
				text.font = ctx.text.font = value as TextFont;
				ctx.changed(true, false);
			});
		});
	new Setting(el).setName("Color").then((setting) => {
		const use = (value: string): void => color((s) => (s.fill = value), value);
		addRecentColors(setting, ctx.recent, style.fill, use);
		addColorSwatch(setting, { app: ctx.app, title: "Text color", value: style.fill, unset: "transparent", pick: (value) => use(plainColor(value)) });
	});
	new Setting(el)
		.setName("Outline")
		.setDesc(style.stroke ? "Around the letters, so they read on a busy picture." : "None.")
		.then((setting) => {
			const use = (value: string): void => color((s) => (s.stroke = value), value);
			addRecentColors(setting, ctx.recent, style.stroke, use);
			addColorSwatch(setting, { app: ctx.app, title: "Outline color", value: style.stroke, unset: "transparent", pick: (value) => use(plainColor(value)) });
		})
		.addExtraButton((b) =>
			b
				.setIcon("x")
				.setTooltip("No outline")
				.setDisabled(!style.stroke)
				.onClick(() => color((s) => (s.stroke = ""), ""))
		);
	if (style.stroke) {
		new Setting(el).setName("Outline width").addSlider((s) =>
			s
				.setLimits(0.5, 20, 0.5)
				.setValue(style.width)
				.onChange((value) => {
					style.width = value;
					ctx.changed(true, false);
				})
		);
	}
	new Setting(el)
		.setName("Turned")
		.setDesc("Degrees clockwise, about its top left corner.")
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

/** Asks for new text's words; `done` gets them, unless left empty. */
export class TextModal extends Modal {
	constructor(
		app: App,
		private done: (value: string) => void
	) {
		super(app);
	}

	onOpen(): void {
		descriptionsAsHelp(this.contentEl);
		this.titleEl.setText("Add text");
		let input: TextAreaComponent | null = null;
		const add = (): void => {
			const value = input?.getValue() ?? "";
			if (!value.trim()) return;
			this.close();
			this.done(value);
		};
		new Setting(this.contentEl)
			.setName("Text")
			.setDesc("Enter adds it; Shift-Enter starts a new line.")
			.addTextArea((t) => {
				input = t;
				t.inputEl.rows = 3;
				t.inputEl.addEventListener("keydown", (evt) => {
					if (evt.key === "Enter" && !evt.shiftKey && !evt.isComposing) {
						evt.preventDefault();
						add();
					}
				});
			});
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => b.setButtonText("Add").setCta().onClick(add));
		this.contentEl.win.setTimeout(() => input?.inputEl.focus(), 0);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
