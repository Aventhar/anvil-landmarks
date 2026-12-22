/**
 * The scene editor, in the style of Anvil-Layouts' layout editor: four panes in a
 * 2x2 grid. Header (top left): the scene's note, Undo, Redo, Revert, Save. Tree (top
 * right): the scene's settings, its layers and its landmarks, top layer first, as the
 * scene sidebar lists them. Selected (bottom left): the settings of what's selected.
 * Picture (bottom right): the scene itself, with its tools. (Called the canvas in the
 * code; "Picture" to people, so it isn't taken for Obsidian's Canvas.)
 *
 * A Component, not a view, so the same editor lives in a dialog, a window or a tab:
 * the host gives it an element to draw in and says when it's the one being used.
 *
 * Changes wait for Save. See DESIGN.md, The scene editor.
 *
 * This file holds the panes, the draft, undo and saving. The tree pane is
 * editor-tree.ts; the Selected pane's settings are in editor-scene-fields.ts (the
 * scene), editor-layer-fields.ts (layers and overlays), editor-view-fields.ts (views and
 * tours) and editor-landmark-fields.ts (landmarks and note landmarks); drawing on a
 * drawing layer is editor-drawing.ts.
 */

import { makeReorderable } from "../kit/ui/reorder";
import { editView } from "../scene/view-settings";
import { App, ButtonComponent, Component, Notice, Platform, setIcon, Setting, TFile } from "obsidian";
import { findSceneFences } from "../scene/fences";
import { readSceneBlock } from "../scene/read";
import { sceneIdFor } from "../landmark-link";
import { Corner, LandmarkIcon, LandmarkShape, Layer, Overlay, Point, Problem, Scene } from "../scene/types";
import { measuring } from "../measure/current";
import { findPicture } from "../view/picture";
import { SceneViewer } from "../view/viewer";
import { CanvasTool, GridHandle } from "../view/viewer-types";
import { drawingSvg } from "../drawing/model";
import { copyDrawings, DRAW_TOOLS, Drawings, readDrawings, sameDrawings, writeDrawings } from "./drawing-pane";
import { gridPixels, handleSize, lineUpHandles, snapToGrid } from "../view/grid";
import { freeLayerName, GridPreset, presetLayer } from "../grid-presets";
import { GridTarget } from "../grid-fields";
import { Look } from "../look";
import { PictureFileModal } from "../kit/ui/pickers";
import { DEFAULT_OFFSET } from "../overlays";
import { Camera } from "../view/camera";
import { LandmarkRef, SceneNoteList } from "../view/landmarks";
import { NoteLandmarkIndex, NoteProblem } from "../view/note-index";
import { plannedNotePath, writeNotes } from "./save-notes";
import { addShape, copyNotes, copyScene, History, landmarkName, layerLocked, makeNote, noteDraft, NoteDraft, reshape, sameNotes, sameScene, Selection, validSelection } from "./draft";
import { shownView } from "../scene/views";
import { currentText, findTargetFence, SceneTarget, writeSceneToNote } from "./save";
import { askConfirm } from "../kit/ui/confirm";
import { EditorTree } from "./editor-tree";
import { EditorDrawing } from "./editor-drawing";
import { SceneFields } from "./editor-scene-fields";
import { LayerFields } from "./editor-layer-fields";
import { ViewFields } from "./editor-view-fields";
import { LandmarkFields } from "./editor-landmark-fields";
import { descriptionsAsHelp } from "../kit/ui/fields";

/** Everything an editor holds, so a closed one can be opened again as it was. */
export interface EditorState {
	target: SceneTarget;
	/** The block's text as read from the note: what saving checks the note against. */
	readSource: string;
	saved: Scene;
	draft: Scene;
	problems: Problem[];
	selection: Selection;
	/** Note landmarks as last read or saved, and as edited: saving writes the difference. */
	savedNotes: NoteDraft[];
	notes: NoteDraft[];
	/** Drawing layers' drawings as last read or saved, and as edited, by the file each layer names. */
	savedDrawings: Drawings;
	drawings: Drawings;
}

/** What undo and redo step through: the scene, its note landmarks and its drawings together. */
interface Snapshot {
	scene: Scene;
	notes: NoteDraft[];
	drawings: Drawings;
}

export interface EditorHost {
	/** Opens the scene's note, for the link in the header. */
	openNote(file: TFile): void;
	/** Which notes are landmarks on which scene. */
	noteIndex: NoteLandmarkIndex;
	/** Settings, for grid presets, and saving a new one, and the vault's look. */
	data: { gridPresets: GridPreset[]; look: Look; recentColors: string[] };
	save(): Promise<void>;
	/** The Import fonts tool's families, for the label font. */
	fontFamilies(): string[];
	/** Where new drawings go: the Anvil folder's Drawings. */
	drawingsFolder(): string;
	/** Opens the glyph picker on an icon; `done` gets what was picked. */
	pickIcon(current: LandmarkIcon | null, done: (icon: LandmarkIcon) => void): void;
}

const TOOLS: Array<{ tool: CanvasTool; icon: string; label: string; hint: string }> = [
	{
		tool: "select",
		icon: "mouse-pointer-2",
		label: "Select",
		hint: "Click a landmark to select it; drag it to move it. On an area or path: drag a corner, drag a side's middle to add one, Alt-click a corner to take it out.",
	},
	{ tool: "point", icon: "map-pin-plus", label: "Add a point", hint: "Click the picture to add a landmark there." },
	{
		tool: "area",
		icon: "pentagon",
		label: "Add an area",
		hint: "Click each corner. Click the first again, double-click or press Enter to finish; Backspace takes back the last, Esc stops.",
	},
	{
		tool: "path",
		icon: "spline",
		label: "Add a path",
		hint: "Click each point along it. Double-click or press Enter to finish; Backspace takes back the last, Esc stops.",
	},
];

export class SceneEditor extends Component {
	/** The tree pane: the scene, its views, tours, layers, overlays and landmarks. */
	readonly tree = new EditorTree(this);
	/** Drawing on a drawing layer, and adding drawing and fog layers. */
	readonly drawing = new EditorDrawing(this);
	/** The Selected pane for the scene itself: picture, size, style, measuring and travel. */
	readonly sceneFields = new SceneFields(this);
	/** The Selected pane for a layer or an overlay. */
	readonly layerFields = new LayerFields(this);
	/** The Selected pane for a view or a tour. */
	readonly viewFields = new ViewFields(this);
	/** The Selected pane for a landmark or a note landmark. */
	readonly landmarkFields = new LandmarkFields(this);
	state: EditorState | null = null;
	/** Why there's nothing to edit, when there isn't. */
	private emptyReason = "";
	history = new History<Snapshot>();
	/** Saving a block read with problems drops the skipped parts: asked once. */
	private problemsAccepted = false;
	private saving = false;

	private headerEl!: HTMLElement;
	treeEl!: HTMLElement;
	private selectedEl!: HTMLElement;
	/** What the settings pane last showed: drawn again for the same thing, it keeps its place. */
	private shownSelection = "";
	private canvasEl!: HTMLElement;
	viewer: SceneViewer | null = null;
	/** The picture the canvas shows, so it's redrawn only when that changes. */
	private canvasPicture: string | null = null;
	/** What clicking the canvas does: select landmarks, or add a point. */
	tool: CanvasTool = "select";
	private toolButtons = new Map<CanvasTool, HTMLElement>();
	toolHintEl!: HTMLElement;
	/** Whether points put down on the canvas snap to the top grid. */
	private snapping = false;
	private snapButton: HTMLElement | null = null;

	private undoButton: ButtonComponent | null = null;
	private redoButton: ButtonComponent | null = null;
	private revertButton: ButtonComponent | null = null;
	private saveButton: ButtonComponent | null = null;

	/** Told when the title may have changed, so a tab or window shows the new one. */
	onTitleChange: (() => void) | null = null;

	constructor(
		readonly app: App,
		readonly host: EditorHost,
		private contentEl: HTMLElement,
		private isActive: () => boolean
	) {
		super();
	}

	get title(): string {
		return this.state ? `Scene: ${this.state.target.file.basename}` : "Scene editor";
	}

	get isDirty(): boolean {
		return (
			this.state !== null &&
			(!sameScene(this.state.draft, this.state.saved) ||
				!sameNotes(this.state.notes, this.state.savedNotes) ||
				!sameDrawings(this.state.drawings, this.state.savedDrawings))
		);
	}

	get target(): SceneTarget | null {
		return this.state?.target ?? null;
	}

	/** A copy of everything, for opening again after the host closed: null with nothing to keep. */
	snapshot(): EditorState | null {
		return this.state ? this.copyState() : null;
	}

	private copyState(): EditorState {
		const s = this.state as EditorState;
		return {
			target: { ...s.target },
			readSource: s.readSource,
			saved: copyScene(s.saved),
			draft: copyScene(s.draft),
			problems: [...s.problems],
			selection: { ...s.selection },
			savedNotes: copyNotes(s.savedNotes),
			notes: copyNotes(s.notes),
			savedDrawings: copyDrawings(s.savedDrawings),
			drawings: copyDrawings(s.drawings),
		};
	}

	/** Draws the panes. Call once, after load(). */
	build(): void {
		const root = this.contentEl;
		root.empty();
		root.addClass("anvil-landmarks", "lm-editor");
		// Lets the editor itself hold focus when a redraw takes away the button that had it.
		root.tabIndex = -1;

		const body = root.createDiv({ cls: "lm-editor-body" });
		// In reading order, left to right and top to bottom, so focus moves the way the eye does.
		this.headerEl = body.createDiv({ cls: "lm-editor-header" });
		const treeSlot = body.createDiv({ cls: "lm-editor-tree-slot" });
		const treePane = treeSlot.createDiv({ cls: "lm-editor-pane lm-editor-tree-pane" });
		this.treeEl = treePane.createDiv({ cls: "lm-editor-tree", attr: { role: "tree", "aria-label": "Scene" } });
		const selectedPane = body.createDiv({ cls: "lm-editor-pane lm-editor-selected-pane" });
		this.selectedEl = selectedPane.createDiv({ cls: "lm-editor-selected" });
		// Explanations sit in a "?" beside each name, so the pane reads as a list of names.
		descriptionsAsHelp(this.selectedEl);
		const canvasPane = body.createDiv({ cls: "lm-editor-pane lm-editor-canvas-pane" });
		const canvasHead = canvasPane.createDiv({ cls: "lm-editor-canvas-head" });
		canvasHead.createDiv({ cls: "lm-editor-pane-title", text: "Picture" });
		const tools = canvasHead.createDiv({ cls: "lm-editor-tools", attr: { role: "toolbar", "aria-label": "Picture tools" } });
		for (const { tool, icon, label } of TOOLS) {
			const button = tools.createEl("button", { cls: "lm-editor-tool clickable-icon", attr: { "aria-label": label } });
			button.dataset.anvilItem = tool;
			setIcon(button, icon);
			button.addEventListener("click", () => this.setTool(tool));
			this.toolButtons.set(tool, button);
		}
		const snap = (this.snapButton = tools.createEl("button", {
			cls: "lm-editor-tool lm-editor-snap clickable-icon",
			attr: { "aria-label": "Snap to the grid: points put down land on a grid's corners and centers", "aria-pressed": "false" },
		}));
		snap.dataset.anvilItem = "snap";
		setIcon(snap, "magnet");
		snap.addEventListener("click", () => {
			this.snapping = !this.snapping;
			snap.toggleClass("is-active", this.snapping);
			snap.setAttribute("aria-pressed", String(this.snapping));
		});
		this.drawing.drawToolsEl = tools.createDiv({ cls: "lm-editor-draw-tools", attr: { role: "group", "aria-label": "Drawing tools" } });
		this.drawing.drawToolsEl.dataset.anvilItem = "drawing-tools";
		for (const { tool, icon, label } of DRAW_TOOLS) {
			const button = this.drawing.drawToolsEl.createEl("button", { cls: "lm-editor-tool clickable-icon", attr: { "aria-label": label } });
			setIcon(button, icon);
			button.addEventListener("click", () => this.drawing.setSketchTool(tool));
			button.dataset.anvilItem = tool;
			this.drawing.drawToolButtons.set(tool, button);
		}
		// Each in the order the person dragged its buttons into; the drawing tools move as one.
		makeReorderable(this.app, tools, "anvil-landmarks.editor-tools");
		makeReorderable(this.app, this.drawing.drawToolsEl, "anvil-landmarks.editor-drawing-tools");
		this.toolHintEl = canvasHead.createDiv({ cls: "lm-editor-tool-hint" });
		this.canvasEl = canvasPane.createDiv({ cls: "lm-editor-canvas" });
		this.setTool("select");

		this.listenForShortcuts();
		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (file.path === this.state?.target.file.path) void this.noteChanged();
			})
		);
		this.registerEvent(
			this.app.vault.on("rename", (file) => {
				if (file === this.state?.target.file) this.renderHeader();
			})
		);
		this.host.noteIndex.onChange((scenes) => {
			if (this.state && scenes.has(this.state.target.file.path)) this.notesChanged();
		}, this);
		this.registerEvent(
			this.app.vault.on("delete", (file) => {
				if (file === this.state?.target.file) {
					new Notice(`The note "${file.name}" was deleted. The scene's unsaved changes can't be saved to it.`);
				}
			})
		);
	}

	/** Opens a scene from its note. */
	async open(target: SceneTarget): Promise<void> {
		const text = await currentText(this.app, target.file);
		const fence = findSceneFences(text)[target.index];
		if (!fence) {
			this.setEmpty(`${target.file.basename} has no scene here anymore.`);
			return;
		}
		const { block, problems } = readSceneBlock(fence.source);
		if (block?.kind !== "scene") {
			this.setEmpty(
				block?.kind === "window"
					? "This block is a window onto another note's scene. Open that note to edit the scene."
					: `This scene can't be read, so it can't be edited yet. ${problems.map((p) => (p.where ? `${p.where}: ${p.message}` : p.message)).join(" ")}`
			);
			return;
		}
		const notes = this.indexedNotes(target, block.id);
		const drawings = await readDrawings(this.app, block, target.file.path, this.drawing.drawingFallback());
		this.restore({
			target,
			readSource: fence.source,
			saved: block,
			// On the view shown, if any: settings changed are its own until another is chosen.
			draft: editView(copyScene(block), shownView(block)),
			problems,
			selection: { kind: "scene" },
			savedNotes: notes,
			notes: copyNotes(notes),
			savedDrawings: drawings,
			drawings: copyDrawings(drawings),
		});
	}

	/**
	 * The note landmarks on a scene, as the index has them. A note names the note its
	 * scene is in, so they're on the first scene there, or on the one whose id it names.
	 */
	private indexedNotes(target: SceneTarget, id: string): NoteDraft[] {
		return this.host.noteIndex.forScene(target.file.path, target.index, id).landmarks.map(noteDraft);
	}

	/** Notes that name this scene but can't be placed on it. */
	noteProblems(): NoteProblem[] {
		const state = this.state;
		return state ? this.host.noteIndex.forScene(state.target.file.path, state.target.index, state.saved.id).problems : [];
	}

	/**
	 * The notes on this scene changed in the vault. With nothing unsaved, the editor takes
	 * them up, keeping a selected note selected; with unsaved changes it keeps its own.
	 */
	private notesChanged(): void {
		const state = this.state;
		if (!state || this.saving) return;
		if (this.isDirty) {
			this.tree.renderTree();
			return;
		}
		const selected = state.selection.kind === "note" ? state.notes[state.selection.index]?.landmark.note : null;
		const notes = this.indexedNotes(state.target, state.saved.id);
		state.savedNotes = notes;
		state.notes = copyNotes(notes);
		if (selected !== null) {
			const index = notes.findIndex((n) => n.landmark.note === selected);
			state.selection = index >= 0 ? { kind: "note", index } : { kind: "scene" };
		}
		this.history.reset(this.snapshotDraft());
		this.tree.renderTree();
		this.renderSelected();
		this.showCanvasLandmarks();
		this.syncDirtyMarks();
	}

	snapshotDraft(): Snapshot {
		const state = this.state as EditorState;
		return { scene: state.draft, notes: state.notes, drawings: state.drawings };
	}

	/** Opens the editor as a snapshot left it. */
	restore(state: EditorState): void {
		this.state = state;
		this.drawing.pickedShape = null;
		this.emptyReason = "";
		this.problemsAccepted = false;
		this.history.reset(this.snapshotDraft());
		this.canvasPicture = null;
		this.renderAll();
	}

	private setEmpty(reason: string): void {
		this.state = null;
		this.emptyReason = reason;
		this.renderAll();
	}

	/** Writes the draft into the note. True once saved. */
	async save(): Promise<boolean> {
		const state = this.state;
		if (!state || this.saving) return false;
		if (!this.isDirty) return true;
		const skipped = state.problems.filter((p) => p.severity === "warning").length;
		if (skipped && !this.problemsAccepted) {
			const ok = await askConfirm(this.app, {
				title: "Save without the skipped parts?",
				message:
					`${skipped === 1 ? "1 part of this block was" : `${skipped} parts of this block were`} skipped when it was read. ` +
					"Saving rewrites the block without them.",
				confirm: "Save anyway",
				destructive: true,
			});
			if (!ok) return false;
			this.problemsAccepted = true;
		}
		this.saving = true;
		try {
			// Notes made here link to the scene by name: one past the note's first needs one.
			if (!this.host.noteIndex.isFirstScene(state.target.file.path, state.target.index) && !state.draft.id && state.notes.some((n) => n.created && !n.removed)) {
				state.draft.id = sceneIdFor(state.target.index, []);
			}
			if (!sameScene(state.draft, state.saved)) {
				let result = await writeSceneToNote(this.app, state.target, state.readSource, state.draft);
				if (result.kind === "changed") {
					const ok = await askConfirm(this.app, {
						title: "Save over the note's changes?",
						message: `The scene was changed in ${state.target.file.basename} since the editor opened it. Saving replaces those changes with the editor's.`,
						confirm: "Save over them",
						destructive: true,
					});
					if (!ok) return false;
					result = await writeSceneToNote(this.app, state.target, state.readSource, state.draft, true);
				}
				if (result.kind !== "saved") {
					new Notice(`Couldn't save: ${state.target.file.basename} has no scene here anymore.`);
					return false;
				}
				state.target.index = result.index;
				state.readSource = result.source;
				state.saved = copyScene(state.draft);
				state.problems = [];
			}
			if (!sameDrawings(state.drawings, state.savedDrawings)) {
				const failed = await writeDrawings(this.app, state.drawings, state.savedDrawings, state.target.file.path);
				if (failed.length) new Notice(`Couldn't save some drawings: ${failed.join(", ")}.`);
				const written = copyDrawings(state.drawings);
				for (const path of failed) {
					if (state.savedDrawings[path]) written[path] = state.savedDrawings[path];
					else delete written[path];
				}
				state.savedDrawings = written;
			}
			if (!sameNotes(state.notes, state.savedNotes)) {
				const { paths, failed } = await writeNotes(this.app, state.target.file, state.notes, state.savedNotes, state.draft.id);
				if (failed.length) new Notice(`Couldn't save some landmark notes: ${failed.join(" ")}`);
				// Saved notes are as the vault has them now: created ones exist, removed ones are gone from the list.
				const selected = state.selection.kind === "note" ? state.selection.index : -1;
				const kept: NoteDraft[] = [];
				state.notes.forEach((note, index) => {
					if (note.removed) return;
					note.landmark.note = paths[index];
					note.landmark.link = paths[index];
					note.created = false;
					note.body = "";
					if (index === selected) state.selection = { kind: "note", index: kept.length };
					kept.push(note);
				});
				state.notes = kept;
				state.savedNotes = copyNotes(kept);
				this.history.reset(this.snapshotDraft());
				this.tree.renderTree();
				this.renderSelected();
				this.showCanvasLandmarks();
			}
			this.syncDirtyMarks();
			this.renderHeader();
			new Notice(`Saved the scene in ${state.target.file.basename}.`);
			return true;
		} finally {
			this.saving = false;
		}
	}

	/** Throws away the changes and reads the scene from its note again. */
	private async revert(): Promise<void> {
		if (!this.state || !this.isDirty) return;
		const ok = await askConfirm(this.app, {
			title: "Discard the changes?",
			message: "Go back to the scene as its note has it. Undo can't bring the changes back.",
			confirm: "Discard",
			destructive: true,
		});
		if (!ok || !this.state) return;
		const selection = this.state.selection;
		await this.open(this.state.target);
		if (this.state) {
			this.state.selection = validSelection(this.state.draft, selection);
			this.renderAll();
		}
	}

	/**
	 * The note changed. Nothing unsaved here: take the new version, so the editor never
	 * shows a stale scene. Unsaved changes are kept, and saving will ask.
	 */
	private async noteChanged(): Promise<void> {
		const state = this.state;
		if (!state || this.saving || this.isDirty) return;
		const text = await currentText(this.app, state.target.file);
		const fence = findTargetFence(text, state.target.index, state.readSource);
		if (!fence || fence.source.trim() === state.readSource.trim()) return;
		const selection = state.selection;
		await this.open({ file: state.target.file, index: fence.index });
		if (this.state) {
			this.state.selection = validSelection(this.state.draft, selection);
			this.renderAll();
		}
	}

	// ------------------------------------------------------------------ changes

	/** After any edit: history, Save's dot, the tree's labels. */
	changed(separate = false, redrawTree = true): void {
		if (!this.state) return;
		this.history.record(this.snapshotDraft(), separate);
		this.syncDirtyMarks();
		if (redrawTree) this.tree.renderTree();
		this.showCanvasLandmarks();
	}

	select(selection: Selection): void {
		if (!this.state) return;
		this.state.selection = selection;
		this.tree.renderTree();
		this.renderSelected();
		this.showCanvasLandmarks();
	}

	setTool(tool: CanvasTool): void {
		this.tool = tool;
		if (tool !== "draw") this.drawing.sketchTool = null;
		for (const [t, button] of this.toolButtons) {
			button.toggleClass("is-active", t === tool);
			button.setAttribute("aria-pressed", String(t === tool));
		}
		for (const [t, button] of this.drawing.drawToolButtons) {
			const on = tool === "draw" && t === this.drawing.sketchTool;
			button.toggleClass("is-active", on);
			button.setAttribute("aria-pressed", String(on));
		}
		this.toolHintEl.setText(
			tool === "draw" ? (DRAW_TOOLS.find((t) => t.tool === this.drawing.sketchTool)?.hint ?? "") : (TOOLS.find((t) => t.tool === tool)?.hint ?? "")
		);
		this.viewer?.stopSketch();
		this.viewer?.setTool(tool);
	}
	reading = new Set<string>();

	/** The selected landmark, block or note, or null. */
	private selectedLandmark(): LandmarkRef | null {
		const selection = this.state?.selection;
		if (selection?.kind === "landmark") return { kind: "block", index: selection.index };
		if (selection?.kind === "note") return { kind: "note", index: selection.index };
		return null;
	}

	/** The note drafts as the canvas draws them: those taken off the scene as gaps. */
	canvasNotes(): SceneNoteList {
		return (this.state?.notes ?? []).map((n) => (n.removed ? null : n.landmark));
	}

	/** The canvas's landmarks drawn again, as the draft has them. */
	private showCanvasLandmarks(): void {
		if (!this.state) return;
		this.viewer?.showLandmarks(this.state.draft, this.selectedLandmark(), this.canvasNotes());
		this.viewer?.selectOverlay(this.state.selection.kind === "overlay" ? this.state.selection.index : null);
		this.viewer?.showCalibration(this.state.selection.kind === "scene" ? this.state.draft.calibrated : null);
		this.showGridHandles();
	}

	/** The selected grid layer, if a grid layer is selected, with its cell size in picture pixels. */
	private selectedGrid(): { target: GridTarget; pixels: number } | null {
		const state = this.state;
		if (state?.selection.kind !== "layer") return null;
		const layer = state.draft.layers[state.selection.index];
		if (layer?.content.kind !== "grid" || layer.hidden || layer.locked) return null;
		const cell = gridPixels(layer.content.grid, state.draft, measuring().units);
		if ("problem" in cell) return null;
		return { target: { grid: layer.content.grid, style: layer.content.style, opacity: layer.opacity }, pixels: cell.pixels };
	}

	/** A selected grid's line-up handles on the canvas, or none. */
	private showGridHandles(): void {
		const selected = this.selectedGrid();
		if (!selected) return this.viewer?.showGridHandles(null);
		this.viewer?.showGridHandles(lineUpHandles(selected.target.grid, selected.pixels), (which, at, done) => this.gridHandleMoved(which, at, done));
	}

	/**
	 * A line-up handle dragged. The origin moves the grid. The next cell sizes it: a grid
	 * in pixels takes the new size; a grid in a length sets the scene's scale instead,
	 * so measurements match the grid printed on the picture.
	 */
	private gridHandleMoved(which: GridHandle, at: Point, done: boolean): void {
		const state = this.state;
		const selected = this.selectedGrid();
		if (!state || !selected) return;
		const { grid } = selected.target;
		if (which === "origin") {
			grid.offset = at;
		} else {
			const pixels = Math.max(4, Math.round(handleSize(grid, at) * 100) / 100);
			if (grid.unit) {
				state.draft.scale = { pixels, amount: grid.size, unit: grid.unit };
				state.draft.calibrated = null;
			} else {
				grid.size = pixels;
			}
		}
		if (done) {
			this.changed(true);
			this.renderSelected();
		} else {
			this.viewer?.refreshLayers();
			this.showGridHandles();
		}
	}

	/** Where a point put down lands: on the top visible grid when snapping, else where it is. */
	private snap(at: Point): Point {
		const draft = this.state?.draft;
		if (!this.snapping || !draft) return at;
		for (let i = draft.layers.length - 1; i >= 0; i--) {
			const layer = draft.layers[i];
			if (layer.content.kind !== "grid" || layer.hidden) continue;
			const cell = gridPixels(layer.content.grid, draft, measuring().units);
			if ("pixels" in cell) return snapToGrid(layer.content.grid, cell.pixels, at);
		}
		return at;
	}

	/** Adds a grid layer from a preset, on top, and selects it. */
	addGrid(preset: GridPreset): void {
		const state = this.state;
		if (!state) return;
		state.draft.layers.push(presetLayer(preset, freeLayerName("Grid", state.draft.layers)));
		state.selection = { kind: "layer", index: state.draft.layers.length - 1 };
		this.changed(true, false);
		this.renderAll();
	}

	/** Adds a picture layer showing a picture from the vault, chosen first. */
	addPictureLayer(): void {
		new PictureFileModal(this.app, "A picture to lay over the scene", (file) => {
			const state = this.state;
			if (!state) return;
			const layer: Layer = {
				name: freeLayerName(file.basename, state.draft.layers),
				content: { kind: "image", file: file.path },
				at: { x: 0, y: 0 },
				size: null,
				scale: null,
				opacity: 1,
				hidden: false,
				locked: false,
				zoom: null,
			};
			// On top of the other layers, to be seen.
			state.draft.layers.push(layer);
			state.selection = { kind: "layer", index: state.draft.layers.length - 1 };
			this.changed(true, false);
			this.renderAll();
		}).open();
	}

	/** Adds an overlay: a picture from the vault, or the scale bar. */
	addOverlay(kind: "image" | "scale-bar"): void {
		const add = (overlay: Overlay): void => {
			const state = this.state;
			if (!state) return;
			let name = overlay.name;
			for (let n = 2; state.draft.overlays.some((o) => o.name === name); n++) name = `${overlay.name} ${n}`;
			state.draft.overlays.push({ ...overlay, name });
			state.selection = { kind: "overlay", index: state.draft.overlays.length - 1 };
			this.changed(true, false);
			this.renderAll();
		};
		if (kind === "scale-bar") {
			add({ name: "Scale bar", content: { kind: "scale-bar" }, corner: "bottom left", offset: { ...DEFAULT_OFFSET }, width: null, hidden: false, locked: false });
			return;
		}
		new PictureFileModal(this.app, "A picture to keep over the view: a compass rose, a legend", (file) =>
			add({ name: file.basename, content: { kind: "image", file: file.path }, corner: "top right", offset: { ...DEFAULT_OFFSET }, width: null, hidden: false, locked: false })
		).open();
	}

	/** An overlay dragged on the canvas to a new place, or pressed to select it. */
	private overlayMoved(index: number, place: { corner: Corner; offset: Point } | null): void {
		const state = this.state;
		const overlay = state?.draft.overlays[index];
		if (!state || !overlay) return;
		if (place && !overlay.locked) {
			overlay.corner = place.corner;
			overlay.offset = place.offset;
			this.changed(true, false);
		}
		this.select({ kind: "overlay", index });
	}

	/** An overlay stretched on the canvas by its handle: a picture's width, or the scale bar's longest. */
	private overlayStretched(index: number, width: number): void {
		const state = this.state;
		const overlay = state?.draft.overlays[index];
		if (!state || !overlay || overlay.locked) return;
		overlay.width = width;
		this.changed(true, false);
		this.select({ kind: "overlay", index });
	}

	/** A picture overlay turned on the canvas by its handle, in degrees clockwise. */
	private overlayTurned(index: number, turned: number): void {
		const state = this.state;
		const overlay = state?.draft.overlays[index];
		if (!state || !overlay || overlay.locked || overlay.content.kind !== "image") return;
		if (turned) overlay.turned = turned;
		else delete overlay.turned;
		this.changed(true, false);
		this.select({ kind: "overlay", index });
	}

	private selectRef(ref: LandmarkRef | null): void {
		if (!ref) this.select({ kind: "scene" });
		else this.select(ref.kind === "block" ? { kind: "landmark", index: ref.index } : { kind: "note", index: ref.index });
	}

	/** A point, area or path added on the canvas: selected, with its label ready to type. */
	private addLandmark(shape: LandmarkShape): void {
		const state = this.state;
		if (!state) return;
		// Added to the selected layer, or the selected landmark's, when it can take it.
		const selection = state.selection;
		const selectedLayer =
			selection.kind === "landmark"
				? state.draft.landmarks[selection.index]?.layer
				: selection.kind === "note"
					? state.notes[selection.index]?.landmark.layer
					: undefined;
		const layer =
			selection.kind === "layer" ? state.draft.layers[selection.index] : state.draft.layers.find((l) => l.name === selectedLayer);
		const index = addShape(state.draft, shape, layer && !layer.hidden && !layer.locked ? layer.name : "");
		this.changed(true, false);
		this.setTool("select");
		this.select({ kind: "landmark", index });
		this.selectedEl.querySelector<HTMLInputElement>("input[type=text]")?.focus();
	}

	private reshapeLandmark(ref: LandmarkRef, shape: LandmarkShape): void {
		const state = this.state;
		if (!state) return;
		const moved = reshape(ref.kind === "block" ? state.draft.landmarks[ref.index] : state.notes[ref.index]?.landmark, shape);
		if (moved) this.changed(true, false);
		state.selection = ref.kind === "block" ? { kind: "landmark", index: ref.index } : { kind: "note", index: ref.index };
		this.tree.renderTree();
		this.renderSelected();
		this.showCanvasLandmarks();
	}

	/** A block landmark is deleted; a note is taken off the scene when saved, and stays a note. */
	deleteLandmark(ref: LandmarkRef): void {
		const state = this.state;
		if (!state) return;
		const layer = (ref.kind === "block" ? state.draft.landmarks[ref.index] : state.notes[ref.index]?.landmark)?.layer ?? "";
		if (layerLocked(state.draft, layer)) {
			new Notice(`It's on ${layer}, which is locked. Unlock the layer to take it off.`);
			return;
		}
		if (ref.kind === "block") {
			if (!state.draft.landmarks[ref.index]) return;
			state.draft.landmarks.splice(ref.index, 1);
		} else {
			const note = state.notes[ref.index];
			if (!note || note.removed) return;
			note.removed = true;
		}
		state.selection = { kind: "scene" };
		this.changed(true, false);
		this.tree.renderTree();
		this.renderSelected();
		this.showCanvasLandmarks();
	}

	/** Turns the selected block landmark into a note, created beside the scene's note when saved. */
	makeItANote(index: number): void {
		const state = this.state;
		const block = state?.draft.landmarks[index];
		if (!state || !block) return;
		const pending = new Set(state.notes.filter((n) => n.created && !n.removed).map((n) => n.landmark.note));
		const path = plannedNotePath(this.app, state.target.file, landmarkName(block), (p) => pending.has(p));
		const noteIndex = makeNote(state.draft, state.notes, index, path);
		if (noteIndex < 0) return;
		this.changed(true, false);
		this.select({ kind: "note", index: noteIndex });
	}

	private undo(): void {
		if (!this.state) return;
		const snapshot = this.history.undo(this.snapshotDraft());
		if (snapshot) this.replaceDraft(snapshot);
		else new Notice("Nothing to undo.");
	}

	private redo(): void {
		if (!this.state) return;
		const snapshot = this.history.redo(this.snapshotDraft());
		if (snapshot) this.replaceDraft(snapshot);
		else new Notice("Nothing to redo.");
	}

	private replaceDraft(snapshot: Snapshot): void {
		if (!this.state) return;
		this.state.draft = snapshot.scene;
		this.state.notes = snapshot.notes;
		this.state.drawings = snapshot.drawings;
		this.drawing.pickedShape = null;
		this.state.selection = validSelection(snapshot.scene, this.state.selection, snapshot.notes);
		this.renderAll();
		this.viewer?.refreshLayers();
		this.reclaimFocus();
	}

	/**
	 * Cmd/Ctrl+Z to undo; Cmd+Shift+Z, Ctrl+Shift+Z or Ctrl+Y to redo. Taken even in a
	 * text box: edits are whole steps here, so the box's own undo would leave the
	 * scene and the box disagreeing.
	 *
	 * Listened for on the editor's own document, and moved with it: opened as a window,
	 * the editor is built in the main window and then carried into its own.
	 */
	private listenForShortcuts(): void {
		const onKey = (evt: KeyboardEvent): void => {
			if (!this.isActive()) return;
			// Delete or Backspace on a picked shape, unless typing in a field.
			const typing = (evt.target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable=true]");
			if ((evt.key === "Delete" || evt.key === "Backspace") && !typing && this.tool === "draw" && this.drawing.pickedShape !== null) {
				evt.preventDefault();
				this.drawing.deletePickedShape();
				return;
			}
			if (!(evt.metaKey || evt.ctrlKey) || evt.altKey) return;
			const key = evt.key.toLowerCase();
			const isUndo = key === "z" && !evt.shiftKey;
			const isRedo = (key === "z" && evt.shiftKey) || key === "y";
			if (!isUndo && !isRedo) return;
			evt.preventDefault();
			evt.stopPropagation();
			// A box mid-edit commits on leaving it: settle it first.
			(evt.target as HTMLElement | null)?.blur?.();
			if (isUndo) this.undo();
			else this.redo();
		};
		let doc = this.contentEl.doc;
		doc.addEventListener("keydown", onKey);
		const stop = this.contentEl.onWindowMigrated((win) => {
			doc.removeEventListener("keydown", onKey);
			doc = win.document;
			doc.addEventListener("keydown", onKey);
		});
		this.register(() => {
			stop();
			doc.removeEventListener("keydown", onKey);
		});
	}

	/** A redraw drops focus to the page; pulling it back keeps the next Cmd+Z here. */
	reclaimFocus(): void {
		if (this.contentEl.contains(this.contentEl.doc.activeElement)) return;
		this.contentEl.focus({ preventScroll: true });
	}

	// ------------------------------------------------------------------ drawing

	renderAll(): void {
		this.renderHeader();
		this.tree.renderTree();
		this.renderSelected();
		this.renderCanvas();
	}

	private renderHeader(): void {
		this.onTitleChange?.();
		const el = this.headerEl;
		el.empty();
		this.undoButton = this.redoButton = this.revertButton = this.saveButton = null;
		const state = this.state;
		if (!state) {
			el.createDiv({ cls: "lm-editor-hint", text: this.emptyReason || "Open a note with a scene, then edit it from the scene's toolbar." });
			return;
		}

		const { file } = state.target;
		const note = new Setting(el).setClass("lm-editor-note").setName(file.basename);
		note.setDesc(file.parent && !file.parent.isRoot() ? file.parent.path : "");
		note.addExtraButton((b) => b.setIcon("file-text").setTooltip("Open the note").onClick(() => this.host.openNote(file)));

		const mod = Platform.isMacOS ? "⌘" : "Ctrl+";
		const actions = new Setting(el).setClass("lm-editor-actions");
		actions.addButton((b) => {
			this.undoButton = b.setIcon("undo-2").setTooltip(`Undo (${mod}Z)`).onClick(() => this.undo());
			b.buttonEl.setAttr("aria-label", "Undo");
		});
		actions.addButton((b) => {
			this.redoButton = b.setIcon("redo-2").setTooltip(`Redo (${Platform.isMacOS ? "⇧⌘Z" : "Ctrl+Y"})`).onClick(() => this.redo());
			b.buttonEl.setAttr("aria-label", "Redo");
		});
		actions.addButton((b) => {
			this.revertButton = b
				.setButtonText("Revert")
				.setTooltip("Discard the changes and go back to what the note says")
				.onClick(() => void this.revert());
		});
		// Save last, so the main action ends the row.
		actions.addButton((b) => {
			this.saveButton = b.setCta().onClick(() => void this.save());
		});
		this.syncDirtyMarks();

		const skipped = state.problems.filter((p) => p.severity === "warning");
		if (skipped.length) {
			const box = el.createEl("details", { cls: "lm-editor-problems" });
			box.createEl("summary", {
				text: `${skipped.length === 1 ? "1 part of this block was" : `${skipped.length} parts of this block were`} skipped when it was read. Saving leaves ${skipped.length === 1 ? "it" : "them"} out.`,
			});
			const list = box.createEl("ul");
			for (const p of skipped) list.createEl("li", { text: p.where ? `${p.where}: ${p.message}` : p.message });
		}
	}

	/** Save's dot, Revert, Undo and Redo, updated in place: a redraw would take a box out from under the cursor. */
	private syncDirtyMarks(): void {
		const dirty = this.isDirty;
		this.saveButton?.setButtonText(dirty ? "Save •" : "Save");
		this.revertButton?.setDisabled(!dirty);
		this.undoButton?.setDisabled(!this.history.canUndo);
		this.redoButton?.setDisabled(!this.history.canRedo);
		this.onTitleChange?.();
	}

	renderSelected(): void {
		const el = this.selectedEl;
		const pane = el.parentElement;
		const scroll = pane?.scrollTop ?? 0;
		el.empty();
		const state = this.state;
		if (!state) return;
		const { draft } = state;
		state.selection = validSelection(draft, state.selection, state.notes);
		const selection = state.selection;
		// A change redraws the pane: it stays where it was, and starts at the top for something else.
		const shown = JSON.stringify([state.target.file.path, state.target.index, selection]);
		const same = shown === this.shownSelection;
		this.shownSelection = shown;
		this.drawing.syncDrawTools();
		if (selection.kind === "layer") this.layerFields.layerFields(el, selection.index);
		else if (selection.kind === "landmark") this.landmarkFields.landmarkFields(el, selection.index);
		else if (selection.kind === "note") this.landmarkFields.noteFields(el, selection.index);
		else if (selection.kind === "overlay") this.layerFields.overlayFields(el, selection.index);
		else if (selection.kind === "view") this.viewFields.viewFields(el, selection.name);
		else if (selection.kind === "tour") this.viewFields.tourFields(el, selection.index);
		else this.sceneFields.sceneFields(el);
		if (!pane) return;
		// Set now, and again once fields drawn a moment later (a preview, a list) have their height.
		const top = same ? scroll : 0;
		pane.scrollTop = top;
		window.requestAnimationFrame(() => {
			if (this.shownSelection === shown) pane.scrollTop = top;
		});
	}

	/** The picture's real size, read from the file. Null when it can't be found or read. */
	pictureSize(): Promise<{ width: number; height: number } | null> {
		const state = this.state;
		if (!state) return Promise.resolve(null);
		const file = findPicture(this.app, state.draft.picture, state.target.file.path);
		if (!file) return Promise.resolve(null);
		return new Promise((resolve) => {
			const img = createEl("img");
			img.addEventListener("load", () => resolve(img.naturalWidth ? { width: img.naturalWidth, height: img.naturalHeight } : null));
			img.addEventListener("error", () => resolve(null));
			img.src = this.app.vault.getResourcePath(file);
		});
	}

	/** The scene as it stands. Redrawn when the picture changes, keeping the view. */
	renderCanvas(): void {
		const state = this.state;
		if (!state) {
			this.dropViewer();
			this.canvasEl.empty();
			this.canvasPicture = null;
			return;
		}
		if (this.viewer && this.canvasPicture === state.draft.picture) {
			this.showCanvasLandmarks();
			return;
		}
		const camera: Camera | null = this.viewer?.currentCamera() ?? null;
		this.dropViewer();
		this.canvasEl.empty();
		this.canvasPicture = state.draft.picture;
		this.viewer = this.addChild(
			new SceneViewer(this.canvasEl, {
				app: this.app,
				scene: state.draft,
				sourcePath: state.target.file.path,
				inTab: true,
				camera,
				selected: this.selectedLandmark(),
				notes: this.canvasNotes(),
				selectedOverlay: state.selection.kind === "overlay" ? state.selection.index : null,
				overlayMoved: (index, place) => this.overlayMoved(index, place),
				overlayStretched: (index, width) => this.overlayStretched(index, width),
				overlayTurned: (index, turned) => this.overlayTurned(index, turned),
				drawingSvg: (file) => {
					const drawing = this.state?.drawings[file];
					return drawing ? drawingSvg(drawing) : null;
				},
				editing: {
					tool: () => this.tool,
					select: (ref) => this.selectRef(ref),
					reshape: (ref, shape) => this.reshapeLandmark(ref, shape),
					add: (shape) => this.addLandmark(shape),
					remove: (ref) => this.deleteLandmark(ref),
					snap: (at) => this.snap(at),
					sketch: this.drawing.sketchHost(),
				},
			})
		);
		this.viewer.setTool(this.tool);
	}

	private dropViewer(): void {
		if (this.viewer) this.removeChild(this.viewer);
		this.viewer = null;
	}
}
