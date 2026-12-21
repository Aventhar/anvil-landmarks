/**
 * The scene editor, in the style of Anvil-Layouts' layout editor: four panes in a
 * 2x2 grid. Header (top left): the scene's note, Undo, Redo, Revert, Save. Tree (top
 * right): the picture, the layers and the landmarks. Selected (bottom left): the
 * settings of what's selected. Canvas (bottom right): the scene itself.
 *
 * A Component, not a view, so the same editor lives in a dialog, a window or a tab:
 * the host gives it an element to draw in and says when it's the one being used.
 *
 * Changes wait for Save. See DESIGN.md, The scene editor.
 */

import { makeReorderable } from "../kit/ui/reorder";
import { differsInView, editView, renameInBase, sameAsEveryView, useForEveryView } from "../scene/view-settings";
import { angleField } from "../angle-field";
import { App, ButtonComponent, Component, Menu, Notice, Platform, Setting, TFile, TextComponent, setIcon } from "obsidian";
import { findSceneFences } from "../scene/fences";
import { readSceneBlock } from "../scene/read";
import { cleanSceneId } from "../scene/validate";
import { freeLandmarkId, landmarkLinkUrl, sceneIdFor } from "../landmark-link";
import { BlockLandmark, Corner, Layer, LandmarkIcon, LandmarkShape, Overlay, Point, Problem, Scene, VIEWER_ALIGNS, ViewerAlign } from "../scene/types";
import { measuring } from "../measure/current";
import { figures, figuresText, lengthText, sceneRuler } from "../measure/measure";
import { readSpeed, readTravelItem, timeUnitsFor, travelText, travelTimes } from "../measure/travel";
import { DEFAULT_ROAD_WIDTH, costText, findTerrain, hasTerrain, routeTerrain, terrainRegions, terrainText } from "../measure/terrain";
import { pathLength } from "../view/shapes";
import { askLength, scaleFrom } from "./calibrate";
import { gridText, iconText, scaleText, zoomLevelText } from "../scene/write";
import { viewSizeText, readViewSize, readIcon, readScale, readZoomLevel } from "../scene/values";
import { findPicture } from "../view/picture";
import { CanvasTool, GridHandle, SceneViewer, SketchHost, SketchTool } from "../view/viewer";
import { DEFAULT_STYLE, DEFAULT_TEXT, DrawStyle, Drawing, TextSpec, drawingSvg, emptyDrawing, movedShape, DrawShape, withRecentColor } from "../drawing/model";
import {
	DRAW_TOOLS,
	TextModal,
	Drawings,
	copyDrawings,
	drawingFields,
	plannedDrawingPath,
	readDrawingFile,
	readDrawings,
	sameDrawings,
	writeDrawings,
} from "./drawing-pane";
import { gridPixels, handleSize, lineUpHandles, snapToGrid } from "../view/grid";
import { GridPreset, freeLayerName, presetFrom, presetLayer } from "../grid-presets";
import { GridPresetModal, presetMenu } from "../grid-modals";
import { GridTarget, gridFields } from "../grid-fields";
import { zoomField } from "../zoom-field";
import { LabelLook, Look, PIN_NAMES, PIN_SIZES, PinSize, blankLabelLook, blankLook, isBlankLabelLook, isBlankLook, mergeLooks } from "../look";
import { drawLookRows, lookRows } from "../look-fields";
import { PictureFileModal } from "../picture-modal";
import { CORNERS, DEFAULT_OFFSET, DEFAULT_OVERLAY_WIDTH, DEFAULT_SCALE_BAR_WIDTH } from "../overlays";
import { Camera } from "../view/camera";
import { LandmarkRef, SceneNoteList, landmarkAt } from "../view/landmarks";
import { NoteLandmarkIndex, NoteProblem } from "../view/note-index";
import { writeNotes, plannedNotePath } from "./save-notes";
import {
	History,
	NoteDraft,
	Selection,
	addShape,
	copyNotes,
	copyScene,
	makeNote,
	noteDraft,
	deleteLayer,
	landmarkGroups,
	landmarkName,
	layerIcon,
	moveLayer,
	renameLayer,
	renameOverlay,
	deleteOverlay,
	reshape,
	sameNotes,
	sameScene,
	shapeIcon,
	validSelection,
} from "./draft";
import { layerLocked } from "./draft";
import { FOG_COLOR, fogText } from "../fog/fog";
import { lockedFields } from "../locked-fields";
import { freeTourName, moveStop, newStop, renameTour, stopName, stopTarget } from "../tour/tour";
import { findFocus } from "../window-plan";
import { deleteView, freeViewName, renameView, saveView, setViewChoosesOverlays, setViewLayer, setViewOverlay, shownView } from "../scene/views";
import { addColorSwatch, colorName } from "../color-field";
import { SceneTarget, ask, askUnsaved, currentText, findTargetFence, writeSceneToNote } from "./save";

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
	private state: EditorState | null = null;
	/** Why there's nothing to edit, when there isn't. */
	private emptyReason = "";
	private history = new History<Snapshot>();
	/** Saving a block read with problems drops the skipped parts: asked once. */
	private problemsAccepted = false;
	private saving = false;

	private headerEl!: HTMLElement;
	private treeEl!: HTMLElement;
	private selectedEl!: HTMLElement;
	private canvasEl!: HTMLElement;
	private viewer: SceneViewer | null = null;
	/** The picture the canvas shows, so it's redrawn only when that changes. */
	private canvasPicture: string | null = null;
	/** What clicking the canvas does: select landmarks, or add a point. */
	private tool: CanvasTool = "select";
	private toolButtons = new Map<CanvasTool, HTMLElement>();
	private toolHintEl!: HTMLElement;
	/** Whether points put down on the canvas snap to the top grid. */
	private snapping = false;
	private snapButton: HTMLElement | null = null;
	/** The drawing tool, while the canvas draws on the selected drawing layer. */
	private sketchTool: SketchTool | null = null;
	private drawToolButtons = new Map<SketchTool, HTMLElement>();
	private drawToolsEl!: HTMLElement;
	/** How new shapes are drawn: the last line, width and fill set. */
	private drawStyle: DrawStyle = { ...DEFAULT_STYLE };
	/** The size and font new text takes. */
	private drawText: TextSpec = { ...DEFAULT_TEXT };
	/** The shape picked on the canvas, in the selected drawing layer. */
	private pickedShape: number | null = null;
	/** A picked shape as it was when a drag began, so the drag moves it from there. */
	private moveBase: DrawShape | null = null;

	private undoButton: ButtonComponent | null = null;
	private redoButton: ButtonComponent | null = null;
	private revertButton: ButtonComponent | null = null;
	private saveButton: ButtonComponent | null = null;

	/** Told when the title may have changed, so a tab or window shows the new one. */
	onTitleChange: (() => void) | null = null;

	constructor(
		private app: App,
		private host: EditorHost,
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
		const canvasPane = body.createDiv({ cls: "lm-editor-pane lm-editor-canvas-pane" });
		const canvasHead = canvasPane.createDiv({ cls: "lm-editor-canvas-head" });
		canvasHead.createDiv({ cls: "lm-editor-pane-title", text: "Canvas" });
		const tools = canvasHead.createDiv({ cls: "lm-editor-tools", attr: { role: "toolbar", "aria-label": "Canvas tools" } });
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
		this.drawToolsEl = tools.createDiv({ cls: "lm-editor-draw-tools", attr: { role: "group", "aria-label": "Drawing tools" } });
		this.drawToolsEl.dataset.anvilItem = "drawing-tools";
		for (const { tool, icon, label } of DRAW_TOOLS) {
			const button = this.drawToolsEl.createEl("button", { cls: "lm-editor-tool clickable-icon", attr: { "aria-label": label } });
			setIcon(button, icon);
			button.addEventListener("click", () => this.setSketchTool(tool));
			button.dataset.anvilItem = tool;
			this.drawToolButtons.set(tool, button);
		}
		// Each in the order the person dragged its buttons into; the drawing tools move as one.
		makeReorderable(this.app, tools, "anvil-landmarks.editor-tools");
		makeReorderable(this.app, this.drawToolsEl, "anvil-landmarks.editor-drawing-tools");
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
		const drawings = await readDrawings(this.app, block, target.file.path, this.drawingFallback());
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
	private noteProblems(): NoteProblem[] {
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
			this.renderTree();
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
		this.renderTree();
		this.renderSelected();
		this.showCanvasLandmarks();
		this.syncDirtyMarks();
	}

	private snapshotDraft(): Snapshot {
		const state = this.state as EditorState;
		return { scene: state.draft, notes: state.notes, drawings: state.drawings };
	}

	/** Opens the editor as a snapshot left it. */
	restore(state: EditorState): void {
		this.state = state;
		this.pickedShape = null;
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

	/**
	 * With unsaved changes, asks Save, Discard or Keep editing. True when it's fine to
	 * go on (saved, discarded, or nothing to lose).
	 */
	async settle(): Promise<boolean> {
		if (!this.isDirty || !this.state) return true;
		const choice = await askUnsaved(this.app, `The scene in ${this.state.target.file.basename} has unsaved changes.`);
		if (choice === "keep") return false;
		if (choice === "discard") return true;
		return this.save();
	}

	/** Writes the draft into the note. True once saved. */
	async save(): Promise<boolean> {
		const state = this.state;
		if (!state || this.saving) return false;
		if (!this.isDirty) return true;
		const skipped = state.problems.filter((p) => p.severity === "warning").length;
		if (skipped && !this.problemsAccepted) {
			const ok = await ask(this.app, {
				title: "Save without the skipped parts?",
				message:
					`${skipped === 1 ? "1 part of this block was" : `${skipped} parts of this block were`} skipped when it was read. ` +
					"Saving rewrites the block without them.",
				yes: "Save anyway",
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
					const ok = await ask(this.app, {
						title: "Save over the note's changes?",
						message: `The scene was changed in ${state.target.file.basename} since the editor opened it. Saving replaces those changes with the editor's.`,
						yes: "Save over them",
						destructive: true,
					});
					if (!ok) return false;
					result = await writeSceneToNote(this.app, state.target, state.readSource, state.draft, true);
				}
				if (result.kind !== "saved") {
					new Notice(`${state.target.file.basename} has no scene here anymore, so nothing was saved.`);
					return false;
				}
				state.target.index = result.index;
				state.readSource = result.source;
				state.saved = copyScene(state.draft);
				state.problems = [];
			}
			if (!sameDrawings(state.drawings, state.savedDrawings)) {
				const failed = await writeDrawings(this.app, state.drawings, state.savedDrawings, state.target.file.path);
				if (failed.length) new Notice(`Some drawings couldn't be saved: ${failed.join(", ")}.`);
				const written = copyDrawings(state.drawings);
				for (const path of failed) {
					if (state.savedDrawings[path]) written[path] = state.savedDrawings[path];
					else delete written[path];
				}
				state.savedDrawings = written;
			}
			if (!sameNotes(state.notes, state.savedNotes)) {
				const { paths, failed } = await writeNotes(this.app, state.target.file, state.notes, state.savedNotes, state.draft.id);
				if (failed.length) new Notice(`Some landmark notes couldn't be saved: ${failed.join(" ")}`);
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
				this.renderTree();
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
		const ok = await ask(this.app, {
			title: "Discard the changes?",
			message: "Go back to the scene as its note has it. Undo can't bring the changes back.",
			yes: "Discard",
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
	private changed(separate = false, redrawTree = true): void {
		if (!this.state) return;
		this.history.record(this.snapshotDraft(), separate);
		this.syncDirtyMarks();
		if (redrawTree) this.renderTree();
		this.showCanvasLandmarks();
	}

	private select(selection: Selection): void {
		if (!this.state) return;
		this.state.selection = selection;
		this.renderTree();
		this.renderSelected();
		this.showCanvasLandmarks();
	}

	private setTool(tool: CanvasTool): void {
		this.tool = tool;
		if (tool !== "draw") this.sketchTool = null;
		for (const [t, button] of this.toolButtons) {
			button.toggleClass("is-active", t === tool);
			button.setAttribute("aria-pressed", String(t === tool));
		}
		for (const [t, button] of this.drawToolButtons) {
			const on = tool === "draw" && t === this.sketchTool;
			button.toggleClass("is-active", on);
			button.setAttribute("aria-pressed", String(on));
		}
		this.toolHintEl.setText(
			tool === "draw" ? (DRAW_TOOLS.find((t) => t.tool === this.sketchTool)?.hint ?? "") : (TOOLS.find((t) => t.tool === tool)?.hint ?? "")
		);
		this.viewer?.stopSketch();
		this.viewer?.setTool(tool);
	}

	// ------------------------------------------------------------------ drawing layers

	/** A drawing tool picked: the canvas draws on the selected drawing layer. */
	private setSketchTool(tool: SketchTool): void {
		if (!this.sketchLayer()) return;
		this.sketchTool = tool;
		if (tool !== "pick") this.pickShape(null);
		this.setTool("draw");
	}

	/** The selected layer, when it's a drawing that can be drawn on: shown and unlocked. */
	private sketchLayer(): Layer | null {
		const state = this.state;
		if (state?.selection.kind !== "layer") return null;
		const layer = state.draft.layers[state.selection.index];
		return layer?.content.kind === "drawing" && !layer.hidden && !layer.locked ? layer : null;
	}

	/** A drawing layer's drawing, read from its file the first time it's wanted. Null until then. */
	private drawingOf(layer: Layer): Drawing | null {
		const state = this.state;
		if (!state || layer.content.kind !== "drawing") return null;
		const file = layer.content.file;
		const drawing = state.drawings[file];
		if (drawing) return drawing;
		if (!this.reading.has(file)) {
			this.reading.add(file);
			void readDrawingFile(this.app, file, state.target.file.path, this.drawingFallback()).then((read) => {
				this.reading.delete(file);
				// A file that isn't there, or isn't a drawing, starts empty, the picture's size.
				const next = read ?? emptyDrawing(this.drawingFallback());
				if (!this.state || this.state.drawings[file]) return;
				this.state.drawings[file] = next;
				if (read) this.state.savedDrawings[file] = JSON.parse(JSON.stringify(read)) as Drawing;
				this.history.reset(this.snapshotDraft());
				this.renderSelected();
				this.viewer?.refreshLayers();
			});
		}
		return null;
	}
	private reading = new Set<string>();

	/** The size a drawing takes when nothing says: the picture's, once the canvas has it. */
	private drawingFallback(): { width: number; height: number } {
		return this.viewer?.pictureSize() ?? { width: 1000, height: 1000 };
	}

	/** Picture pixels per drawing pixel, across and down, for a layer sized other than its drawing. */
	private drawingScale(layer: Layer, drawing: Drawing): { x: number; y: number } {
		if (!layer.size || !drawing.size.width || !drawing.size.height) return { x: 1, y: 1 };
		return { x: layer.size.width / drawing.size.width, y: layer.size.height / drawing.size.height };
	}

	private pickShape(index: number | null): void {
		if (this.pickedShape === index) return;
		this.pickedShape = index;
		this.renderSelected();
		this.viewer?.refreshLayers();
	}

	private deletePickedShape(): void {
		const layer = this.sketchLayer();
		const drawing = layer ? this.drawingOf(layer) : null;
		if (!drawing || this.pickedShape === null || !drawing.shapes[this.pickedShape]) return;
		drawing.shapes.splice(this.pickedShape, 1);
		this.pickedShape = null;
		this.changed(true, false);
		this.renderSelected();
		this.viewer?.refreshLayers();
	}

	/** What the canvas draws on: the selected drawing layer. */
	private sketchHost(): SketchHost {
		const current = (): { layer: Layer; drawing: Drawing } | null => {
			const layer = this.sketchLayer();
			const drawing = layer ? this.drawingOf(layer) : null;
			return layer && drawing ? { layer, drawing } : null;
		};
		return {
			tool: () => (this.tool === "draw" && current() ? this.sketchTool : null),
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
				this.changed(true, false);
				this.renderSelected();
				this.viewer?.refreshLayers();
			},
			move: (index, dx, dy, done) => {
				const c = current();
				const shape = c?.drawing.shapes[index];
				if (!c || !shape) return;
				this.moveBase ??= JSON.parse(JSON.stringify(shape)) as DrawShape;
				c.drawing.shapes[index] = movedShape(this.moveBase, dx, dy);
				if (done) {
					this.moveBase = null;
					if (dx || dy) this.changed(true, false);
				}
				this.viewer?.refreshLayers();
			},
			placeText: (at) => {
				new TextModal(this.app, (value) => {
					const c = current();
					if (!c) return;
					const style: DrawStyle = { stroke: "", width: 3, fill: this.drawStyle.stroke || "#000000" };
					c.drawing.shapes.push({ kind: "text", points: [at], closed: false, rotation: 0, style, text: { ...this.drawText, value } });
					this.changed(true, false);
					this.pickShape(c.drawing.shapes.length - 1);
					this.viewer?.refreshLayers();
				}).open();
			},
		};
	}

	/** Shows the drawing tools while a drawing layer is selected; leaving it stops drawing. */
	private syncDrawTools(): void {
		const can = this.sketchLayer() !== null;
		this.drawToolsEl?.toggleClass("is-shown", can);
		if (!can && this.tool === "draw") this.setTool("select");
		if (!can) this.pickedShape = null;
	}

	/** Adds a drawing layer, on top, with a new drawing saved to the Drawings folder on Save. */
	private addDrawingLayer(): void {
		const state = this.state;
		if (!state) return;
		const name = freeLayerName("Drawing", state.draft.layers);
		const pending = new Set(Object.keys(state.drawings));
		const file = plannedDrawingPath(this.app, this.host.drawingsFolder(), state.target.file, name, (p) => pending.has(p));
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
		this.changed(true, false);
		this.renderAll();
		this.setSketchTool("freehand");
	}

	/** Adds a fog layer, on top, covering everything: it's cleared from the scene itself. */
	private addFogLayer(): void {
		const state = this.state;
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
		this.changed(true, false);
		this.renderAll();
	}

	/** The selected landmark, block or note, or null. */
	private selectedLandmark(): LandmarkRef | null {
		const selection = this.state?.selection;
		if (selection?.kind === "landmark") return { kind: "block", index: selection.index };
		if (selection?.kind === "note") return { kind: "note", index: selection.index };
		return null;
	}

	/** The note drafts as the canvas draws them: those taken off the scene as gaps. */
	private canvasNotes(): SceneNoteList {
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
	private addGrid(preset: GridPreset): void {
		const state = this.state;
		if (!state) return;
		state.draft.layers.push(presetLayer(preset, freeLayerName("Grid", state.draft.layers)));
		state.selection = { kind: "layer", index: state.draft.layers.length - 1 };
		this.changed(true, false);
		this.renderAll();
	}

	/** Adds a picture layer showing a picture from the vault, chosen first. */
	private addPictureLayer(): void {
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
	private addOverlay(kind: "image" | "scale-bar"): void {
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
		this.renderTree();
		this.renderSelected();
		this.showCanvasLandmarks();
	}

	/** A block landmark is deleted; a note is taken off the scene when saved, and stays a note. */
	private deleteLandmark(ref: LandmarkRef): void {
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
		this.renderTree();
		this.renderSelected();
		this.showCanvasLandmarks();
	}

	/** Turns the selected block landmark into a note, created beside the scene's note when saved. */
	private makeItANote(index: number): void {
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
		this.pickedShape = null;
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
			if ((evt.key === "Delete" || evt.key === "Backspace") && !typing && this.tool === "draw" && this.pickedShape !== null) {
				evt.preventDefault();
				this.deletePickedShape();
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
	private reclaimFocus(): void {
		if (this.contentEl.contains(this.contentEl.doc.activeElement)) return;
		this.contentEl.focus({ preventScroll: true });
	}

	// ------------------------------------------------------------------ drawing

	private renderAll(): void {
		this.renderHeader();
		this.renderTree();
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

	private renderTree(): void {
		const el = this.treeEl;
		el.empty();
		const state = this.state;
		if (!state) return;
		const { draft, selection } = state;
		const rows: HTMLElement[] = [];

		const row = (parent: HTMLElement, opts: { icon: string; name: string; label?: string; selection: Selection; muted?: boolean }): HTMLElement => {
			const selected = JSON.stringify(opts.selection) === JSON.stringify(selection);
			const r = parent.createDiv({ cls: "lm-tree-row" });
			r.toggleClass("is-selected", selected);
			r.toggleClass("is-muted", opts.muted === true);
			setIcon(r.createSpan({ cls: "lm-tree-icon" }), opts.icon);
			r.createSpan({ cls: "lm-tree-name", text: opts.name });
			if (opts.label) r.createSpan({ cls: "lm-tree-label", text: opts.label });
			r.tabIndex = selected ? 0 : -1;
			r.setAttr("role", "treeitem");
			r.setAttr("aria-selected", selected ? "true" : "false");
			r.addEventListener("click", (evt) => {
				if ((evt.target as HTMLElement).closest(".lm-tree-actions")) return;
				this.select(opts.selection);
			});
			r.addEventListener("keydown", (evt) => {
				if (evt.target !== r) return;
				if (evt.key === "Enter" || evt.key === " ") {
					evt.preventDefault();
					this.select(opts.selection);
					this.focusSelectedRow();
				} else if (evt.key === "ArrowDown" || evt.key === "ArrowUp") {
					evt.preventDefault();
					const next = rows[rows.indexOf(r) + (evt.key === "ArrowDown" ? 1 : -1)];
					if (next) {
						r.tabIndex = -1;
						next.tabIndex = 0;
						next.focus();
					}
				}
			});
			rows.push(r);
			return r;
		};

		el.createDiv({ cls: "lm-editor-pane-title", text: "Scene" });
		row(el, { icon: "image", name: "Picture", label: draft.picture, selection: { kind: "scene" } });

		const layersHead = el.createDiv({ cls: "lm-tree-heading lm-tree-heading-actions", text: "Layers" });
		const addGrid = layersHead.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": "Add a grid" } });
		setIcon(addGrid, "grid");
		addGrid.addEventListener("click", () => presetMenu(this.host.data.gridPresets, addGrid, (preset) => this.addGrid(preset)));
		const addPicture = layersHead.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": "Add a picture layer, a drawing or fog" } });
		setIcon(addPicture, "image-plus");
		addPicture.addEventListener("click", () => {
			const menu = new Menu();
			menu.addItem((i) => i.setTitle("A picture layer…").setIcon("image").onClick(() => this.addPictureLayer()));
			menu.addItem((i) => i.setTitle("A drawing").setIcon("pen-tool").onClick(() => this.addDrawingLayer()));
			menu.addItem((i) => i.setTitle("Fog, to clear as you explore").setIcon("cloud-fog").onClick(() => this.addFogLayer()));
			const box = addPicture.getBoundingClientRect();
			menu.showAtPosition({ x: box.left, y: box.bottom }, addPicture.doc);
		});
		{
			draft.layers.forEach((layer, index) => {
				const r = row(el, {
					icon: layerIcon(layer),
					name: layer.name,
					label:
						layer.content.kind === "group"
							? "Landmarks only"
							: layer.content.kind === "grid"
								? gridText(layer.content.grid)
								: layer.content.kind === "fog"
									? fogText(layer.content)
									: layer.content.file,
					selection: { kind: "layer", index },
					muted: layer.hidden,
				});
				const actions = r.createDiv({ cls: "lm-tree-actions" });
				this.toggleButton(actions, layer.hidden ? "eye-off" : "eye", layer.hidden ? "Show the layer" : "Hide the layer", !layer.hidden, () => {
					layer.hidden = !layer.hidden;
					this.changed(true);
					this.renderSelected();
				});
				this.toggleButton(actions, layer.locked ? "lock" : "unlock", layer.locked ? "Unlock the layer" : "Lock the layer", layer.locked, () => {
					layer.locked = !layer.locked;
					this.changed(true);
					this.renderSelected();
				});
				this.actionButton(actions, "chevron-up", "Move up", index === 0, () => {
					if (moveLayer(draft, index, -1)) this.selectAfterMove(index - 1);
				});
				this.actionButton(actions, "chevron-down", "Move down", index === draft.layers.length - 1, () => {
					if (moveLayer(draft, index, 1)) this.selectAfterMove(index + 1);
				});
				this.actionButton(actions, "trash-2", layer.locked ? "Locked: unlock it to delete it" : "Delete the layer. Its landmarks stay, on the picture.", layer.locked, () => {
					deleteLayer(draft, index);
					state.selection = validSelection(draft, { kind: "scene" });
					this.changed(true, false);
					this.renderAll();
				});
			});
		}

		const overlaysHead = el.createDiv({ cls: "lm-tree-heading lm-tree-heading-actions", text: "Overlays" });
		const addOverlay = overlaysHead.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": "Add an overlay" } });
		setIcon(addOverlay, "plus");
		addOverlay.addEventListener("click", () => {
			const menu = new Menu();
			menu.addItem((i) => i.setTitle("A picture…").setIcon("image").onClick(() => this.addOverlay("image")));
			menu.addItem((i) =>
				i
					.setTitle("The scale bar")
					.setIcon("ruler")
					.setDisabled(draft.overlays.some((o) => o.content.kind === "scale-bar"))
					.onClick(() => this.addOverlay("scale-bar"))
			);
			const box = addOverlay.getBoundingClientRect();
			menu.showAtPosition({ x: box.left, y: box.bottom }, addOverlay.doc);
		});
		draft.overlays.forEach((overlay, index) => {
			const r = row(el, {
				icon: overlay.content.kind === "scale-bar" ? "ruler" : "image",
				name: overlay.name,
				label: overlay.corner,
				selection: { kind: "overlay", index },
				muted: overlay.hidden,
			});
			const actions = r.createDiv({ cls: "lm-tree-actions" });
			this.toggleButton(actions, overlay.hidden ? "eye-off" : "eye", overlay.hidden ? "Show it" : "Hide it", !overlay.hidden, () => {
				overlay.hidden = !overlay.hidden;
				this.changed(true);
				this.renderSelected();
			});
			this.toggleButton(actions, overlay.locked ? "lock" : "unlock", overlay.locked ? "Unlock it" : "Lock it in place", overlay.locked, () => {
				overlay.locked = !overlay.locked;
				this.changed(true);
				this.renderSelected();
			});
			this.actionButton(actions, "trash-2", overlay.locked ? "Locked: unlock it to delete it" : "Delete the overlay", overlay.locked, () => {
				deleteOverlay(draft, index);
				state.selection = validSelection(draft, { kind: "scene" });
				this.changed(true, false);
				this.renderAll();
			});
		});
		if (!draft.overlays.length) el.createDiv({ cls: "lm-editor-hint", text: "Pictures and the scale bar, fixed to the view." });

		const viewsHead = el.createDiv({ cls: "lm-tree-heading lm-tree-heading-actions", text: "Views" });
		const addView = viewsHead.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": "Save what's shown as a view" } });
		setIcon(addView, "plus");
		addView.addEventListener("click", () => {
			const name = freeViewName(draft);
			saveView(draft, name);
			state.selection = { kind: "view", name };
			this.changed(true, false);
			this.renderAll();
		});
		const shown = shownView(draft);
		for (const name of Object.keys(draft.views)) {
			const layers = draft.views[name].length;
			const r = row(el, {
				icon: "scan-eye",
				name,
				label: name === shown ? "Shown" : `${layers} ${layers === 1 ? "layer" : "layers"}`,
				selection: { kind: "view", name },
			});
			const actions = r.createDiv({ cls: "lm-tree-actions" });
			this.actionButton(actions, "eye", "Show it", name === shown, () => this.showViewNow(name));
			this.actionButton(actions, "trash-2", "Delete the view. Its layers and overlays stay.", false, () => {
				deleteView(draft, name);
				state.selection = validSelection(draft, state.selection, state.notes);
				this.changed(true, false);
				this.renderAll();
			});
		}
		if (!Object.keys(draft.views).length) {
			el.createDiv({ cls: "lm-editor-hint", text: "Named sets of layers and overlays to show, switched from the scene sidebar. Show what you want, then save it." });
		}

		const toursHead = el.createDiv({ cls: "lm-tree-heading lm-tree-heading-actions", text: "Tours" });
		const addTour = toursHead.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": "Add a tour" } });
		setIcon(addTour, "plus");
		addTour.addEventListener("click", () => {
			draft.tours.push({ name: freeTourName(draft), zoom: null, stops: [] });
			state.selection = { kind: "tour", index: draft.tours.length - 1 };
			this.changed(true, false);
			this.renderAll();
		});
		draft.tours.forEach((tour, index) => {
			const stops = tour.stops.length;
			const r = row(el, { icon: "route", name: tour.name, label: `${stops} ${stops === 1 ? "stop" : "stops"}`, selection: { kind: "tour", index } });
			const actions = r.createDiv({ cls: "lm-tree-actions" });
			this.actionButton(actions, "trash-2", "Delete the tour. Its landmarks stay.", false, () => {
				draft.tours.splice(index, 1);
				state.selection = validSelection(draft, { kind: "scene" });
				this.changed(true, false);
				this.renderAll();
			});
		});
		if (!draft.tours.length) el.createDiv({ cls: "lm-editor-hint", text: "Landmarks visited in order, with Back and Next." });

		const groups = landmarkGroups(draft, state.notes);
		if (groups.length) {
			el.createDiv({ cls: "lm-tree-heading", text: "Landmarks" });
			for (const group of groups) {
				const box = el.createDiv({ cls: "lm-tree-group" });
				box.createDiv({ cls: "lm-tree-group-title", text: group.layer ? `On ${group.layer}` : "On the picture" });
				for (const index of group.indexes) {
					const landmark = draft.landmarks[index];
					const r = row(box, { icon: shapeIcon(landmark), name: landmarkName(landmark), selection: { kind: "landmark", index } });
					const actions = r.createDiv({ cls: "lm-tree-actions" });
					const locked = layerLocked(draft, landmark.layer);
					this.actionButton(actions, "trash-2", locked ? "On a locked layer" : "Delete the landmark", locked, () => this.deleteLandmark({ kind: "block", index }));
				}
				for (const index of group.notes) {
					const note = state.notes[index];
					const r = row(box, {
						icon: "file-text",
						name: landmarkName(note.landmark),
						label: note.created ? "New note" : "Note",
						selection: { kind: "note", index },
					});
					const actions = r.createDiv({ cls: "lm-tree-actions" });
					const locked = layerLocked(draft, note.landmark.layer);
					this.actionButton(actions, "x", locked ? "On a locked layer" : "Take it off the scene. The note stays.", locked, () => this.deleteLandmark({ kind: "note", index }));
				}
			}
		} else {
			el.createDiv({ cls: "lm-editor-hint", text: "No landmarks yet." });
		}

		const problems = this.noteProblems();
		if (problems.length) {
			const box = el.createEl("details", { cls: "lm-editor-problems" });
			box.createEl("summary", {
				text: `${problems.length === 1 ? "1 note names" : `${problems.length} notes name`} this scene but can't be placed on it.`,
			});
			const list = box.createEl("ul");
			for (const problem of problems) {
				const item = list.createEl("li");
				const link = item.createEl("a", { text: problem.note.replace(/\.md$/, ""), href: "#" });
				link.addEventListener("click", (evt) => {
					evt.preventDefault();
					const file = this.app.vault.getFileByPath(problem.note);
					if (file) this.host.openNote(file);
				});
				item.appendText(` ${problem.message}`);
			}
		}
	}

	private selectAfterMove(index: number): void {
		if (!this.state) return;
		this.state.selection = { kind: "layer", index };
		this.changed(true, false);
		this.renderTree();
		this.renderSelected();
	}

	private focusSelectedRow(): void {
		this.treeEl.querySelector<HTMLElement>(".lm-tree-row.is-selected")?.focus();
	}

	private actionButton(parent: HTMLElement, icon: string, label: string, disabled: boolean, action: () => void): void {
		const b = parent.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": label } });
		setIcon(b, icon);
		b.disabled = disabled;
		b.addEventListener("click", (evt) => {
			evt.stopPropagation();
			action();
			this.reclaimFocus();
		});
	}

	/** A switch in a row, shown pressed when on. */
	private toggleButton(parent: HTMLElement, icon: string, label: string, on: boolean, action: () => void): void {
		const b = parent.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": label, "aria-pressed": on ? "true" : "false" } });
		setIcon(b, icon);
		b.addEventListener("click", (evt) => {
			evt.stopPropagation();
			action();
			this.reclaimFocus();
		});
	}

	private renderSelected(): void {
		const el = this.selectedEl;
		el.empty();
		const state = this.state;
		if (!state) return;
		const { draft } = state;
		state.selection = validSelection(draft, state.selection, state.notes);
		const selection = state.selection;
		this.syncDrawTools();
		if (selection.kind === "layer") this.layerFields(el, selection.index);
		else if (selection.kind === "landmark") this.landmarkFields(el, selection.index);
		else if (selection.kind === "note") this.noteFields(el, selection.index);
		else if (selection.kind === "overlay") this.overlayFields(el, selection.index);
		else if (selection.kind === "view") this.viewFields(el, selection.name);
		else if (selection.kind === "tour") this.tourFields(el, selection.index);
		else this.sceneFields(el);
	}

	private sceneFields(el: HTMLElement): void {
		const state = this.state as EditorState;
		const { draft } = state;
		el.createDiv({ cls: "lm-editor-pane-title", text: "Scene settings" });

		new Setting(el)
			.setName("Name for links")
			.setDesc(
				"Names this scene after a # in links, as in [[Note#harbor]], for a note with more than one scene. Empty for the note's first scene. Links using an old name stop finding it."
			)
			.addText((t) => {
				t.setPlaceholder("None").setValue(draft.id);
				t.inputEl.addEventListener("change", () => {
					const value = cleanSceneId(t.getValue());
					t.setValue(value);
					if (value === draft.id) return;
					draft.id = value;
					this.changed(false, false);
				});
			});

		new Setting(el)
			.setName("Picture")
			.setDesc("A picture in the vault, by name or path.")
			.addText((t) => {
				t.setValue(draft.picture);
				// Applied on leaving the box: half a name finds no picture.
				t.inputEl.addEventListener("change", () => {
					const value = t.getValue().trim();
					if (!value || value === draft.picture) return;
					draft.picture = value;
					this.changed();
					this.renderCanvas();
				});
			});

		const size = new Setting(el)
			.setName("Size")
			.setDesc(
				draft.size
					? `${draft.size.width} × ${draft.size.height} pixels. Landmarks are placed in these pixels.`
					: "Not recorded yet. Landmarks are placed in the picture's pixels, so the scene records its size."
			);
		void this.pictureSize().then((actual) => {
			if (!actual || (draft.size && draft.size.width === actual.width && draft.size.height === actual.height)) return;
			size.setDesc(
				`${draft.size ? `Recorded as ${draft.size.width} × ${draft.size.height}, but the picture is` : "The picture is"} ${actual.width} × ${actual.height} pixels.`
			);
			size.addButton((b) =>
				b.setButtonText("Use the picture's size").onClick(() => {
					draft.size = actual;
					this.changed(true);
					this.renderSelected();
				})
			);
		});

		this.measuringFields(el);
		this.travelFields(el);
		this.lookFields(el);

		const VIEW_SIZE_HINT =
			"How big the scene shows in a note. 800 x 500 keeps that shape, shrinking for a narrower note; 100% x 500 is the note's width, 500 tall. Empty to take the picture's shape.";
		const viewSize = new Setting(el).setName("View size").setDesc(VIEW_SIZE_HINT);
		viewSize.addText((t) => {
			t.setPlaceholder("The picture's shape").setValue(draft.viewSize ? viewSizeText(draft.viewSize) : "");
			t.onChange((value) => {
				const read = value.trim() ? readViewSize(value) : null;
				const valid = read === null || "value" in read;
				t.inputEl.toggleClass("lm-invalid", !valid);
				viewSize.setDesc(valid ? VIEW_SIZE_HINT : `This ${read && "problem" in read ? read.problem : ""}`);
				if (!valid) return;
				draft.viewSize = read && "value" in read ? read.value : null;
				this.changed(false, false);
			});
		});
		new Setting(el)
			.setName("Align")
			.setDesc("Where the scene sits in a note when it's narrower than the note.")
			.addDropdown((d) => {
				for (const align of VIEWER_ALIGNS) d.addOption(align, align[0].toUpperCase() + align.slice(1));
				d.setValue(draft.align).onChange((value) => {
					draft.align = value as ViewerAlign;
					this.changed(false, false);
				});
			});
	}

	/** An overlay's settings: its picture, its corner and place, its size, and whether it shows. */
	private overlayFields(el: HTMLElement, index: number): void {
		const state = this.state as EditorState;
		const { draft } = state;
		const overlay = draft.overlays[index];
		const bar = overlay.content.kind === "scale-bar";
		el.createDiv({ cls: "lm-editor-pane-title", text: bar ? "Scale bar" : "Overlay" });
		new Setting(el)
			.setName("Name")
			.setDesc("How the tree and the scene sidebar list it. Views name the overlay: renaming it renames it there too.")
			.addText((t) => {
				t.setValue(overlay.name);
				t.inputEl.addEventListener("change", () => {
					const name = t.getValue().trim();
					if (name === overlay.name) return;
					if (!name || draft.overlays.some((o, i) => i !== index && o.name === name)) {
						new Notice("An overlay needs a name no other overlay has.");
						t.setValue(overlay.name);
						return;
					}
					const old = overlay.name;
					renameOverlay(draft, index, name);
					renameInBase(draft, "overlay", old, name);
					this.changed(true);
				});
			});
		this.viewTargetField(el);
		this.ownSettingsRow(el, "overlay", overlay.name);
		if (overlay.locked) el.createDiv({ cls: "lm-editor-hint", text: "Locked: it stays where it is. Unlock it below to move or change it." });
		const fixed = lockedFields(el, overlay.locked);
		const content = overlay.content;
		if (content.kind === "image") {
			new Setting(fixed)
				.setName("Picture")
				.setDesc("Any picture in the vault, raster or SVG: a compass rose, a legend, a logo.")
				.addText((t) => {
					t.setValue(content.file);
					t.inputEl.addEventListener("change", () => {
						const value = t.getValue().trim();
						if (!value || value === content.file) return;
						content.file = value;
						this.changed(true, false);
					});
				})
				.addExtraButton((b) =>
					b
						.setIcon("folder-open")
						.setTooltip("Choose a picture")
						.onClick(() =>
							new PictureFileModal(this.app, "A picture to keep over the view", (file) => {
								content.file = file.path;
								this.changed(true, false);
								this.renderSelected();
							}).open()
						)
				);
		} else if (!draft.scale) {
			fixed.createDiv({ cls: "lm-editor-hint", text: "The scale bar shows once the scene has a scale: set one in the scene's settings." });
		}
		new Setting(fixed)
			.setName("Corner")
			.setDesc("The corner of the view it keeps its place from, as the view changes size. Or drag it on the canvas.")
			.addDropdown((d) => {
				for (const corner of CORNERS) d.addOption(corner, corner[0].toUpperCase() + corner.slice(1));
				d.setValue(overlay.corner).onChange((value) => {
					overlay.corner = value as Corner;
					this.changed(true);
				});
			});
		new Setting(fixed)
			.setName("In from the corner")
			.setDesc("Across, then up or down, in pixels on screen.")
			.addText((t) => {
				t.inputEl.type = "number";
				t.inputEl.setAttribute("aria-label", "Across");
				t.setValue(String(overlay.offset.x)).onChange((value) => {
					const n = Number(value);
					if (value.trim() === "" || !Number.isFinite(n) || n < 0) return;
					overlay.offset = { ...overlay.offset, x: Math.round(n) };
					this.changed(false, false);
				});
			})
			.addText((t) => {
				t.inputEl.type = "number";
				t.inputEl.setAttribute("aria-label", "Up or down");
				t.setValue(String(overlay.offset.y)).onChange((value) => {
					const n = Number(value);
					if (value.trim() === "" || !Number.isFinite(n) || n < 0) return;
					overlay.offset = { ...overlay.offset, y: Math.round(n) };
					this.changed(false, false);
				});
			});
		new Setting(fixed)
			.setName(bar ? "Longest" : "Width")
			.setDesc(
				bar
					? `How long the bar can grow, in pixels on screen: it shows the longest round length that fits. Empty for ${DEFAULT_SCALE_BAR_WIDTH}.`
					: `In pixels on screen, the same at any zoom; its height follows. Empty for ${DEFAULT_OVERLAY_WIDTH}.`
			)
			.addText((t) => {
				t.inputEl.type = "number";
				t.inputEl.min = "8";
				t.setPlaceholder(String(bar ? DEFAULT_SCALE_BAR_WIDTH : DEFAULT_OVERLAY_WIDTH))
					.setValue(overlay.width ? String(overlay.width) : "")
					.onChange((value) => {
						const n = Number(value);
						overlay.width = value.trim() && Number.isFinite(n) && n >= 8 ? Math.round(n) : null;
						this.changed(false, false);
					});
			});
		if (!bar) {
			angleField(fixed, {
				desc: "Degrees clockwise, about its middle: a compass rose to match a map that isn't drawn north up. Or drag the round handle on its top edge.",
				value: overlay.turned ?? 0,
				set: (degrees) => {
					if (degrees) overlay.turned = degrees;
					else delete overlay.turned;
					this.changed(false, false);
				},
			});
		}
		new Setting(el)
			.setName("Hidden")
			.setDesc("Kept in the scene, but not shown. The scene sidebar shows and hides it too.")
			.addToggle((t) =>
				t.setValue(overlay.hidden).onChange((on) => {
					overlay.hidden = on;
					this.changed(true);
				})
			);
		new Setting(el)
			.setName("Locked")
			.setDesc("Keeps it where it is: it can't be dragged, changed or deleted by accident. It can still be shown and hidden.")
			.addToggle((t) =>
				t.setValue(overlay.locked).onChange((on) => {
					overlay.locked = on;
					this.changed(true);
					this.renderSelected();
				})
			);
	}

	/** Shows a view on the canvas: its layers, and its overlays if it chooses them. */
	private showViewNow(name: string): void {
		this.editViewNow(name);
	}

	/**
	 * Edits a view: shows it on the canvas, and settings changed from now on are its own.
	 * An empty name edits the scene's own settings, for every view.
	 */
	private editViewNow(name: string): void {
		const state = this.state;
		if (!state || (name && !(name in state.draft.views))) return;
		state.draft = editView(state.draft, name);
		this.changed(true);
		this.renderAll();
		this.viewer?.refreshLayers();
	}

	/** Whose settings a layer's or overlay's changes are: the view being edited, or every view. */
	private viewTargetField(el: HTMLElement): void {
		const draft = this.state?.draft;
		if (!draft || !Object.keys(draft.views).length) return;
		const view = draft.editing?.view ?? "";
		new Setting(el)
			.setName("Settings for")
			.setDesc(
				view
					? `Settings changed here are ${view}'s own, and show only in ${view}. Showing, hiding and locking are for every view.`
					: "Settings changed here are the scene's own, for every view, except where a view sets its own."
			)
			.addDropdown((d) => {
				d.addOption("", "Every view");
				for (const name of Object.keys(draft.views)) d.addOption(name, name);
				d.setValue(view).onChange((value) => this.editViewNow(value));
			});
	}

	/** In a layer's or overlay's settings, while editing a view that gives it settings of its own. */
	private ownSettingsRow(el: HTMLElement, kind: "layer" | "overlay", name: string): void {
		const draft = this.state?.draft;
		const view = draft?.editing?.view;
		if (!draft || !view || !differsInView(draft, kind, name)) return;
		const done = (): void => {
			this.changed(true);
			this.renderSelected();
			this.viewer?.refreshLayers();
		};
		new Setting(el)
			.setName(`${view}'s own settings`)
			.setDesc(`${view} shows this ${kind} with settings of its own.`)
			.addButton((b) =>
				b.setButtonText("Same as every view").onClick(() => {
					sameAsEveryView(draft, kind, name);
					done();
				})
			)
			.addButton((b) =>
				b.setButtonText("Use for every view").onClick(() => {
					useForEveryView(draft, kind, name);
					done();
				})
			);
	}


	/** A view: its name, and the layers and overlays it shows. */
	private viewFields(el: HTMLElement, name: string): void {
		const state = this.state as EditorState;
		const { draft } = state;
		el.createDiv({ cls: "lm-editor-pane-title", text: "View" });
		new Setting(el)
			.setName("Name")
			.setDesc("How the scene sidebar lists it, and the name a window's view: gives.")
			.addText((t) => {
				t.setValue(name);
				t.inputEl.addEventListener("change", () => {
					const next = t.getValue().trim();
					if (next === name) return;
					if (!renameView(draft, name, next)) {
						new Notice("A view needs a name no other view has.");
						t.setValue(name);
						return;
					}
					state.selection = { kind: "view", name: next };
					this.changed(true);
					// The fields below name the view: draw them again under its new name.
					this.renderSelected();
				});
			});
		new Setting(el)
			.setName("Show it")
			.setDesc("Shows its layers on the canvas and hides the rest, as the sidebar does; or set it from what's shown now.")
			.addButton((b) => b.setButtonText("Show it").onClick(() => this.showViewNow(name)))
			.addButton((b) =>
				b.setButtonText("Set from what's shown").onClick(() => {
					saveView(draft, name);
					this.changed(true);
					this.renderSelected();
				})
			);

		el.createDiv({ cls: "lm-editor-subheading", text: "Layers it shows" });
		if (!draft.layers.length) el.createDiv({ cls: "lm-editor-hint", text: "No layers yet. A view with none shows just the picture and its landmarks." });
		for (const layer of [...draft.layers].reverse()) {
			new Setting(el).setName(layer.name).addToggle((t) =>
				t.setValue(draft.views[name]?.includes(layer.name) ?? false).onChange((on) => {
					setViewLayer(draft, name, layer.name, on);
					this.changed(true);
				})
			);
		}

		if (!draft.overlays.length) return;
		const chooses = name in draft.viewOverlays;
		new Setting(el)
			.setName("Chooses its overlays")
			.setDesc(chooses ? "Shows the overlays below and hides the rest." : "Off, showing it leaves the overlays as they are.")
			.addToggle((t) =>
				t.setValue(chooses).onChange((on) => {
					setViewChoosesOverlays(draft, name, on);
					this.changed(true, false);
					this.renderSelected();
				})
			);
		if (!chooses) return;
		for (const overlay of draft.overlays) {
			new Setting(el).setName(overlay.name).addToggle((t) =>
				t.setValue(draft.viewOverlays[name]?.includes(overlay.name) ?? false).onChange((on) => {
					setViewOverlay(draft, name, overlay.name, on);
					this.changed(true);
				})
			);
		}
	}

	/** A tour: its name, its zoom, and its stops in order. */
	private tourFields(el: HTMLElement, index: number): void {
		const state = this.state as EditorState;
		const { draft } = state;
		const tour = draft.tours[index];
		el.createDiv({ cls: "lm-editor-pane-title", text: "Tour" });
		new Setting(el)
			.setName("Name")
			.setDesc("How the scene lists it, and the name a window's tour: gives.")
			.addText((t) => {
				t.setValue(tour.name);
				t.inputEl.addEventListener("change", () => {
					if (t.getValue().trim() === tour.name) return;
					if (!renameTour(draft, tour, t.getValue())) {
						new Notice("A tour needs a name no other tour has.");
						t.setValue(tour.name);
						return;
					}
					this.changed(true);
				});
			});
		const zoomField = (setting: Setting, value: number | null, set: (zoom: number | null) => void, placeholder: string): void => {
			setting.addText((t) => {
				t.setPlaceholder(placeholder).setValue(value === null ? "" : zoomLevelText(value));
				t.inputEl.addClass("lm-tour-zoom");
				t.onChange((text) => {
					const read = text.trim() ? readZoomLevel(text) : null;
					const valid = read === null || "value" in read;
					t.inputEl.toggleClass("lm-invalid", !valid);
					if (!valid) return;
					set(read && "value" in read ? read.value : null);
					this.changed(false, false);
				});
			});
		};
		zoomField(
			new Setting(el).setName("Zoom").setDesc("Each stop is shown at this zoom, unless it has its own. Empty keeps the zoom as it is."),
			tour.zoom,
			(zoom) => (tour.zoom = zoom),
			"Keep it"
		);

		el.createDiv({ cls: "lm-editor-subheading", text: "Stops" });
		const notes = this.canvasNotes();
		tour.stops.forEach((stop, i) => {
			const ref = findFocus(draft, notes, stopTarget(stop.landmark));
			const landmark = ref ? landmarkAt(draft, notes, ref) : null;
			const setting = new Setting(el)
				.setName(`${i + 1}. ${landmark ? landmarkName(landmark) : stop.landmark}`)
				.setDesc(landmark ? "" : "Not a landmark on this scene: the tour goes past it.");
			setting.settingEl.addClass("lm-tour-stop-row");
			zoomField(setting, stop.zoom, (zoom) => (stop.zoom = zoom), "Zoom");
			const move = (by: -1 | 1): void => {
				if (!moveStop(tour, i, by)) return;
				this.changed(true);
				this.renderSelected();
			};
			setting
				.addExtraButton((b) => b.setIcon("arrow-up").setTooltip("Earlier").setDisabled(i === 0).onClick(() => move(-1)))
				.addExtraButton((b) => b.setIcon("arrow-down").setTooltip("Later").setDisabled(i === tour.stops.length - 1).onClick(() => move(1)))
				.addExtraButton((b) =>
					b
						.setIcon("trash-2")
						.setTooltip("Take the stop out")
						.onClick(() => {
							tour.stops.splice(i, 1);
							this.changed(true);
							this.renderSelected();
						})
				);
			const words = el.createEl("textarea", { cls: "lm-tour-words", attr: { rows: "2", placeholder: "Words to show at this stop", "aria-label": `Words at stop ${i + 1}` } });
			words.value = stop.text;
			words.addEventListener("input", () => {
				stop.text = words.value.trim();
				this.changed(false, false);
			});
		});
		if (!tour.stops.length) el.createDiv({ cls: "lm-editor-hint", text: "No stops yet. Add landmarks in the order to visit them." });

		const choices: Array<{ name: string; label: string }> = [];
		draft.landmarks.forEach((l) => {
			const name = stopName(l);
			if (name) choices.push({ name, label: landmarkName(l) });
		});
		state.notes.forEach((n) => {
			if (!n.removed) choices.push({ name: stopName(n.landmark, n.landmark.note), label: `${landmarkName(n.landmark)} (note)` });
		});
		new Setting(el)
			.setName("Add a stop")
			.setDesc(choices.length ? "Landmarks without a label or an id can't be stops: name them first." : "Add landmarks with labels first.")
			.addDropdown((d) => {
				d.addOption("", "Choose a landmark…");
				choices.forEach((c, n) => {
					d.addOption(String(n), c.label);
				});
				d.onChange((value) => {
					const choice = choices[Number(value)];
					if (value === "" || !choice) return;
					tour.stops.push(newStop(choice.name));
					this.changed(true);
					this.renderSelected();
				});
			});
	}

	/** The scene's own look, over the vault's from Settings. */
	private lookFields(el: HTMLElement): void {
		const state = this.state as EditorState;
		const { draft } = state;
		new Setting(el)
			.setName("Look")
			.setHeading()
			.setDesc("How this scene's landmarks look. What's left as the vault's follows Settings, so changing it there changes this scene too.");
		const look = draft.look ? { ...draft.look } : blankLook();
		const landmarksEl = el.createDiv();
		new Setting(el)
			.setName("Box")
			.setHeading()
			.setDesc("The box this scene shows in: its border, a line or a picture, corners, shadow, matte and background. What's left as the vault's follows Settings.");
		const boxEl = el.createDiv();
		const draw = (): void => {
			for (const [part, partEl] of [["landmarks", landmarksEl], ["box", boxEl]] as const) {
				partEl.empty();
				drawLookRows(
					partEl,
					lookRows(
						{
							app: this.app,
							look,
							under: this.host.data.look,
							fonts: () => this.host.fontFamilies(),
							changed: (redraw) => {
								draft.look = isBlankLook(look) ? null : { ...look };
								this.changed(false, false);
								if (redraw) draw();
							},
						},
						part
					)
				);
			}
		};
		draw();
	}

	/** The scene's scale, set by calibrating or typed, and the unit it's measured in. */
	private measuringFields(el: HTMLElement): void {
		const state = this.state as EditorState;
		const { draft } = state;
		const { units } = measuring();
		new Setting(el).setName("Measuring").setHeading();

		const describe = (): string => {
			const cal = draft.calibrated;
			if (draft.scale && cal) {
				return `Calibrated from a line ${Math.round(Math.hypot(cal.to.x - cal.from.x, cal.to.y - cal.from.y))} pixels long that is ${cal.amount} ${cal.unit}, shown dotted on the canvas.`;
			}
			if (draft.scale) return "How many picture pixels make how much of a unit. Calibrate to work it out from something you know.";
			return "Without a scale, measuring is in pixels. Calibrate: draw a line along something you know the length of.";
		};
		const scale = new Setting(el).setName("Scale").setDesc(describe());
		scale.addText((t) => {
			t.setPlaceholder("70 px = 5 ft").setValue(draft.scale ? scaleText(draft.scale) : "");
			t.onChange((value) => {
				const text = value.trim();
				const read = text ? readScale(text) : null;
				t.inputEl.toggleClass("lm-invalid", read !== null && "problem" in read);
				if (read && "problem" in read) return;
				draft.scale = read ? read.value : null;
				// A scale typed by hand isn't the one the line gave anymore.
				if (!draft.scale || !draft.calibrated || scaleText(scaleFrom(draft.calibrated)) !== scaleText(draft.scale)) draft.calibrated = null;
				scale.setDesc(describe());
				this.changed(false, false);
			});
		});
		scale.addButton((b) =>
			b.setButtonText("Calibrate…").onClick(() => {
				this.viewer?.calibrate(
					(from, to) => void this.calibrateFrom(from, to),
					() => this.setTool(this.tool)
				);
				this.toolHintEl.setText("Click both ends of something you know the length of. Esc stops.");
			})
		);

		const from = draft.scale ? units.find(draft.scale.unit) : null;
		const family = from ? units.family(from) : [];
		new Setting(el)
			.setName("Show in")
			.setDesc(
				!draft.scale
					? "Set a scale first."
					: family.length
						? "The unit measurements are shown in."
						: `${draft.scale.unit} isn't a unit this vault knows, so measurements are shown in it as written. Add it in Settings to convert it.`
			)
			.addDropdown((d) => {
				const options: Record<string, string> = { "": draft.scale ? `As the scale (${draft.scale.unit})` : "As the scale" };
				for (const unit of family) {
					if (unit === from) continue;
					options[unit.def.symbol || unit.def.name] = unit.def.symbol ? `${unit.def.name} (${unit.def.symbol})` : unit.def.name;
				}
				// The scene's units, as written: the scale's own unit is "as the scale".
				const shown = units.find(draft.units);
				const current = !draft.units || (shown && shown === from) ? "" : draft.units;
				if (current && !(current in options) && !family.some((u) => u === shown)) options[current] = `${current} (not available)`;
				d.addOptions(options);
				d.setValue(shown && shown !== from && family.includes(shown) ? shown.def.symbol || shown.def.name : current);
				d.setDisabled(!draft.scale || !family.length);
				d.onChange((value) => {
					draft.units = value;
					this.changed(true, false);
				});
			});
	}

	/**
	 * The scene's travel modes: those in Settings, each on or off for this scene, with
	 * a speed of its own if this scene needs one (horses on rough ground). Modes the
	 * scene names that Settings doesn't have are listed, to remove or to add in Settings.
	 */
	private travelFields(el: HTMLElement): void {
		const state = this.state as EditorState;
		const { draft } = state;
		const { modes, units, timeUnits } = measuring();
		new Setting(el)
			.setName("Travel")
			.setHeading()
			.setDesc(
				draft.scale
					? "How long measured lines and paths take, for each way of traveling this scene uses. Modes are defined in Settings."
					: "Travel times need a scale. Modes are defined in Settings."
			);
		const items = (): Array<{ name: string; speed: string }> => draft.travel.map(readTravelItem);
		const write = (list: Array<{ name: string; speed: string }>): void => {
			draft.travel = list.map((i) => (i.speed ? `${i.name}: ${i.speed}` : i.name));
			this.changed(false, false);
		};
		for (const mode of modes) {
			const index = (): number => items().findIndex((i) => i.name.toLowerCase() === mode.name.toLowerCase());
			const on = index() >= 0;
			const row = new Setting(el)
				.setName(`${mode.icon ? `${mode.icon} ` : ""}${mode.name}`)
				.setDesc(`${mode.speed}${mode.hoursPerDay ? `, ${mode.hoursPerDay} h a day` : ""}.`);
			row.addText((t) => {
				t.setPlaceholder(mode.speed).setValue(on ? items()[index()].speed : "");
				t.setDisabled(!on);
				t.inputEl.setAttribute("aria-label", `${mode.name}'s speed in this scene`);
				t.onChange((value) => {
					const text = value.trim();
					const read = text ? readSpeed(text, units, timeUnitsFor(timeUnits, mode.hoursPerDay)) : null;
					t.inputEl.toggleClass("lm-invalid", read !== null && "problem" in read);
					if (read && "problem" in read) return;
					const list = items();
					const i = index();
					if (i < 0) return;
					list[i] = { name: list[i].name, speed: text };
					write(list);
				});
			});
			row.addToggle((toggle) =>
				toggle.setValue(on).onChange((value) => {
					const list = items();
					const i = index();
					if (value && i < 0) list.push({ name: mode.name, speed: "" });
					if (!value && i >= 0) list.splice(i, 1);
					write(list);
					this.renderSelected();
				})
			);
		}
		for (const item of items()) {
			if (modes.some((m) => m.name.toLowerCase() === item.name.toLowerCase())) continue;
			new Setting(el)
				.setName(item.name)
				.setDesc("This scene uses it, but it isn't a travel mode in Settings. Add it there, or remove it here.")
				.addExtraButton((b) =>
					b
						.setIcon("x")
						.setTooltip("Remove")
						.onClick(() => {
							write(items().filter((i) => i.name !== item.name));
							this.renderSelected();
						})
				);
		}
	}

	/** The line drawn to calibrate from: its real length asked, and the scale worked out. */
	private async calibrateFrom(from: Point, to: Point): Promise<void> {
		this.setTool(this.tool);
		const length = await askLength(this.app, measuring().units, from, to);
		const state = this.state;
		if (!length || !state) return;
		state.draft.calibrated = { from, to, amount: length.amount, unit: length.unit };
		state.draft.scale = scaleFrom(state.draft.calibrated);
		if (state.draft.units && state.draft.units !== length.unit) {
			const shown = measuring().units.find(state.draft.units);
			const now = measuring().units.find(length.unit);
			if (!shown || !now || shown.root !== now.root) state.draft.units = "";
		}
		this.changed(true, false);
		this.select({ kind: "scene" });
	}

	private layerFields(el: HTMLElement, index: number): void {
		const state = this.state as EditorState;
		const { draft } = state;
		const layer = draft.layers[index];
		el.createDiv({ cls: "lm-editor-pane-title", text: "Layer settings" });

		new Setting(el)
			.setName("Name")
			.setDesc("Views and landmarks name the layer: renaming it renames it there too.")
			.addText((t) => {
				t.setValue(layer.name);
				t.inputEl.addEventListener("change", () => {
					if (t.getValue().trim() === layer.name) return;
					const old = layer.name;
					if (renameLayer(draft, index, t.getValue())) {
						renameInBase(draft, "layer", old, layer.name);
						this.changed(true);
					} else {
						new Notice("A layer needs a name no other layer has.");
						t.setValue(layer.name);
					}
				});
			});

		this.viewTargetField(el);
		this.ownSettingsRow(el, "layer", layer.name);
		if (layer.locked) {
			el.createDiv({ cls: "lm-editor-hint", text: "Locked: it stays in place, and so do its landmarks. Unlock it below to change it." });
		}
		const fixed = lockedFields(el, layer.locked);
		if (layer.content.kind === "image" || layer.content.kind === "drawing") {
			const content = layer.content;
			new Setting(fixed)
				.setName(content.kind === "drawing" ? "Drawing" : "Picture")
				.setDesc(
					"A file in the vault, by name or path."
				)
				.addText((t) => {
					t.setValue(content.file);
					t.inputEl.addEventListener("change", () => {
						const value = t.getValue().trim();
						if (!value || value === content.file) return;
						content.file = value;
						this.changed();
					});
				});
			if (content.kind === "image") {
				new Setting(fixed)
					.setName("On top")
					.setDesc("Drawn over areas and paths, under the pins: for a border, a mount or a printed map's edge, a picture with see-through parts.")
					.addToggle((t) =>
						t.setValue(content.onTop === true).onChange((on) => {
							content.onTop = on || undefined;
							this.changed(false, false);
						})
					);
				new Setting(fixed)
					.setName("Stretch over the picture")
					.setDesc("Covers the whole picture, whatever the file's own size.")
					.addToggle((t) =>
						t.setValue(content.stretched === true).onChange((on) => {
							content.stretched = on || undefined;
							if (on) {
								layer.at = { x: 0, y: 0 };
								layer.size = null;
							}
							this.changed(false, false);
						})
					);
			}
		}
		if (layer.content.kind === "drawing") {
			drawingFields(el, {
				app: this.app,
				layer,
				drawing: this.drawingOf(layer),
				picked: this.pickedShape,
				style: this.drawStyle,
				text: this.drawText,
				changed: (step, redraw) => {
					if (step) this.changed(false, false);
					this.viewer?.refreshLayers();
					if (redraw) this.renderSelected();
				},
				deletePicked: () => this.deletePickedShape(),
				draw: () => this.setSketchTool("freehand"),
				recent: this.host.data.recentColors,
				usedColor: (color) => {
					this.host.data.recentColors = withRecentColor(this.host.data.recentColors, color);
					void this.host.save();
				},
			});
		}

		const content = layer.content;
		if (content.kind === "fog") {
			fixed.createDiv({
				cls: "lm-editor-hint",
				text: "Fog covers the layers under it and the landmarks in it, until they're cleared: from the scene itself, with the toolbar's fog button. A view that hides this layer sees everything, for the one running the game. Here it shows faintly, so you can work under it.",
			});
			const color = new Setting(fixed).setName("Color").setDesc("Near black, unless you choose.");
			addColorSwatch(color, {
				app: this.app,
				title: "Fog color",
				value: content.color,
				unset: FOG_COLOR,
				pick: (value) => {
					content.color = value;
					this.changed(false, false);
				},
			});
			new Setting(fixed)
				.setName("Soft edges")
				.setDesc("How far the fog fades at its edges, in picture pixels. 0 for sharp edges.")
				.addSlider((sl) =>
					sl
						.setLimits(0, 120, 4)
						.setValue(content.soft)
						.onChange((value) => {
							content.soft = value;
							this.changed(false, false);
						})
				);
			new Setting(fixed)
				.setName("Cleared areas")
				.setDesc("Area landmarks cleared, by name, one to a line.")
				.addTextArea((t) => {
					t.setValue(content.cleared.join("\n"));
					t.inputEl.rows = Math.max(2, Math.min(8, content.cleared.length + 1));
					t.inputEl.addEventListener("change", () => {
						content.cleared = t
							.getValue()
							.split("\n")
							.map((line) => line.trim())
							.filter(Boolean);
						this.changed(false, false);
					});
				});
			if (content.file) fixed.createDiv({ cls: "lm-editor-hint", text: `Brushed ground is kept in ${content.file}.` });
		}
		if (content.kind === "grid") {
			const target: GridTarget = {
				grid: content.grid,
				style: content.style,
				get opacity() {
					return layer.opacity;
				},
				set opacity(value: number) {
					layer.opacity = value;
				},
			};
			gridFields(fixed, target, {
				app: this.app,
				offset: true,
				changed: (redraw) => {
					this.changed(false, true);
					if (redraw) this.renderSelected();
				},
			});
			fixed.createDiv({
				cls: "lm-editor-hint",
				text: content.grid.unit
					? "To match a grid printed on the picture, drag the first handle onto one of its corners, and the second to the next one along: this grid's size stays, and the scene's scale is set from it."
					: "To match a grid printed on the picture, drag the first handle onto one of its corners, and the second to the next one along: the size follows.",
			});
			new Setting(el)
				.setName("Save as a preset")
				.setDesc("Keep this grid's cells and style, to add to other scenes.")
				.addButton((b) =>
					b.setButtonText("Save…").onClick(() => {
						const start = presetFrom(layer, layer.name === "Grid" ? "" : layer.name);
						const { data } = this.host;
						new GridPresetModal(
							this.app,
							null,
							data.gridPresets,
							(preset) => {
								data.gridPresets.push(preset);
								void this.host.save().then(() => new Notice(`Saved the grid preset ${preset.name}.`));
							},
							start
						).open();
					})
				);
		} else {
			new Setting(fixed)
				.setName("Opacity")
				.addSlider((s) =>
					s
						.setLimits(0, 1, 0.05)
						.setValue(layer.opacity)
						.onChange((value) => {
							layer.opacity = value;
							this.changed(false, false);
						})
				);
		}
		zoomField(el, "layer", layer.zoom, (range) => {
			layer.zoom = range;
			this.changed(true, false);
		});
		new Setting(el)
			.setName("Hidden")
			.setDesc("Hidden until shown, or until a view shows it.")
			.addToggle((t) =>
				t.setValue(layer.hidden).onChange((value) => {
					layer.hidden = value;
					this.changed(true);
				})
			);
		new Setting(el)
			.setName("Locked")
			.setDesc("Keeps it in place: its picture or grid, and its landmarks, can't be moved, changed or deleted by accident. It can still be shown and hidden.")
			.addToggle((t) =>
				t.setValue(layer.locked).onChange((value) => {
					layer.locked = value;
					this.changed(true);
					this.renderSelected();
				})
			);
	}

	private landmarkFields(el: HTMLElement, index: number): void {
		const state = this.state as EditorState;
		const { draft } = state;
		const landmark = draft.landmarks[index];
		el.createDiv({ cls: "lm-editor-pane-title", text: "Landmark settings" });

		new Setting(el)
			.setName("Label")
			.setDesc("Shown beside it, and the answer in study mode.")
			.addText((t) =>
				t.setValue(landmark.label).onChange((value) => {
					landmark.label = value.trim();
					this.changed();
				})
			);
		new Setting(el)
			.setName("Also known as")
			.setDesc("Other names study mode counts as right, separated by commas.")
			.addText((t) =>
				t.setValue(landmark.aliases.join(", ")).onChange((value) => {
					landmark.aliases = value.split(",").map((a) => a.trim()).filter(Boolean);
					this.changed(false, false);
				})
			);
		new Setting(el)
			.setName("Link")
			.setDesc("A note, such as [[Port Halloway]], or a web address.")
			.addText((t) =>
				t.setValue(landmark.link).onChange((value) => {
					landmark.link = value.trim();
					this.changed(false, false);
				})
			);

		this.placeFields(el, landmark);
		this.copyLinkField(el, () => {
			if (!landmark.id) {
				landmark.id = freeLandmarkId(draft, landmark.label || landmarkName(landmark));
				this.changed(false, false);
			}
			return { landmark: landmark.id, landmarkNote: "" };
		});

		new Setting(el)
			.setName("Make it a note")
			.setDesc(
				"A note of its own, beside the scene's note, placed here by its properties: its label becomes " +
					"the note's name, and its link goes in the note. Created when you save."
			)
			.addButton((b) => b.setButtonText("Make it a note").onClick(() => this.makeItANote(index)));
	}

	/**
	 * Copy link: a link that opens the scene's tab on the landmark. What it needs, an id
	 * for a block landmark or for a scene past the note's first, is given in the draft.
	 */
	private copyLinkField(el: HTMLElement, named: () => { landmark: string; landmarkNote: string }): void {
		new Setting(el)
			.setName("Link to it")
			.setDesc("A link that opens this scene on the landmark, zoomed in, from any note or outside Obsidian.")
			.addButton((b) =>
				b.setButtonText("Copy link").onClick(() => {
					const state = this.state as EditorState;
					const { draft, target } = state;
					const asked = named();
					if (!this.host.noteIndex.isFirstScene(target.file.path, target.index) && !draft.id) {
						draft.id = sceneIdFor(target.index, []);
						this.changed(false, false);
					}
					const link = { sceneNote: target.file.path, scene: draft.id, ...asked };
					void navigator.clipboard.writeText(landmarkLinkUrl(this.app.vault.getName(), link)).then(() => {
						new Notice(this.isDirty ? "Link copied. Save the scene for it to find the landmark." : "Link copied.");
					});
				})
			);
	}

	/** A note landmark: the note's own name and aliases, and its landmark- properties. */
	private noteFields(el: HTMLElement, index: number): void {
		const state = this.state as EditorState;
		const draft = state.notes[index];
		const { landmark } = draft;
		el.createDiv({ cls: "lm-editor-pane-title", text: "Note landmark settings" });

		const file = draft.created ? null : this.app.vault.getFileByPath(landmark.note);
		const note = new Setting(el).setName("Note").setDesc(draft.created ? "A new note, created when you save." : landmark.note);
		if (file) note.addExtraButton((b) => b.setIcon("file-text").setTooltip("Open the note").onClick(() => this.host.openNote(file)));

		new Setting(el)
			.setName(draft.created ? "Name" : "Label")
			.setDesc(
				draft.created
					? "The new note's name, and the landmark's label."
					: "Shown beside it, and the answer in study mode. Unset, it's the note's name."
			)
			.addText((t) => {
				const basename = file?.basename ?? "";
				t.setPlaceholder(basename).setValue(draft.created || landmark.label !== basename ? landmark.label : "");
				t.onChange((value) => {
					landmark.label = value.trim() || basename || "Landmark";
					this.changed();
				});
			});
		new Setting(el)
			.setName("Also known as")
			.setDesc("The note's aliases: other names study mode counts as right, separated by commas.")
			.addText((t) =>
				t.setValue(landmark.aliases.join(", ")).onChange((value) => {
					landmark.aliases = value.split(",").map((a) => a.trim()).filter(Boolean);
					this.changed(false, false);
				})
			);

		this.placeFields(el, landmark);
		if (!draft.created) this.copyLinkField(el, () => ({ landmark: "", landmarkNote: landmark.note }));

		new Setting(el)
			.setName("Take it off the scene")
			.setDesc("Saving removes its landmark- properties. The note itself stays, with everything else in it.")
			.addButton((b) =>
				b
					.setButtonText("Take it off")
					.setDisabled(layerLocked(state.draft, landmark.layer))
					.onClick(() => this.deleteLandmark({ kind: "note", index }))
			);
	}

	/** Icon, layer and place: the same for a block landmark and a note. */
	private placeFields(el: HTMLElement, landmark: BlockLandmark): void {
		const { draft } = this.state as EditorState;
		const icon = new Setting(el).setName("Icon").setDesc("Such as lucide:anchor, or an emoji.");
		let iconInput: TextComponent | null = null;
		icon.addText((t) => {
			iconInput = t;
			t.setPlaceholder("lucide:map-pin").setValue(landmark.icon ? iconText(landmark.icon) : "");
			t.onChange((value) => {
				const text = value.trim();
				const read = text ? readIcon(text) : null;
				const valid = read === null || "value" in read;
				t.inputEl.toggleClass("lm-invalid", !valid);
				icon.setDesc(valid ? "Such as lucide:anchor, or an emoji." : read && "problem" in read ? `This ${read.problem}` : "");
				if (!valid) return;
				landmark.icon = read && "value" in read ? read.value : null;
				this.changed(false, false);
			});
		});
		icon.addExtraButton((b) =>
			b
				.setIcon("smile-plus")
				.setTooltip("Choose an icon")
				.onClick(() =>
					this.host.pickIcon(landmark.icon, (picked) => {
						iconInput?.setValue(iconText(picked));
						iconInput?.inputEl.removeClass("lm-invalid");
						icon.setDesc("Such as lucide:anchor, or an emoji.");
						landmark.icon = picked;
						this.changed(false, false);
					})
				)
		);

		new Setting(el)
			.setName("Review")
			.setDesc("For comments pinned to the picture: open until they're dealt with. Its number shows on its pin.")
			.addText((t) =>
				t
					.setPlaceholder("No.")
					.setValue(landmark.number)
					.onChange((value) => {
						landmark.number = value.trim();
						this.changed(false, false);
					})
					.inputEl.addClass("lm-review-number")
			)
			.addDropdown((d) =>
				d
					.addOptions({ "": "Not in a review", open: "Open", resolved: "Resolved" })
					.setValue(landmark.status ?? "")
					.onChange((value) => {
						landmark.status = value === "open" || value === "resolved" ? value : null;
						this.changed(false, false);
					})
			);

		const locked = layerLocked(draft, landmark.layer);
		if (locked) el.createDiv({ cls: "lm-editor-hint", text: `On ${landmark.layer}, which is locked: it can't be moved, reshaped or taken off until the layer is unlocked.` });
		new Setting(lockedFields(el, locked))
			.setName("Layer")
			.setDesc("Shown and hidden with its layer.")
			.addDropdown((d) => {
				d.addOption("", "On the picture");
				for (const layer of draft.layers) d.addOption(layer.name, layer.name);
				d.setValue(landmark.layer).onChange((value) => {
					landmark.layer = value;
					this.changed(true);
				});
			});

		const { shape } = landmark;
		const { units, decimals } = measuring();
		const measured = shape.kind === "point" ? [] : figures(shape.kind, shape.points, sceneRuler(draft, units), decimals);
		const notes = (this.state as EditorState).notes.map((n) => n.landmark);
		const terrain = shape.kind === "path" ? routeTerrain(shape.points, terrainRegions([...draft.landmarks, ...notes])) : [];
		const through = hasTerrain(terrain) ? ` Through ${terrainText(terrain, measuring().terrains, sceneRuler(draft, units), decimals)}.` : "";
		const travel = shape.kind === "path" ? travelText(travelTimes(pathLength(shape.points), draft, measuring(), terrain)) : "";
		new Setting(el)
			.setName("Place")
			.setDesc(
				shape.kind === "point"
					? `A point at ${Math.round(shape.at.x)}, ${Math.round(shape.at.y)}.`
					: `${shape.kind === "area" ? "An area" : "A path"} through ${shape.points.length} points. ${figuresText(shape.kind === "path" ? measured.slice(0, 1) : measured)}.${through}${travel ? ` ${travel}.` : ""}`
			);
		if (shape.kind !== "point") this.terrainFields(el, landmark);
		zoomField(el, "landmark", landmark.zoom, (range) => {
			landmark.zoom = range;
			this.changed(true, false);
		});
		new Setting(el)
			.setName("Color")
			.setDesc(
				landmark.color
					? `Its own: ${colorName(landmark.color)}, for its pin${landmark.shape.kind === "point" ? "" : " and outline"}.`
					: `The scene's color, from its look. Pick one to make this landmark stand out.`
			)
			.then((setting) =>
				addColorSwatch(setting, {
					app: this.app,
					title: "Landmark color",
					value: landmark.color,
					unset: (this.state as EditorState).draft.look?.color || this.host.data.look.color || "var(--interactive-accent)",
					pick: (value) => {
						landmark.color = value;
						this.changed(false, false);
						this.renderSelected();
					},
				})
			)
			.addExtraButton((b) =>
				b
					.setIcon("rotate-ccw")
					.setTooltip("Back to the scene's color")
					.setDisabled(!landmark.color)
					.onClick(() => {
						landmark.color = "";
						this.changed(true, false);
						this.renderSelected();
					})
			);
		// Only what has a pin: a point, or an area or path with an icon.
		if (landmark.shape.kind === "point" || landmark.icon) {
			const draft = (this.state as EditorState).draft;
			const scenes = PIN_NAMES[draft.look?.pin ?? this.host.data.look.pin ?? "medium"];
			new Setting(el)
				.setName("Pin size")
				.setDesc("Its pin and icon. Make the capital bigger than the villages, or a minor note smaller.")
				.addDropdown((d) => {
					d.addOption("", `Scene's (${scenes})`);
					for (const size of PIN_SIZES) d.addOption(size, PIN_NAMES[size]);
					d.setValue(landmark.size ?? "").onChange((value) => {
						landmark.size = (value || null) as PinSize | null;
						this.changed(true, false);
					});
				});
		}
		if (landmark.label) this.labelFields(el, landmark);
	}

	/** A landmark's own label settings, each over the scene's look: when it shows, where, and how it looks. */
	private labelFields(el: HTMLElement, landmark: BlockLandmark): void {
		const draft = (this.state as EditorState).draft;
		new Setting(el).setName("Label").setHeading().setDesc("This landmark's label. What's left as the scene's follows the scene's look.");
		const rowsEl = el.createDiv();
		// The look's label fields, over the scene's merged look; written back as the landmark's own.
		const look: Look = { ...blankLook(), ...(landmark.labelLook ?? {}) };
		const draw = (): void => {
			rowsEl.empty();
			drawLookRows(
				rowsEl,
				lookRows(
					{
						app: this.app,
						look,
						under: mergeLooks(this.host.data.look, draft.look),
						underName: "scene's",
						fonts: () => this.host.fontFamilies(),
						changed: (redraw) => {
							const own = blankLabelLook();
							for (const key of Object.keys(own) as Array<keyof LabelLook>) (own as Record<string, unknown>)[key] = look[key];
							landmark.labelLook = isBlankLabelLook(own) ? null : own;
							this.changed(false, false);
							if (redraw) draw();
						},
					},
					"label"
				)
			);
		};
		draw();
	}

	/** An area's or a path's terrain, and a road's width. */
	private terrainFields(el: HTMLElement, landmark: BlockLandmark): void {
		const { terrains } = measuring();
		const path = landmark.shape.kind === "path";
		const known = findTerrain(terrains, landmark.terrain);
		new Setting(el)
			.setName("Terrain")
			.setDesc(
				path
					? "A path with a terrain is a road: travel along it goes at the terrain's cost. Terrains are set in Settings."
					: "Travel through it goes at the terrain's cost. Where areas overlap, the smallest counts. Terrains are set in Settings."
			)
			.addDropdown((d) => {
				d.addOption("", "None");
				for (const t of terrains) d.addOption(t.name, `${t.name} (${costText(t.cost)})`);
				if (landmark.terrain && !known) d.addOption(landmark.terrain, `${landmark.terrain} (not in Settings)`);
				d.setValue(known?.name ?? landmark.terrain).onChange((value) => {
					landmark.terrain = value;
					if (!value) landmark.width = null;
					this.changed(false, false);
					this.renderSelected();
				});
			});
		if (!path || !landmark.terrain) return;
		const { units, decimals } = measuring();
		const ruler = sceneRuler((this.state as EditorState).draft, units);
		const widthDesc = (w: number): string =>
			`How wide the road is, in picture pixels${ruler.scaled ? `: ${lengthText(w, ruler, decimals)} across` : ""}. Routes within it travel on the road. Empty for ${DEFAULT_ROAD_WIDTH} px.`;
		const width = new Setting(el).setName("Road width").setDesc(widthDesc(landmark.width ?? DEFAULT_ROAD_WIDTH));
		width.addText((t) => {
			t.inputEl.type = "number";
			t.inputEl.min = "1";
			t.setPlaceholder(String(DEFAULT_ROAD_WIDTH))
				.setValue(landmark.width ? String(landmark.width) : "")
				.onChange((value) => {
					const n = Number(value);
					landmark.width = value.trim() && n > 0 ? n : null;
					width.setDesc(widthDesc(landmark.width ?? DEFAULT_ROAD_WIDTH));
					this.changed(false, false);
				});
		});
	}

	/** The picture's real size, read from the file. Null when it can't be found or read. */
	private pictureSize(): Promise<{ width: number; height: number } | null> {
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
	private renderCanvas(): void {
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
					sketch: this.sketchHost(),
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
