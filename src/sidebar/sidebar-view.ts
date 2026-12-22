/**
 * The scene sidebar: the Landmarks section of the Anvil sidebar, the panel the Anvil
 * plugins share (src/kit/sidebar.ts). It works with the scene in the active note (or
 * the scene tab) while reading: its view, its layers and grids, measuring, and finding
 * a landmark. See DESIGN.md, "The scene sidebar".
 *
 * Changes are written straight to the note, as small edits: the block is read fresh,
 * changed and written back, and the last few can be undone from here. A block with
 * parts that can't be read is left alone.
 *
 * Built as parts, each drawing itself from a context.
 */

import { angleField } from "../angle-field";
import { App, Component, ItemView, MarkdownView, Notice, Setting, TFile, WorkspaceLeaf, debounce, setIcon } from "obsidian";
import { ANVIL_SIDEBAR_VIEW_TYPE, SIDEBAR_ORDER, SidebarSection as PanelSection } from "../kit/sidebar";
import { processNote } from "../kit/notes";
import { findSceneFences } from "../scene/fences";
import { firstSceneIndex } from "../scene/scene-link";
import { readSceneBlock } from "../scene/read";
import { clearViewSettings, settingsForEveryView, viewChanges, viewed } from "../scene/view-settings";
import { BlockLandmark, Layer, Overlay, Scene } from "../scene/types";
import { DEFAULT_OVERLAY_WIDTH, DEFAULT_SCALE_BAR_WIDTH } from "../overlays";
import { gridText } from "../scene/write";
import { NoteLandmarkIndex } from "../view/note-index";
import { SCENE_VIEW_TYPE, SceneView } from "../view/scene-view";
import { hidesResolved, setHideResolved, viewersOf } from "../view/viewer-shared";
import { STATUS_NAMES, reviewCount, reviewText } from "../review";
import { LandmarkRef } from "../view/landmarks";
import { MeasureKind } from "../measure/measure";
import { STUDY_MODES } from "../study/study";
import { missingText, takeTour } from "../tour/tour";
import { FOG_COLOR, fogText } from "../fog/fog";
import { addColorSwatch } from "../color-field";
import { NoteLandmark } from "../scene/note-landmark";
import { layerIcon, landmarkName, shapeIcon } from "../editor/draft";
import { currentText } from "../editor/save";
import { GridPreset, freeLayerName, presetLayer } from "../grid-presets";
import { presetMenu } from "../grid-modals";
import { GridTarget, gridFields } from "../grid-fields";
import { zoomField } from "../zoom-field";
import { Change, changeScene, copyLayers, revertToDefault, showView, undoChange } from "./changes";
import { deleteView, freeViewName, saveView, shownView } from "../scene/views";
import { lockedFields } from "../locked-fields";
import { plural } from "../kit/text";

/** The scene sidebar's own view, before it moved into the Anvil sidebar: kept so a saved workspace still opens. */
export const SIDEBAR_VIEW_TYPE = "anvil-landmarks-sidebar";

/** The Landmarks section's id in the Anvil sidebar. */
export const SCENE_SECTION_ID = "anvil-landmarks.scene";

/** How many changes can be undone from the sidebar. */
const UNDO_LIMIT = 20;

/** What the sidebar needs from the plugin. */
export interface SidebarPlugin {
	app: App;
	noteIndex: NoteLandmarkIndex;
	data: { gridPresets: GridPreset[] };
	/** Opens the scene editor on a scene; null on mobile. */
	editScene: ((file: TFile, index: number) => void) | null;
	openInTab(file: TFile, index: number): Promise<void>;
}

/** Everything a section draws from. */
export interface SectionContext {
	app: App;
	file: TFile;
	index: number;
	scene: Scene;
	/** The note landmarks on this scene. */
	notes: NoteLandmark[];
	/**
	 * Writes a change to the scene into the note, as one step to undo. While a view is
	 * shown, settings changed are that view's own, unless `allViews` (or the panel is set
	 * to change every view).
	 */
	change(label: string, edit: (scene: Scene) => void, allViews?: boolean): Promise<void>;
	/** The scene as written, without the shown view's settings over it. */
	written: Scene;
	/** The view shown, whose own settings changes go to; "" when none is, or when changing every view. */
	view: string;
	/** The view shown, whether or not changes go to it; "" for none. */
	shown: string;
	/** Changes go to every view, even while a view is shown. */
	allViews: boolean;
	setAllViews(on: boolean): void;
	/** The changes that can be undone, newest last. */
	undoable: Change[];
	undo(): Promise<void>;
	presets: GridPreset[];
	/** Which layers have their settings open, by name, kept across redraws. */
	open: Set<string>;
	/** Text typed in the landmark search, kept across redraws. */
	search: { text: string };
	redraw(): void;
}

/** A part of the sidebar: a heading, and what it draws under it. */
export interface SidebarSection {
	id: string;
	heading: string;
	draw(el: HTMLElement, context: SectionContext): void;
}

/** The Landmarks section's body: follows the scene in front, and draws its parts. */
export class ScenePanel extends Component {
	/** The scene followed: its note and block. */
	private file: TFile | null = null;
	private index = 0;
	private scene: Scene | null = null;
	/** The scene as written, without the shown view's settings over it. */
	private written: Scene | null = null;
	/** Changes go to every view, even while a view is shown. */
	private allViews = false;
	/** The block's text when last read, to tell our own writes from other changes. */
	private source = "";
	private problem = "";
	private undoable: Change[] = [];
	private openLayers = new Set<string>();
	private search = { text: "" };
	private writing = Promise.resolve();

	private readonly app: App;

	constructor(
		private contentEl: HTMLElement,
		private plugin: SidebarPlugin,
		private sections: SidebarSection[],
		/** Called after each drawing, as whether there's a scene to show may have changed. */
		private drawn: () => void
	) {
		super();
		this.app = plugin.app;
	}

	/** Whether the note in front has a scene to show, or one with a problem to say. */
	hasScene(): boolean {
		return this.scene !== null || this.problem !== "";
	}

	onload(): void {
		this.contentEl.addClass("anvil-landmarks", "lm-sidebar");
		const reread = debounce(() => void this.read(), 300, true);
		this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => this.follow(leaf)));
		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (file === this.file) reread();
			})
		);
		this.registerEvent(
			this.app.workspace.on("editor-change", (_editor, info) => {
				if (info.file === this.file) reread();
			})
		);
		this.registerEvent(
			this.app.vault.on("delete", (file) => {
				if (file === this.file) this.show(null, 0);
			})
		);
		this.plugin.noteIndex.onChange((scenes) => {
			if (this.file && scenes.has(this.file.path)) this.draw();
		}, this);
		this.follow(this.app.workspace.getMostRecentLeaf());
		void this.read();
	}

	/**
	 * Follows the note or scene tab made active in the main area; tabs in the sidebars
	 * leave the scene shown, and anything else (a canvas, an empty tab) shows none.
	 */
	follow(leaf: WorkspaceLeaf | null): void {
		if (!leaf) return;
		const root = leaf.getRoot();
		if (root === this.app.workspace.leftSplit || root === this.app.workspace.rightSplit) return;
		const view = leaf.view;
		if (view instanceof SceneView && view.getViewType() === SCENE_VIEW_TYPE) {
			const { note, index } = view.shows();
			const file = this.app.vault.getFileByPath(note);
			if (file) this.show(file, index);
		} else if (view instanceof MarkdownView && view.file) {
			// -1: the note's first scene, which a window block can come before.
			if (view.file !== this.file) this.show(view.file, -1);
		} else this.show(null, 0);
	}

	/** Shows a scene asked for by name, such as the one whose toolbar button opened the sidebar. */
	showScene(file: TFile, index: number): void {
		this.show(file, index);
	}

	private show(file: TFile | null, index: number): void {
		if (file === this.file && index === this.index) return;
		this.file = file;
		this.index = index;
		this.openLayers.clear();
		this.search.text = "";
		void this.read();
	}

	/** The note's text, with typing not yet saved; from the file while a tab just opened is still empty. */
	private async noteText(file: TFile): Promise<string> {
		const text = await currentText(this.app, file);
		return text.trim() ? text : this.app.vault.read(file);
	}

	/** Reads the scene afresh from the note, and draws it. */
	private async read(): Promise<void> {
		const file = this.file;
		this.scene = null;
		this.problem = "";
		if (!file) return this.draw();
		const text = await this.noteText(file);
		if (file !== this.file) return;
		const fences = findSceneFences(text);
		if (!fences.length) {
			this.source = "";
			return this.draw();
		}
		if (this.index < 0 || this.index >= fences.length) this.index = firstSceneIndex(text);
		const fence = fences[this.index];
		const { block, problems } = readSceneBlock(fence.source);
		const unchanged = fence.source === this.source;
		this.source = fence.source;
		if (block?.kind !== "scene") this.problem = "This block shows another note's scene: open that note to work with it.";
		else {
			this.written = block;
			this.scene = this.allViews ? block : viewed(block);
		}
		if (problems.length && block?.kind === "scene") this.problem = "The scene has parts that can't be read, so it can't be changed from here until they're fixed.";
		// Our own write coming back: the panel already shows it, and redrawing would close what's open.
		if (unchanged && this.contentEl.childElementCount) return;
		this.draw();
	}

	private context(): SectionContext | null {
		const { file, scene, written } = this;
		if (!file || !scene || !written) return null;
		const shown = shownView(written);
		return {
			app: this.app,
			file,
			index: this.index,
			scene,
			notes: this.plugin.noteIndex.forScene(file.path, this.index, scene.id).landmarks,
			change: (label, edit, allViews) => this.change(label, edit, allViews),
			written,
			shown,
			view: this.allViews ? "" : shown,
			allViews: this.allViews,
			setAllViews: (on) => {
				this.allViews = on;
				this.scene = on ? written : viewed(written);
				this.draw();
			},
			undoable: this.undoable.filter((c) => c.path === file.path && c.index === this.index),
			undo: () => this.undo(),
			presets: this.plugin.data.gridPresets,
			open: this.openLayers,
			search: this.search,
			redraw: () => this.draw(),
		};
	}

	/** Writes a change into the note: one at a time, each on the block as it is then. */
	private change(label: string, edit: (scene: Scene) => void, allViews = false): Promise<void> {
		const file = this.file;
		const index = this.index;
		if (!file) return Promise.resolve();
		this.writing = this.writing.then(async () => {
			let made: Change | null = null;
			let problem = "";
			await processNote(this.app, file, (text) => {
				const result = changeScene(text, index, edit, allViews || this.allViews);
				if ("problem" in result) {
					problem = result.problem;
					return text;
				}
				if (result.before !== result.after) made = { label, path: file.path, index, before: result.before, after: result.after };
				return result.text;
			});
			if (problem) new Notice(problem);
			if (made) {
				this.undoable.push(made);
				if (this.undoable.length > UNDO_LIMIT) this.undoable.shift();
			}
			await this.read();
			this.draw();
		});
		return this.writing;
	}

	private async undo(): Promise<void> {
		const file = this.file;
		const mine = this.undoable.filter((c) => c.path === file?.path && c.index === this.index);
		const last = mine[mine.length - 1];
		if (!file || !last) return;
		this.undoable.splice(this.undoable.indexOf(last), 1);
		let problem = "";
		await processNote(this.app, file, (text) => {
			const result = undoChange(text, last);
			if ("problem" in result) {
				problem = result.problem;
				return text;
			}
			return result.text;
		});
		if (problem) new Notice(problem);
		await this.read();
		this.draw();
	}

	private draw(): void {
		const el = this.contentEl;
		const scroll = el.scrollTop;
		el.empty();
		const file = this.file;
		// Hidden by the Anvil sidebar while there's no scene; the panel's heading names the note.
		if (!file || (!this.scene && !this.problem)) return this.drawn();
		const head = el.createDiv({ cls: "lm-sidebar-head" });
		void this.drawPicker(head, file);
		if (this.problem) el.createDiv({ cls: "lm-viewer-notice", text: this.problem });
		const context = this.problem ? null : this.context();
		const actions = head.createDiv({ cls: "lm-sidebar-actions" });
		const action = (icon: string, label: string, run: () => void, disabled = false): void => {
			const b = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": label } });
			setIcon(b, icon);
			b.disabled = disabled;
			b.addEventListener("click", run);
		};
		// Undo for changes made from here, the last one named in its tooltip.
		if (context) {
			const last = context.undoable[context.undoable.length - 1];
			action("undo-2", last ? `Undo: ${last.label}` : "Undo: nothing changed from here yet", () => void context.undo(), !last);
		}
		action("external-link", "Open in its own tab", () => void this.plugin.openInTab(file, this.index));
		const edit = this.plugin.editScene;
		if (edit) action("pencil", "Edit scene", () => edit(file, this.index));
		if (context) {
			for (const section of this.sections) {
				const box = el.createDiv({ cls: `lm-sidebar-section lm-sidebar-${section.id}` });
				box.createDiv({ cls: "lm-sidebar-heading", text: section.heading });
				section.draw(box, context);
			}
		}
		el.scrollTop = scroll;
		this.drawn();
	}

	/** When the note has more than one scene: which one. */
	private async drawPicker(head: HTMLElement, file: TFile): Promise<void> {
		const fences = findSceneFences(await this.noteText(file));
		if (fences.length < 2 || file !== this.file) return;
		const options: Record<string, string> = {};
		fences.forEach((fence, i) => {
			const picture = /^\s*picture:\s*(.+)$/m.exec(fence.source)?.[1]?.split("/").pop() ?? "";
			options[`scene-${i}`] = `Scene ${i + 1}${picture ? `: ${picture}` : ""}`;
		});
		new Setting(head).setName("Scene").addDropdown((d) =>
			d
				.addOptions(options)
				.setValue(`scene-${this.index}`)
				.onChange((value) => {
					const index = Number(value.replace("scene-", ""));
					this.index = -1;
					this.show(file, index);
				})
		);
	}
}

// ------------------------------------------------------------------ sections

const viewSection: SidebarSection = {
	id: "view",
	heading: "View",
	draw(el, context) {
		const { scene } = context;
		const names = Object.keys(scene.views);
		const shown = shownView(scene);
		if (names.length) {
			const list = el.createDiv({ cls: "lm-sidebar-list", attr: { role: "list", "aria-label": "Views" } });
			for (const name of names) {
				const line = list.createDiv({ cls: "lm-tree-row", attr: { role: "listitem", tabindex: "0", "aria-label": `Show ${name}` } });
				line.toggleClass("is-selected", name === shown);
				setIcon(line.createSpan({ cls: "lm-tree-icon" }), "scan-eye");
				line.createSpan({ cls: "lm-tree-name", text: name });
				if (name === shown) line.createSpan({ cls: "lm-tree-label", text: "Shown" });
				const show = (): void => void context.change(`Show ${name}`, (s) => showView(s, name));
				line.addEventListener("click", (evt) => {
					if (!(evt.target as HTMLElement).closest(".lm-tree-actions")) show();
				});
				line.addEventListener("keydown", (evt) => {
					if (evt.target === line && (evt.key === "Enter" || evt.key === " ")) {
						evt.preventDefault();
						show();
					}
				});
				const actions = line.createDiv({ cls: "lm-tree-actions" });
				const button = (icon: string, label: string, disabled: boolean, run: () => void): void => {
					const b = actions.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": label } });
					setIcon(b, icon);
					b.disabled = disabled;
					b.addEventListener("click", run);
				};
				button("refresh-cw", "Set it from what's shown now", name === shown, () =>
					void context.change(`Set ${name} from what's shown`, (s) => saveView(s, name))
				);
				button("trash-2", "Delete the view. Its layers and overlays stay.", false, () => void context.change(`Delete ${name}`, (s) => deleteView(s, name)));
			}
		}
		let typed = "";
		new Setting(el)
			.setName("Save as a view")
			.setDesc(
				names.length
					? "What's shown now, layers and overlays, under a name: a new view, or one above set again. Edit views in the scene editor."
					: "Show the layers and overlays you want, then save them under a name to switch back to."
			)
			.addText((t) =>
				t.setPlaceholder(freeViewName(scene)).onChange((value) => {
					typed = value;
				})
			)
			.addButton((b) =>
				b.setButtonText("Save").onClick(() => {
					const name = typed.trim() || freeViewName(scene);
					void context.change(`Save ${name}`, (s) => saveView(s, name));
				})
			);
		new Setting(el)
			.setName("Default view")
			.setDesc(
				scene.defaultLayers
					? "The layers as they were set: shown or hidden, their opacity and grids. Go back to it after trying things out."
					: "Keep the layers as they are now, shown or hidden, to go back to after trying things out."
			)
			.addButton((b) =>
				b.setButtonText(scene.defaultLayers ? "Set again" : "Set").onClick(() => void context.change("Set the default view", (s) => (s.defaultLayers = copyLayers(s.layers))))
			)
			.addButton((b) =>
				b
					.setButtonText("Go back")
					.setDisabled(!scene.defaultLayers)
					.onClick(() => void context.change("Go back to the default view", revertToDefault))
			);
	},
};

/** A layer's place in the scene, found again by name in the block as it is when written. */
function onLayer(name: string, edit: (layer: Layer, scene: Scene) => void): (scene: Scene) => void {
	return (scene) => {
		const layer = scene.layers.find((l) => l.name === name);
		if (layer) edit(layer, scene);
	};
}

const layersSection: SidebarSection = {
	id: "layers",
	heading: "Layers",
	draw(el, context) {
		const { scene } = context;
		viewSettingsNote(el, context);
		if (!scene.layers.length) el.createDiv({ cls: "lm-sidebar-empty", text: "No layers yet." });
		// Top layer first, as it's drawn over the rest.
		[...scene.layers].reverse().forEach((layer) => {
			const index = scene.layers.indexOf(layer);
			const row = el.createDiv({ cls: "lm-sidebar-layer" });
			const line = row.createDiv({ cls: "lm-tree-row" });
			line.toggleClass("is-muted", layer.hidden);
			setIcon(line.createSpan({ cls: "lm-tree-icon" }), layerIcon(layer));
			const { content } = layer;
			const what = content.kind === "group" ? "Landmarks only" : content.kind === "grid" ? gridText(content.grid) : content.kind === "fog" ? fogText(content) : content.file;
			line.createSpan({ cls: "lm-tree-name", text: layer.name, attr: { "aria-label": what } });
			ownMark(line, context, "layer", layer.name);
			line.createSpan({ cls: "lm-tree-label", text: what });
			const actions = line.createDiv({ cls: "lm-tree-actions" });
			const button = (icon: string, label: string, disabled: boolean, run: () => void): void => {
				const b = actions.createEl("button", { cls: "lm-tree-action clickable-icon", attr: { "aria-label": label } });
				setIcon(b, icon);
				b.disabled = disabled;
				b.addEventListener("click", run);
			};
			button(layer.hidden ? "eye-off" : "eye", layer.hidden ? "Show the layer" : "Hide the layer", false, () =>
				void context.change(`${layer.hidden ? "Show" : "Hide"} ${layer.name}`, onLayer(layer.name, (l) => (l.hidden = !l.hidden)))
			);
			button(layer.locked ? "lock" : "unlock", layer.locked ? "Unlock the layer" : "Lock the layer in place", false, () =>
				void context.change(`${layer.locked ? "Unlock" : "Lock"} ${layer.name}`, onLayer(layer.name, (l) => (l.locked = !l.locked)))
			);
			button("chevron-up", "Move up, over the layer above", index === scene.layers.length - 1, () =>
				void context.change(`Move ${layer.name}`, (s) => moveByName(s, layer.name, 1))
			);
			button("chevron-down", "Move down, under the layer below", index === 0, () =>
				void context.change(`Move ${layer.name}`, (s) => moveByName(s, layer.name, -1))
			);
			if (content.kind !== "group") {
				const isOpen = context.open.has(layer.name);
				button(isOpen ? "chevron-right" : "settings-2", isOpen ? "Close its settings" : "Its settings", false, () => {
					if (isOpen) context.open.delete(layer.name);
					else context.open.add(layer.name);
					context.redraw();
				});
				if (isOpen) drawLayerSettings(row.createDiv({ cls: "lm-sidebar-layer-settings" }), layer, context);
			}
		});
		new Setting(el).setName("Add a grid").setDesc("From a preset, on top of the other layers.").addButton((b) =>
			b.setButtonText("Add…").onClick(() =>
				presetMenu(context.presets, b.buttonEl, (preset) => {
					void context.change(`Add ${preset.name}`, (s) => {
						const name = freeLayerName("Grid", s.layers);
						s.layers.push(presetLayer(preset, name));
						context.open.add(name);
					});
				})
			)
		);
		if (scene.overlays.length) {
			el.createDiv({ cls: "lm-sidebar-subheading", text: "Overlays" });
			for (const overlay of scene.overlays) {
				const line = el.createDiv({ cls: "lm-tree-row" });
				line.toggleClass("is-muted", overlay.hidden);
				setIcon(line.createSpan({ cls: "lm-tree-icon" }), overlay.content.kind === "scale-bar" ? "ruler" : "image");
				line.createSpan({ cls: "lm-tree-name", text: overlay.name });
				ownMark(line, context, "overlay", overlay.name);
				line.createSpan({ cls: "lm-tree-label", text: overlay.corner });
				const b = line.createDiv({ cls: "lm-tree-actions" }).createEl("button", {
					cls: "lm-tree-action clickable-icon",
					attr: { "aria-label": overlay.hidden ? "Show it" : "Hide it" },
				});
				setIcon(b, overlay.hidden ? "eye-off" : "eye");
				b.addEventListener("click", () =>
					void context.change(`${overlay.hidden ? "Show" : "Hide"} ${overlay.name}`, (s) => {
						const found = s.overlays.find((o) => o.name === overlay.name);
						if (found) found.hidden = !found.hidden;
					})
				);
				const lock = b.parentElement!.createEl("button", {
					cls: "lm-tree-action clickable-icon",
					attr: { "aria-label": overlay.locked ? "Unlock it" : "Lock it in place" },
				});
				setIcon(lock, overlay.locked ? "lock" : "unlock");
				lock.addEventListener("click", () =>
					void context.change(`${overlay.locked ? "Unlock" : "Lock"} ${overlay.name}`, (s) => {
						const found = s.overlays.find((o) => o.name === overlay.name);
						if (found) found.locked = !found.locked;
					})
				);
				const key = `overlay:${overlay.name}`;
				const isOpen = context.open.has(key);
				const gear = b.parentElement!.createEl("button", {
					cls: "lm-tree-action clickable-icon",
					attr: { "aria-label": isOpen ? "Close its settings" : "Its settings" },
				});
				setIcon(gear, isOpen ? "chevron-right" : "settings-2");
				gear.addEventListener("click", () => {
					if (isOpen) context.open.delete(key);
					else context.open.add(key);
					context.redraw();
				});
				if (isOpen) drawOverlaySettings(el.createDiv({ cls: "lm-sidebar-layer-settings" }), overlay, context);
			}
		}
	},
};

/**
 * While a view is shown: which settings changes go to, the view's own or every view's,
 * with a switch between them.
 */
function viewSettingsNote(el: HTMLElement, context: SectionContext): void {
	const { shown, allViews } = context;
	if (!shown) return;
	new Setting(el)
		.setName("Change every view")
		.setDesc(
			allViews
				? `On: settings changed below are the scene's own, for every view, except where a view sets its own. ${shown} is shown with them.`
				: `Off: settings changed below are ${shown}'s own, and show only while ${shown} is shown. Showing, hiding and locking are always for every view.`
		)
		.addToggle((t) => t.setValue(allViews).onChange((on) => context.setAllViews(on)));
}

/** A mark on a layer or overlay that the view shown gives settings of its own. */
function ownMark(line: HTMLElement, context: SectionContext, kind: "layer" | "overlay", name: string): void {
	if (!context.shown || !viewChanges(context.written, context.shown, kind, name)) return;
	const mark = line.createSpan({ cls: "lm-tree-own", attr: { "aria-label": `${context.shown} has its own settings for it` } });
	setIcon(mark, "scan-eye");
}

/** In a layer's or overlay's settings: the view shown has its own for it. Back to every view's, or make them every view's. */
function ownSettingsRow(el: HTMLElement, context: SectionContext, kind: "layer" | "overlay", name: string): void {
	const view = context.view;
	if (!view || !viewChanges(context.written, view, kind, name)) return;
	new Setting(el)
		.setName(`${view}'s own settings`)
		.setDesc(`${view} shows this ${kind} with settings of its own.`)
		.addButton((b) =>
			b
				.setButtonText("Same as every view")
				.setTooltip(`Drops ${view}'s own settings for it`)
				.onClick(() => void context.change(`${name} as in every view`, (s) => clearViewSettings(s, view, kind, name), true))
		)
		.addButton((b) =>
			b
				.setButtonText("Use for every view")
				.setTooltip(`Makes ${view}'s settings for it the scene's own`)
				.onClick(() => void context.change(`${name} for every view`, (s) => settingsForEveryView(s, view, kind, name), true))
		);
}

/** An overlay's size, and a picture's turn. Changes are written once they settle. */
function drawOverlaySettings(el: HTMLElement, overlay: Overlay, context: SectionContext): void {
	const name = overlay.name;
	const bar = overlay.content.kind === "scale-bar";
	const write = debounce(
		() =>
			void context.change(`Change ${name}`, (s) => {
				const found = s.overlays.find((o) => o.name === name);
				if (!found) return;
				found.width = overlay.width;
				if (overlay.turned) found.turned = overlay.turned;
				else delete found.turned;
			}),
		400,
		true
	);
	if (overlay.locked) el.createDiv({ cls: "lm-sidebar-empty", text: "Locked: unlock it to change it." });
	ownSettingsRow(el, context, "overlay", name);
	const fixed = lockedFields(el, overlay.locked);
	new Setting(fixed)
		.setName(bar ? "Longest" : "Width")
		.setDesc(bar ? "How long the bar can grow, in pixels on screen. Empty for the default." : "In pixels on screen, the same at any zoom. Empty for the default.")
		.addText((t) => {
			t.inputEl.type = "number";
			t.inputEl.min = "8";
			t.setPlaceholder(String(bar ? DEFAULT_SCALE_BAR_WIDTH : DEFAULT_OVERLAY_WIDTH)).setValue(overlay.width ? String(overlay.width) : "");
			t.inputEl.addEventListener("change", () => {
				const n = Number(t.getValue());
				overlay.width = t.getValue().trim() && Number.isFinite(n) && n >= 8 ? Math.round(n) : null;
				write();
			});
		});
	if (bar) return;
	angleField(fixed, {
		desc: "Degrees clockwise, about its middle: a compass rose to match a map that isn't drawn north up.",
		value: overlay.turned ?? 0,
		set: (degrees, done) => {
			overlay.turned = degrees;
			// Shown as it turns in the scene's views, written once it settles.
			for (const viewer of viewersOf(context.file.path, context.index)) viewer.previewOverlayTurn(name, degrees);
			if (done) write();
		},
	});
}

/** Moves a layer one place up (over the next) or down. */
function moveByName(scene: Scene, name: string, by: number): void {
	const from = scene.layers.findIndex((l) => l.name === name);
	const to = from + by;
	if (from < 0 || to < 0 || to >= scene.layers.length) return;
	const [layer] = scene.layers.splice(from, 1);
	scene.layers.splice(to, 0, layer);
}

/** A layer's settings: a grid's, or a picture's opacity. Changes are written once they settle. */
function drawLayerSettings(el: HTMLElement, layer: Layer, context: SectionContext): void {
	const name = layer.name;
	const write = debounce(
		() =>
			void context.change(`Change ${name}`, onLayer(name, (l) => {
				l.opacity = layer.opacity;
				if (l.content.kind === "grid" && layer.content.kind === "grid") {
					l.content.grid = { ...layer.content.grid };
					l.content.style = { ...layer.content.style };
				}
				if (l.content.kind === "fog" && layer.content.kind === "fog") {
					l.content.soft = layer.content.soft;
					l.content.color = layer.content.color;
				}
			})),
		400,
		true
	);
	const { content } = layer;
	if (layer.locked) el.createDiv({ cls: "lm-sidebar-empty", text: "Locked: unlock it to change it." });
	ownSettingsRow(el, context, "layer", name);
	const fixed = lockedFields(el, layer.locked);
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
		gridFields(fixed, target, { app: context.app, offset: true, changed: () => write() });
	} else {
		new Setting(fixed).setName("Opacity").addSlider((s) =>
			s
				.setLimits(0, 1, 0.05)
				.setValue(layer.opacity)
				.onChange((value) => {
					layer.opacity = value;
					write();
				})
		);
		if (content.kind === "fog") {
			const fog = content;
			const color = new Setting(fixed).setName("Color").setDesc("Near black, unless you choose.");
			addColorSwatch(color, {
				app: context.app,
				title: "Fog color",
				value: fog.color,
				unset: FOG_COLOR,
				pick: (value) => {
					fog.color = value;
					write();
				},
			});
			new Setting(fixed)
				.setName("Soft edges")
				.setDesc("How far the fog fades at its edges, in picture pixels. 0 for sharp edges.")
				.addSlider((sl) =>
					sl
						.setLimits(0, 120, 4)
						.setValue(fog.soft)
						.onChange((value) => {
							fog.soft = value;
							write();
						})
				);
		}
	}
	zoomField(el, "layer", layer.zoom, (range) => void context.change(`Change ${name}`, onLayer(name, (l) => (l.zoom = range))));
	new Setting(el).addButton((b) =>
		b
			.setButtonText("Delete the layer")
			.setDestructive()
			.setDisabled(layer.locked)
			.onClick(() =>
				void context.change(`Delete ${name}`, (s) => {
					s.layers = s.layers.filter((l) => l.name !== name);
					for (const [view, names] of Object.entries(s.views)) s.views[view] = names.filter((n) => n !== name);
					for (const landmark of s.landmarks) if (landmark.layer === name) landmark.layer = "";
				})
			)
	);
}

const MEASURES: Array<{ kind: MeasureKind; icon: string; label: string }> = [
	{ kind: "ruler", icon: "ruler", label: "A straight line" },
	{ kind: "path", icon: "spline", label: "A path" },
	{ kind: "area", icon: "pentagon", label: "An area" },
	{ kind: "radius", icon: "circle-dot", label: "A radius" },
];

const measureSection: SidebarSection = {
	id: "measure",
	heading: "Measure",
	draw(el, context) {
		const setting = new Setting(el).setDesc("Click on the scene to measure, in the note or its tab.");
		for (const { kind, icon, label } of MEASURES) {
			setting.addExtraButton((b) =>
				b
					.setIcon(icon)
					.setTooltip(label)
					.onClick(() => {
						const viewers = viewersOf(context.file.path, context.index);
						if (!viewers.length) new Notice("Show the scene first: in its note, or in its own tab.");
						for (const viewer of viewers) viewer.startMeasuring(kind);
					})
			);
		}
		setting.addExtraButton((b) =>
			b
				.setIcon("x")
				.setTooltip("Stop measuring")
				.onClick(() => {
					for (const viewer of viewersOf(context.file.path, context.index)) viewer.stopMeasuring();
				})
		);
	},
};

const studySection: SidebarSection = {
	id: "study",
	heading: "Study",
	draw(el, context) {
		const setting = new Setting(el).setDesc("Test yourself on the landmarks, on the scene in the note or its tab.");
		for (const { mode, name, icon } of STUDY_MODES) {
			setting.addExtraButton((b) =>
				b
					.setIcon(icon)
					.setTooltip(name)
					.onClick(() => {
						const viewers = viewersOf(context.file.path, context.index);
						if (!viewers.length) new Notice("Show the scene first: in its note, or in its own tab.");
						viewers[0]?.startStudy(mode);
					})
			);
		}
	},
};

const toursSection: SidebarSection = {
	id: "tours",
	heading: "Tours",
	draw(el, context) {
		const { scene, notes } = context;
		if (!scene.tours.length) {
			el.createDiv({ cls: "lm-sidebar-empty", text: "No tours yet. Make one in the scene editor, under Tours." });
			return;
		}
		const list = el.createDiv({ cls: "lm-sidebar-list", attr: { role: "list" } });
		for (const tour of scene.tours) {
			const { places, missing } = takeTour(tour, scene, notes);
			const row = list.createDiv({ cls: "lm-tree-row", attr: { role: "listitem", tabindex: "0" } });
			setIcon(row.createSpan({ cls: "lm-tree-icon" }), "route");
			row.createSpan({ cls: "lm-tree-name", text: tour.name });
			const stops = plural(places.length, "stop");
			row.createSpan({ cls: `lm-tree-label${missing.length ? " lm-sidebar-missing" : ""}`, text: missing.length ? `${stops} · ${missing.length} not found` : stops });
			row.setAttr("aria-label", `Take the tour: ${tour.name}${missing.length ? `. ${missingText(missing)}` : ""}`);
			const take = (): void => {
				const viewers = viewersOf(context.file.path, context.index);
				if (!viewers.length) new Notice("Show the scene first: in its note, or in its own tab.");
				else if (!places.length) new Notice(`None of the stops on ${tour.name} are on this scene.`);
				else viewers[0]?.startTour(tour.name);
			};
			row.addEventListener("click", take);
			row.addEventListener("keydown", (evt) => {
				if (evt.key === "Enter" || evt.key === " ") {
					evt.preventDefault();
					take();
				}
			});
		}
	},
};

const landmarksSection: SidebarSection = {
	id: "landmarks",
	heading: "Landmarks",
	draw(el, context) {
		const { scene, notes } = context;
		const all: Array<{ ref: LandmarkRef; landmark: BlockLandmark }> = [
			...scene.landmarks.map((landmark, index) => ({ ref: { kind: "block" as const, index }, landmark })),
			...notes.map((landmark, index) => ({ ref: { kind: "note" as const, index }, landmark })),
		];
		if (!all.length) {
			el.createDiv({ cls: "lm-sidebar-empty", text: "No landmarks yet." });
			return;
		}
		// The search first: finding a landmark is what this section is for.
		const input = el.createEl("input", {
			cls: "lm-sidebar-search",
			attr: { type: "search", placeholder: "Find a landmark…", "aria-label": "Find a landmark", spellcheck: "false" },
		});
		input.value = context.search.text;
		const list = el.createDiv({ cls: "lm-sidebar-list", attr: { role: "list" } });
		// A review's count and its switch, under the list.
		const count = reviewCount(all.map((a) => a.landmark));
		if (count.open || count.resolved) {
			new Setting(el)
				.setName("Review")
				.setDesc(reviewText(count))
				.addToggle((t) =>
					t
						.setTooltip("Hide the resolved ones, for now")
						.setValue(hidesResolved(context.file.path, context.index))
						.onChange((on) => setHideResolved(context.file.path, context.index, on))
				)
				.then((s) => s.controlEl.prepend(createSpan({ cls: "lm-sidebar-toggle-label", text: "Hide resolved" })));
		}
		const fill = (): void => {
			list.empty();
			const words = context.search.text.toLowerCase().split(/\s+/).filter(Boolean);
			const found = all
				.filter(({ landmark }) => {
					const names = [landmark.label, ...landmark.aliases, landmark.layer, landmark.number, landmark.status ?? ""].join(" ").toLowerCase();
					return words.every((w) => names.includes(w));
				})
				.sort((a, b) => landmarkName(a.landmark).localeCompare(landmarkName(b.landmark)));
			if (!found.length) list.createDiv({ cls: "lm-sidebar-empty", text: "None match." });
			for (const { ref, landmark } of found) {
				const row = list.createDiv({ cls: "lm-tree-row", attr: { role: "listitem", tabindex: "0" } });
				setIcon(row.createSpan({ cls: "lm-tree-icon" }), ref.kind === "note" ? "file-text" : shapeIcon(landmark));
				row.createSpan({ cls: "lm-tree-name", text: landmarkName(landmark) });
				if (landmark.status) row.createSpan({ cls: `lm-tree-label lm-sidebar-status is-${landmark.status}`, text: `${landmark.number ? `${landmark.number} · ` : ""}${STATUS_NAMES[landmark.status].name}` });
				else if (landmark.layer) row.createSpan({ cls: "lm-tree-label", text: landmark.layer });
				const go = (): void => {
					const viewers = viewersOf(context.file.path, context.index);
					if (!viewers.length) new Notice("Show the scene first: in its note, or in its own tab.");
					for (const viewer of viewers) viewer.focusLandmark(ref);
				};
				row.addEventListener("click", go);
				row.addEventListener("keydown", (evt) => {
					if (evt.key === "Enter" || evt.key === " ") {
						evt.preventDefault();
						go();
					}
				});
			}
		};
		input.addEventListener("input", () => {
			context.search.text = input.value;
			fill();
		});
		fill();
	},
};

/** The sections, in order: finding a landmark first, as it's what the sidebar is used for most. */
export const SIDEBAR_SECTIONS: SidebarSection[] = [landmarksSection, viewSection, layersSection, measureSection, studySection, toursSection];

/**
 * The Landmarks section of the Anvil sidebar. Each panel draws its own ScenePanel, kept in
 * `panels` while open so the toolbar's sidebar button can point it at a scene.
 */
export function sceneSection(plugin: SidebarPlugin, panels: Set<ScenePanel>): PanelSection {
	return {
		id: SCENE_SECTION_ID,
		plugin: "anvil-landmarks",
		title: "Landmarks",
		order: SIDEBAR_ORDER.scene,
		open(el, panel) {
			const scene = new ScenePanel(el, plugin, SIDEBAR_SECTIONS, () => panel.refresh());
			scene.load();
			panels.add(scene);
			return {
				shows: () => scene.hasScene(),
				update: (note) => scene.follow(note.leaf),
				close: () => {
					panels.delete(scene);
					scene.unload();
				},
			};
		},
	};
}

/** The old scene sidebar's view, from a workspace saved before 1.1.0: opens the Anvil sidebar in its place. */
export class OldSceneSidebarView extends ItemView {
	getViewType(): string {
		return SIDEBAR_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Anvil";
	}

	getIcon(): string {
		return "anvil";
	}

	async onOpen(): Promise<void> {
		// Once this view has finished opening: changing the leaf from inside onOpen is undone by the open itself.
		window.setTimeout(() => void this.leaf.setViewState({ type: ANVIL_SIDEBAR_VIEW_TYPE, active: false }), 0);
		await Promise.resolve();
	}
}
