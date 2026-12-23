import {
	MarkdownPostProcessorContext,
	MarkdownRenderChild,
	MarkdownView,
	Notice,
	Platform,
	Plugin,
	TFile,
	WorkspaceLeaf,
	normalizePath,
	requestUrl,
} from "obsidian";
import { EditorState } from "./src/editor/editor";
import { EDITOR_VIEW_TYPE, EditorViewState, SceneEditorModal, SceneEditorView } from "./src/editor/hosts";
import { SceneTarget, currentText, writeSceneToNote } from "./src/editor/save";
import { askUnsaved } from "./src/kit/ui/unsaved";
import { keepShowLinks } from "./src/kit/keep-show-links";
import { askConfirm } from "./src/kit/ui/confirm";
import { openFloatingOverFullScreen } from "./src/kit/ui/window-float";
import { DATA_VERSION, EditorMode, LandmarksData, defaultData, migrateData, renameNoteProperty, setNotePrefix } from "./src/settings";
import { AnvilToolsApi, TOOLS_API_VERSION, TOOLS_PLUGIN_ID } from "./src/kit/contracts/tools";
import { ANVIL_SUBFOLDERS, anvilSubfolderOf, cleanAnvilFolder } from "./src/kit/folders";
import { PaletteColor } from "./src/kit/palette";
import { PaletteStore } from "./src/kit/palette-store";
import { setColorPalette } from "./src/color-field";
import { bakeColorIn, setPaletteColors } from "./src/palette-colors";
import { onApi, publishApi } from "./src/kit/registry";
import { AnvilLandmarksApi, LANDMARKS_API_VERSION, LANDMARKS_PLUGIN_ID } from "./src/kit/contracts/landmarks";
import { WindowHost, drawWindow, sceneIn } from "./src/window";
import { LINK_ACTION, LandmarkLink, freeLandmarkId, landmarkLinkUrl, readLandmarkLink, sceneIdFor } from "./src/landmark-link";
import { ExportSceneModal, ImportSceneModal, SceneExchangeHost, SceneFileModal } from "./src/exchange/scene-exchange";
import { CanvasExportModal, CanvasFileModal, importCanvasAndOpen } from "./src/exchange/canvas-export";
import { fogHost } from "./src/fog/fog-files";
import { BASES_VIEW_ID, SceneBaseView, sceneBaseOptions } from "./src/bases/scene-base-view";
import { SAMPLES_FOLDER, SAMPLES_ROOT, SampleFile, planSamples, sampleFileUrl, sha256Hex } from "./src/samples";
import { AnvilFolderFollower } from "./src/kit/anvil-folder";
import { ensureFolder } from "./src/kit/vault-files";
import { plural } from "./src/kit/text";
import { warnIfNewer } from "./src/kit/ui/settings";
import { SampleReport } from "./src/samples-modal";
import { findSceneFences } from "./src/scene/fences";
import { SCENE_BLOCK_LANGUAGE, readSceneBlock } from "./src/scene/read";
import { SCENE_VIEW_TYPE, SceneView, SceneViewState } from "./src/view/scene-view";
import { printReady, printing, whenShown } from "./src/view/when-shown";
import { SceneViewer } from "./src/view/viewer";
import { ViewerAction } from "./src/view/viewer-types";
import { setLook, setMouseButtons, setToolbarPlace } from "./src/view/viewer-shared";
import { clearFogIn } from "./src/view/viewer-fog";
import { measuring, onMeasuringChange, setMeasuring } from "./src/measure/current";
import { unitsApi } from "./src/units-api";
import { GridPreset } from "./src/grid-presets";
import { OldSceneSidebarView, SCENE_SECTION_ID, SIDEBAR_VIEW_TYPE, ScenePanel, sceneSection } from "./src/sidebar/sidebar-view";
import { addSidebarSection } from "./src/kit/sidebar";
import { setUpAnvilSidebar, showAnvilSidebar } from "./src/kit/ui/sidebar-view";
import { NoteLandmarkIndex } from "./src/view/note-index";
import { writeNotes } from "./src/editor/save-notes";
import { landmarkName, sameNotes, sameScene } from "./src/editor/draft";
import { LandmarksSettingTab } from "./src/settings-tab";
import { drawProblems } from "./src/problems-view";
import { GlyphPickerHost, GlyphPickerModal } from "./src/kit/ui/glyph-picker";
import { iconOfPick, pickOf } from "./src/icon-pick";
import { lucideId } from "./src/view/marks";
import { BlockLandmark, Corner, LandmarkIcon, Point, ReviewStatus } from "./src/scene/types";
import { processNote } from "./src/kit/notes";
import { NOTE_PROPERTIES, NoteLandmark, NotePropertyKey, currentProperties, hasOldProperties, renameOldProperties, setNoteProperties } from "./src/scene/note-landmark";
import { offerRenameOldProperties } from "./src/old-properties";
import { changeScene } from "./src/sidebar/changes";
import { viewed } from "./src/scene/view-settings";
import { LandmarkRef } from "./src/view/landmarks";
import { readIcon } from "./src/scene/values";
import { iconText, newSceneBlock } from "./src/scene/write";
import { PictureFileModal } from "./src/kit/ui/pickers";

/**
 * Every sample file this build was made with, as [path from examples/, SHA-256],
 * written in by esbuild from the source (scripts/sample-files.mjs).
 */
declare const SAMPLE_FILES: Array<[string, string]>;

/** The scene editor's own window, as large as Anvil-Layouts' editor's. */
const EDITOR_WINDOW_SIZE = { width: 1280, height: 860 };

export default class AnvilLandmarksPlugin extends Plugin {
	data: LandmarksData = defaultData();
	/** Which notes are landmarks on which scene. */
	noteIndex!: NoteLandmarkIndex;
	/** The Scene sections open in Anvil sidebars, so the toolbar's sidebar button can point them at a scene. */
	readonly scenePanels = new Set<ScenePanel>();
	/** Following Anvil-Tools' Anvil folder, and moving this plugin's files with it. */
	folders!: AnvilFolderFollower;
	/** Null until onload has made it: settings can change on disk while they are still loading. */
	private settingsTab: LandmarksSettingTab | null = null;
	/** Unsaved changes for the editor tab being opened to keep editing them. */
	private pendingRestore: EditorState | null = null;

	async onload(): Promise<void> {
		this.data = migrateData(await this.loadData());
		warnIfNewer("Anvil-Landmarks", this.data.dataVersion, DATA_VERSION);
		setToolbarPlace(this.data.toolbar);
		setMouseButtons(this.data);
		setLook(this.data.look);
		setMeasuring(this.data);
		setNoteProperties(this.data.noteProperties, this.data.formerNoteProperties, this.data.notePrefix);
		// Editing is desktop first: on mobile, scenes are for viewing.
		const canEdit = !Platform.isMobile;
		const edit = canEdit ? (file: TFile, index: number) => void this.editScene({ file, index }) : undefined;

		this.noteIndex = this.addChild(new NoteLandmarkIndex(this.app));
		this.registerView(
			SCENE_VIEW_TYPE,
			(leaf) =>
				new SceneView(
					leaf,
					this.noteIndex,
					edit,
					(file, index) => void this.showSidebar({ file, index }),
					(file, index) => new ExportSceneModal(this.exchangeHost(), file, index).open(),
					(target, ref, landmark, status) => void this.setLandmarkStatus(target, ref, landmark, status),
					(file, index) => new CanvasExportModal(this.exchangeHost(), file, index).open(),
					(file, index) => fogHost(this.app, { file, index }, () => this.drawingsFolder()),
					(target, ref, landmark) => void this.copyLandmarkLink(target, ref, landmark),
					(target, name, change) => void this.changeOverlay(target, name, change)
				)
		);
		this.registerObsidianProtocolHandler(LINK_ACTION, (params) => void this.openLandmarkLink(params));
		this.registerView(EDITOR_VIEW_TYPE, (leaf) => new SceneEditorView(leaf, this));
		const presets = (): GridPreset[] => this.data.gridPresets;
		// The scene sidebar is the Scene section of the Anvil sidebar, shared with the
		// other Anvil plugins: whichever loads first hosts the panel.
		setUpAnvilSidebar(this);
		addSidebarSection(
			this,
			sceneSection(
				{
					app: this.app,
					noteIndex: this.noteIndex,
					// Read each time: settings changed on disk are a new object.
					data: {
						get gridPresets() {
							return presets();
						},
					},
					editScene: edit ?? null,
					openInTab: (file, index) => this.openInTab(file, index),
				},
				this.scenePanels
			)
		);
		// A workspace saved with the old scene sidebar opens the Anvil sidebar in its place.
		this.registerView(SIDEBAR_VIEW_TYPE, (leaf) => new OldSceneSidebarView(leaf));
		// Before the settings tab, which lists the palette as soon as it's added.
		this.setUpPalette();
		// Before the settings tab too, which says whether the Anvil folder follows Anvil-Tools.
		this.setUpTools();
		this.settingsTab = new LandmarksSettingTab(this.app, this);
		this.addSettingTab(this.settingsTab);
		// A view for Bases: the base's results, as landmarks on a scene. False when
		// Bases is turned off, which is fine: there's nothing to show them in.
		this.registerBasesView(BASES_VIEW_ID, {
			name: "Landmarks scene",
			icon: "map",
			factory: (controller, containerEl) => new SceneBaseView(controller, containerEl, this.windowHost()),
			options: () => sceneBaseOptions(),
		});

		// Windows follow the notes they show when those are renamed.
		keepShowLinks(this, [SCENE_BLOCK_LANGUAGE]);
		this.registerMarkdownCodeBlockProcessor(SCENE_BLOCK_LANGUAGE, (source, el, ctx) => {
			el.addClass("anvil-landmarks");
			const read = readSceneBlock(source);
			const { problems } = read;
			// Shown with the shown view's own settings, if it has any.
			const block = read.block?.kind === "scene" ? viewed(read.block) : read.block;
			if (block?.kind === "scene") {
				const child = new MarkdownRenderChild(el);
				const viewer = new SceneViewer(el, {
						app: this.app,
						scene: block,
						sourcePath: ctx.sourcePath,
						inTab: false,
						openInTab: () => void this.blockTarget(source, el, ctx).then((t) => t && this.openInTab(t.file, t.index)),
						edit: canEdit ? () => void this.blockTarget(source, el, ctx).then((t) => t && this.editScene(t)) : undefined,
						setStatus: (ref, landmark, status) => void this.blockTarget(source, el, ctx).then((t) => t && this.setLandmarkStatus(t, ref, landmark, status)),
						copyLink: (ref, landmark) => void this.blockTarget(source, el, ctx).then((t) => t && this.copyLandmarkLink(t, ref, landmark)),
						overlayMoved: (index, place) => {
							const name = block.overlays[index]?.name;
							if (place && name) void this.blockTarget(source, el, ctx).then((t) => t && this.changeOverlay(t, name, place));
						},
						overlayStretched: (index, width) => {
							const name = block.overlays[index]?.name;
							if (name) void this.blockTarget(source, el, ctx).then((t) => t && this.changeOverlay(t, name, { width }));
						},
						overlayTurned: (index, turned) => {
							const name = block.overlays[index]?.name;
							if (name) void this.blockTarget(source, el, ctx).then((t) => t && this.changeOverlay(t, name, { turned }));
						},
						more: this.blockActions((run) => void this.blockTarget(source, el, ctx).then((t) => t && run(t))),
						clearFogInTab: () =>
							void this.blockTarget(source, el, ctx).then((t) => {
								if (!t) return;
								clearFogIn(t.file.path, t.index);
								void this.openInTab(t.file, t.index);
							}),
					});
				ctx.addChild(child);
				// Built once the block is shown, not in the hidden editor behind reading view.
				whenShown(el, child, () => {
					child.addChild(viewer);
					// Problems under the scene, as they were before it waited.
					if (problems.length) drawProblems(el, problems, true);
				});
				// Notes name the note a scene is in, so they're on its first scene, or on the
				// one whose id they name. Which block this is is known once it's found in the note.
				const found = this.blockTarget(source, el, ctx).then((target) => {
					viewer.sceneIndex = target?.index ?? null;
					if (!target) return;
					const showNotes = (): void => viewer.showLandmarks(block, null, this.noteIndex.forScene(target.file.path, target.index, block.id).landmarks);
					showNotes();
					this.noteIndex.onChange((scenes) => {
						if (scenes.has(target.file.path)) showNotes();
					}, child);
				});
				// A PDF export waits for what a block returns: the picture, its layers and its notes.
				if (printing(el)) return Promise.all([viewer.ready, found]).then(() => printReady(el));
			} else if (block?.kind === "window") {
				const child = new MarkdownRenderChild(el);
				ctx.addChild(child);
				const { show, focus, zoom, view, study, tour, compare, viewSize, align } = block;
				let drawn: Promise<void> = Promise.resolve();
				whenShown(el, child, () => {
					drawn = drawWindow(this.windowHost(), el, { show, focus, zoom, view, study }, ctx.sourcePath, child, { viewSize, align, tour, compare });
					if (problems.length) drawProblems(el, problems, true);
				});
				// Drawn at once when printing, so this waits for it.
				if (printing(el)) return drawn.then(() => printReady(el));
			} else if (problems.length) drawProblems(el, problems, block !== null);
		});

		this.addCommand({
			id: "show-scene-sidebar",
			name: "Show scene in sidebar",
			// On the scene at the cursor or in the active tab, when there is one.
			callback: () => void this.showSidebar(this.sceneAtCursor() ?? this.sceneInActiveTab() ?? undefined),
		});
		this.addCommand({
			id: "insert-scene",
			name: "Insert scene",
			// A picture chosen first; the block goes where the cursor was.
			editorCallback: (editor) => {
				new PictureFileModal(this.app, "A picture for the new scene", (file) => {
					editor.replaceSelection(newSceneBlock(file.path, editor.getCursor("from")));
				}).open();
			},
		});
		this.addCommand({
			id: "open-scene-in-tab",
			name: "Open scene in its own tab",
			checkCallback: (checking) => {
				const target = this.sceneAtCursor();
				if (target && !checking) void this.openInTab(target.file, target.index);
				return target !== null;
			},
		});
		this.addCommand({
			id: "edit-scene",
			name: "Edit scene",
			checkCallback: (checking) => {
				if (!canEdit) return false;
				const target = this.sceneAtCursor() ?? this.sceneInActiveTab();
				if (target && !checking) void this.editScene(target);
				return target !== null;
			},
		});

		this.addCommand({
			id: "export-scene",
			name: "Export scene",
			checkCallback: (checking) => {
				const target = this.sceneAtCursor() ?? this.sceneInActiveTab();
				if (target && !checking) new ExportSceneModal(this.exchangeHost(), target.file, target.index).open();
				return target !== null;
			},
		});
		this.addCommand({
			id: "export-scene-canvas",
			name: "Export scene to Canvas",
			checkCallback: (checking) => {
				const target = this.sceneAtCursor() ?? this.sceneInActiveTab();
				if (target && !checking) new CanvasExportModal(this.exchangeHost(), target.file, target.index).open();
				return target !== null;
			},
		});
		this.addCommand({
			id: "rename-old-landmark-properties",
			name: "Rename old landmark properties",
			callback: () => void offerRenameOldProperties(this.app),
		});
		this.app.workspace.onLayoutReady(() => window.setTimeout(() => void this.tellOfOldProperties(), 3000));
		this.addCommand({
			id: "choose-landmark-icon",
			name: "Choose landmark icon",
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				const cached = file ? this.app.metadataCache.getFileCache(file)?.frontmatter : undefined;
				const frontmatter = cached ? currentProperties(cached) : undefined;
				if (!file || !frontmatter || frontmatter[NOTE_PROPERTIES.on] === undefined) return false;
				if (!checking) {
					const value: unknown = frontmatter[NOTE_PROPERTIES.icon];
					const read = typeof value === "string" && value.trim() ? readIcon(value) : null;
					this.pickIcon(read && "value" in read ? read.value : null, (icon) => {
						void this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
							renameOldProperties(fm);
							fm[NOTE_PROPERTIES.icon] = iconText(icon);
						});
					});
				}
				return true;
			},
		});
		this.addCommand({
			id: "import-scene-canvas",
			name: "Import scene from Canvas",
			callback: () => {
				const active = this.app.workspace.getActiveFile();
				if (active?.extension === "canvas") void importCanvasAndOpen(this.app, active);
				else new CanvasFileModal(this.app, (file) => void importCanvasAndOpen(this.app, file)).open();
			},
		});
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (!(file instanceof TFile) || file.extension !== "canvas") return;
				menu.addItem((item) =>
					item
						.setTitle("Import scene from Canvas")
						.setIcon("map")
						.onClick(() => void importCanvasAndOpen(this.app, file))
				);
			})
		);
		this.addCommand({
			id: "import-scene",
			name: "Import scene",
			callback: () => {
				new SceneFileModal(this.app, (file) => {
					const here = this.app.workspace.getActiveFile()?.parent;
					new ImportSceneModal(this.exchangeHost(), file, here && !here.isRoot() ? here.path : "").open();
				}, this.exportsFolder()).open();
			},
		});

		// Last, so another Anvil plugin told of it finds everything ready.
		this.publishApi();
	}

	async onExternalSettingsChange(): Promise<void> {
		this.data = migrateData(await this.loadData());
		setToolbarPlace(this.data.toolbar);
		setMouseButtons(this.data);
		setLook(this.data.look);
		setMeasuring(this.data);
		setNoteProperties(this.data.noteProperties, this.data.formerNoteProperties, this.data.notePrefix);
		this.noteIndex?.rebuild();
		if (this.settingsTab?.containerEl.isShown()) this.settingsTab.update();
	}

	/** The Import fonts tool's families, offered first for label fonts. Empty without Anvil-Tools. */
	fontFamilies(): string[] {
		return this.tools?.fonts().map((f) => f.family) ?? [];
	}

	/** The last font an icon was picked from, so the picker opens on it again. */
	private iconFont = "";

	/** What the glyph picker needs: fonts and their characters come from Anvil-Tools. */
	private glyphPickerHost(): GlyphPickerHost {
		return {
			app: this.app,
			anvilFamilies: () => this.fontFamilies(),
			vectorsFolder: () => normalizePath(anvilSubfolderOf(this.data.folder, "vectors")),
			rasterFolder: () => normalizePath(anvilSubfolderOf(this.data.folder, "raster")),
			glyphsOf: async (font, doc) => {
				if (!this.tools) return { problem: "A font's characters are listed by Anvil-Tools, which isn't installed or is turned off." };
				if (!this.tools.glyphsOf) return { problem: "Listing a font's characters needs a newer Anvil-Tools." };
				return this.tools.glyphsOf(font, doc);
			},
		};
	}

	/** Opens the glyph picker on an icon; `done` gets what was picked. */
	pickIcon(current: LandmarkIcon | null, done: (icon: LandmarkIcon) => void): void {
		const start = pickOf(current, (name) => lucideId(name) ?? `lucide-${name}`, this.iconFont);
		new GlyphPickerModal(this.glyphPickerHost(), start, (pick) => {
			const icon = iconOfPick(pick);
			if (!icon) return;
			if (icon.kind === "glyph") this.iconFont = icon.font;
			done(icon);
		}).open();
	}

	/** Opens the Anvil sidebar with its Scene section in sight; on a scene, when given one. */
	async showSidebar(target?: SceneTarget): Promise<void> {
		await showAnvilSidebar(this.app, SCENE_SECTION_ID);
		if (target) for (const panel of this.scenePanels) panel.showScene(target.file, target.index);
	}

	/**
	 * Once: notes that still use the property names from before 1.5.0 work as they are,
	 * and can be renamed with a command.
	 */
	private async tellOfOldProperties(): Promise<void> {
		if (this.data.oldPropertiesTold) return;
		const notes = this.app.vault.getMarkdownFiles().filter((file) => hasOldProperties(this.app.metadataCache.getFileCache(file)?.frontmatter)).length;
		if (!notes) return;
		new Notice(
			`Anvil-Landmarks has new names for its note properties: ${NOTE_PROPERTIES.on}, ${NOTE_PROPERTIES.at} and so on. ${plural(notes, "note")} ${notes === 1 ? "uses" : "use"} the old names, which still work. Run "Rename old landmark properties" to update them and your bases.`,
			20000
		);
		this.data.oldPropertiesTold = true;
		await this.save();
	}

	/**
	 * Renames a note property, or gives it back its default; or changes the prefix. Notes with the name it had
	 * still work: the Rename old landmark properties command updates them.
	 */
	async renameNoteProperty(key: NotePropertyKey | "prefix", name: string): Promise<string | null> {
		const problem = key === "prefix" ? setNotePrefix(this.data, name) : renameNoteProperty(this.data, key, name);
		if (problem) return problem;
		await this.save();
		this.noteIndex.rebuild();
		return null;
	}

	async save(): Promise<void> {
		setToolbarPlace(this.data.toolbar);
		setMouseButtons(this.data);
		setLook(this.data.look);
		setMeasuring(this.data);
		setNoteProperties(this.data.noteProperties, this.data.formerNoteProperties, this.data.notePrefix);
		await this.saveData(this.data);
	}

	/** The scene the cursor is in, in the active note: or its first scene. */
	private sceneAtCursor(): SceneTarget | null {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		const file = view?.file;
		if (!view || !file) return null;
		const fences = findSceneFences(view.editor.getValue());
		if (fences.length === 0) return null;
		const line = view.editor.getCursor().line;
		const fence = fences.find((f) => line >= f.open && line <= f.close) ?? fences[0];
		return { file, index: fence.index };
	}

	/** The scene the active tab shows, when it's a scene tab. */
	private sceneInActiveTab(): SceneTarget | null {
		const view = this.app.workspace.getActiveViewOfType(SceneView);
		const state = view?.getState();
		const file = typeof state?.note === "string" ? this.app.vault.getFileByPath(state.note) : null;
		return file ? { file, index: Number(state?.index) || 0 } : null;
	}

	// --------------------------------------------------------------- the editor

	/**
	 * Opens the scene editor on a scene, as the settings say: a dialog, a window or a
	 * tab. A tab or window already on that scene is shown rather than opened twice, so
	 * two editors never disagree about one scene.
	 */
	async editScene(target: SceneTarget | EditorState): Promise<void> {
		const mode = this.data.editorMode;
		if (mode === "modal") {
			new SceneEditorModal(this.app, this, target).open();
			return;
		}
		const at = "draft" in target ? target.target : target;
		const open = this.app.workspace.getLeavesOfType(EDITOR_VIEW_TYPE).find((leaf) => {
			const shown = leaf.view instanceof SceneEditorView ? leaf.view.target : null;
			return shown?.file === at.file && shown.index === at.index;
		});
		if (open && !("draft" in target)) {
			await this.app.workspace.revealLeaf(open);
			return;
		}
		if ("draft" in target) this.pendingRestore = target;
		const leaf = this.newEditorLeaf(mode);
		const state: EditorViewState = { note: at.file.path, index: at.index };
		try {
			await leaf.setViewState({ type: EDITOR_VIEW_TYPE, state, active: true });
		} finally {
			this.pendingRestore = null;
		}
		await this.app.workspace.revealLeaf(leaf);
	}

	private newEditorLeaf(mode: EditorMode): WorkspaceLeaf {
		if (mode === "window") {
			return openFloatingOverFullScreen(() => this.app.workspace.openPopoutLeaf({ size: EDITOR_WINDOW_SIZE }), EDITOR_WINDOW_SIZE);
		}
		return this.app.workspace.getLeaf("tab");
	}

	takeEditorRestore(): EditorState | null {
		const restore = this.pendingRestore;
		this.pendingRestore = null;
		return restore;
	}

	openNote(file: TFile): void {
		void this.app.workspace.getLeaf(false).openFile(file);
	}

	/**
	 * An editor tab or window closed with unsaved changes, which nothing can stop. So
	 * the question comes straight after: Save them to the note, Discard them, or Keep
	 * editing, which opens the editor again just as it was.
	 */
	unsavedEditorClosed(state: EditorState): void {
		void (async () => {
			const name = state.target.file.basename;
			const choice = await askUnsaved(this.app, `The scene editor closed with unsaved changes to the scene in ${name}.`);
			if (choice === "keep") {
				await this.editScene(state);
			} else if (choice === "save") {
				let result: Awaited<ReturnType<typeof writeSceneToNote>> = { kind: "saved", index: state.target.index, source: state.readSource };
				if (!sameScene(state.draft, state.saved)) {
					result = await writeSceneToNote(this.app, state.target, state.readSource, state.draft);
					if (
						result.kind === "changed" &&
						(await askConfirm(this.app, {
							title: "Save over the note's changes?",
							message: `The scene was changed in ${name} since the editor opened it. Saving replaces those changes with the editor's.`,
							confirm: "Save over them",
							destructive: true,
						}))
					) {
						result = await writeSceneToNote(this.app, state.target, state.readSource, state.draft, true);
					}
				}
				if (result.kind === "saved" && !sameNotes(state.notes, state.savedNotes)) {
					const { failed } = await writeNotes(this.app, state.target.file, state.notes, state.savedNotes);
					if (failed.length) new Notice(`Couldn't save some landmark notes: ${failed.join(" ")}`);
				}
				if (result.kind === "saved") {
					new Notice(`Saved the scene in ${name}.`);
				} else {
					// Not saved: back to the editor, rather than losing the changes.
					new Notice(result.kind === "missing" ? `${name} has no scene here anymore. The editor is open again with your changes.` : "Not saved. The editor is open again with your changes.");
					await this.editScene(state);
				}
			}
		})();
	}

	/** What exporting and importing scenes need. */
	private exchangeHost(): SceneExchangeHost {
		return {
			app: this.app,
			noteIndex: this.noteIndex,
			exportsFolder: () => this.exportsFolder(),
			drawingsFolder: () => this.drawingsFolder(),
			vectorsFolder: () => normalizePath(anvilSubfolderOf(this.data.folder, "vectors")),
			rasterFolder: () => normalizePath(anvilSubfolderOf(this.data.folder, "raster")),
			definitions: () => {
				const { units, timeUnits, travel, terrains, gridPresets } = this.data;
				return { units, timeUnits, travel, terrains, grids: gridPresets };
			},
			applyDefinitions: async (definitions) => {
				Object.assign(this.data, { units: definitions.units, timeUnits: definitions.timeUnits, travel: definitions.travel, terrains: definitions.terrains });
				await this.save();
			},
		};
	}

	/** Where new drawings go: the Anvil folder's Drawings. */
	drawingsFolder(): string {
		return normalizePath(anvilSubfolderOf(this.data.folder, "drawings"));
	}

	/** Where exports go: the Anvil folder's Exports. */
	exportsFolder(): string {
		return normalizePath(anvilSubfolderOf(this.data.folder, "exports"));
	}

	/**
	 * Where samples are offered to go: a folder of their own in Samples, in the Anvil
	 * folder, so they don't mix with other plugins' samples and can move with it.
	 */
	samplesFolder(): string {
		return normalizePath(`${anvilSubfolderOf(this.data.folder, "samples")}/${SAMPLES_FOLDER}`);
	}

	// ------------------------------------------------------------ the Anvil folder

	/**
	 * Anvil-Tools owns the Anvil folder. While this plugin follows it, a change there is
	 * taken up here, and this plugin's own files move (anvil-kit's AnvilFolderFollower):
	 * Drawings and its samples' folder in Samples. Exports stay; Images is shared.
	 */
	private setUpTools(): void {
		this.folders = new AnvilFolderFollower({
			plugin: this,
			pluginName: "Anvil-Landmarks",
			folder: () => this.data.folder,
			setFolder: (folder) => (this.data.folder = folder),
			usesToolsFolder: () => this.data.useToolsFolder,
			setUsesToolsFolder: (on) => (this.data.useToolsFolder = on),
			save: () => this.save(),
			palette: this.palette,
			ownFolders: (root) => [
				{ name: ANVIL_SUBFOLDERS.drawings, path: anvilSubfolderOf(root, "drawings") },
				// The samples' folder, and the one they had before 1.12.
				{ name: `${ANVIL_SUBFOLDERS.samples}/${SAMPLES_FOLDER}`, path: `${anvilSubfolderOf(root, "samples")}/${SAMPLES_FOLDER}` },
				{ name: `${ANVIL_SUBFOLDERS.samples}/${SAMPLES_ROOT}`, path: `${anvilSubfolderOf(root, "samples")}/${SAMPLES_ROOT}` },
			],
			refresh: () => {
				if (this.settingsTab?.containerEl.isShown()) this.settingsTab.update();
			},
		});
		onApi<AnvilToolsApi>(this, TOOLS_PLUGIN_ID, TOOLS_API_VERSION, (api) => {
			this.folders.toolsChanged(api);
			if (this.settingsTab?.containerEl.isShown()) this.settingsTab.update();
		});
	}

	/** Anvil-Tools' API while it runs: fonts and their characters come from it. */
	get tools(): AnvilToolsApi | null {
		return this.folders?.tools ?? null;
	}

	/**
	 * The suite's palette: named colors every color field offers, kept in the Anvil
	 * folder and shared with every Anvil plugin (anvil-kit's PaletteStore).
	 */
	palette!: PaletteStore;
	/** The palette as last seen, to tell what a change changed. Null until it's first read. */
	private knownColors: PaletteColor[] | null = null;

	private setUpPalette(): void {
		this.palette = this.addChild(new PaletteStore(this.app, { folder: () => cleanAnvilFolder(this.data.folder) }));
		setColorPalette(this.palette);
		this.register(() => setColorPalette(null));
		this.register(this.palette.onChange((colors) => this.paletteChanged(colors)));
	}

	/**
	 * The palette changed, here or in another plugin or on another device. Scenes draw
	 * it through CSS variables, so they follow by themselves. A color deleted is written
	 * into the vault's look and grid presets; scenes keep their fallbacks. Settings
	 * redraw when the list changed, not while a color is being picked.
	 */
	private paletteChanged(colors: PaletteColor[]): void {
		setPaletteColors(colors);
		const before = this.knownColors;
		this.knownColors = colors;
		// No file is a palette not there yet (Sync, a folder moving), not one emptied.
		if (before && this.app.vault.getFileByPath(this.palette.path)) {
			const ids = new Set(colors.map((c) => c.id));
			let baked = false;
			for (const gone of before.filter((c) => !ids.has(c.id))) {
				if (bakeColorIn(this.data.look, this.data.gridPresets, gone)) baked = true;
			}
			if (baked) {
				setLook(this.data.look);
				void this.save();
			}
		}
		const list = (cs: PaletteColor[]): string => JSON.stringify(cs.map((c) => [c.id, c.name]));
		if (list(before ?? []) !== list(colors) && this.settingsTab?.containerEl.isShown()) this.settingsTab.update();
	}

	/** What a window onto a scene needs: the vault, the note landmarks, and opening and editing scenes. */
	private windowHost(): WindowHost {
		return {
			app: this.app,
			noteIndex: this.noteIndex,
			openInTab: (file, index) => this.openInTab(file, index),
			editScene: Platform.isMobile ? null : (target) => void this.editScene(target),
			setStatus: (target, ref, landmark, status) => void this.setLandmarkStatus(target, ref, landmark, status),
			copyLink: (target, ref, landmark) => void this.copyLandmarkLink(target, ref, landmark),
		};
	}

	/**
	 * Copies a link that opens the scene's tab on a landmark. A block landmark without an
	 * id is given one from its label, and a scene past its note's first one too, written
	 * into the block, so the link keeps finding them.
	 */
	async copyLandmarkLink(target: SceneTarget, ref: LandmarkRef, landmark: BlockLandmark): Promise<void> {
		const link: LandmarkLink = { sceneNote: target.file.path, scene: "", landmark: "", landmarkNote: "" };
		if (ref.kind === "note") link.landmarkNote = (landmark as NoteLandmark).note ?? landmark.link;
		let problem = "";
		await this.app.vault.process(target.file, (text) => {
			const taken = findSceneFences(text).map((f) => {
				const { block } = readSceneBlock(f.source);
				return block?.kind === "scene" ? block.id : "";
			});
			const result = changeScene(text, target.index, (scene) => {
				if (!this.noteIndex.isFirstScene(target.file.path, target.index) && !scene.id) scene.id = sceneIdFor(target.index, taken);
				link.scene = scene.id;
				if (ref.kind === "note") return;
				const same = (l: BlockLandmark): boolean => JSON.stringify(l.shape) === JSON.stringify(landmark.shape) && l.label === landmark.label;
				const found = scene.landmarks[ref.index] && same(scene.landmarks[ref.index]) ? scene.landmarks[ref.index] : scene.landmarks.find(same);
				if (!found) {
					problem = "The landmark has changed since the popup opened. Try again.";
					return;
				}
				if (!found.id) found.id = freeLandmarkId(scene, found.label || landmarkName(found));
				link.landmark = found.id;
			});
			if ("problem" in result) {
				problem = result.problem;
				return text;
			}
			return problem ? text : result.text;
		});
		if (problem) return void new Notice(problem);
		await navigator.clipboard.writeText(landmarkLinkUrl(this.app.vault.getName(), link));
		new Notice(`Link to ${landmarkName(landmark)} copied.`);
	}

	/**
	 * An overlay moved or resized on a live map, written into its scene block: found by
	 * name, and left alone if it's locked or gone.
	 */
	async changeOverlay(target: SceneTarget, name: string, change: { corner?: Corner; offset?: Point; width?: number; turned?: number }): Promise<void> {
		let problem = "";
		await processNote(this.app, target.file, (text) => {
			const result = changeScene(text, target.index, (scene) => {
				const overlay = scene.overlays.find((o) => o.name === name);
				if (!overlay || overlay.locked) {
					problem = overlay ? `${name} is locked, so it stays where it is.` : `The scene has no overlay called ${name} anymore.`;
					return;
				}
				Object.assign(overlay, change);
			});
			if ("problem" in result) {
				problem = result.problem;
				return text;
			}
			return problem ? text : result.text;
		});
		if (problem) new Notice(problem);
	}

	/** Opens what a landmark link asks for: its scene in the scene's tab, on the landmark. */
	async openLandmarkLink(params: Record<string, string | undefined>): Promise<void> {
		const link = readLandmarkLink(params);
		if (!link) return void new Notice("Anvil-Landmarks couldn't open the link: it's missing its scene or its landmark. Copy the link from the landmark again.");
		const file = this.app.vault.getFileByPath(link.sceneNote);
		if (!file) return void new Notice(`Anvil-Landmarks couldn't open the link: its scene is in "${link.sceneNote}", which isn't in the vault. Copy the link from the landmark again.`);
		const found = await sceneIn(this.app, file, link.scene);
		if (!found) {
			return void new Notice(`Anvil-Landmarks couldn't open the link: ${file.basename} has no ${link.scene ? `scene with the id "${link.scene}"` : "scene"}.`);
		}
		await this.openInTab(file, found.index);
		const leaf = this.app.workspace.getLeavesOfType(SCENE_VIEW_TYPE).find((l) => {
			const state = l.getViewState().state;
			return state?.note === file.path && state.index === found.index;
		});
		if (leaf?.view instanceof SceneView) await leaf.view.showLandmark(link.landmark, link.landmarkNote);
	}

	/**
	 * Resolves or reopens a landmark where it's written: a note landmark's own
	 * anv-landmark-status, or the scene block's landmark, found again by its place.
	 */
	async setLandmarkStatus(target: SceneTarget, ref: LandmarkRef, landmark: BlockLandmark, status: ReviewStatus): Promise<void> {
		if (ref.kind === "note") {
			const note = this.app.vault.getFileByPath((landmark as NoteLandmark).note ?? landmark.link);
			if (!note) return void new Notice("The landmark's note isn't in the vault anymore.");
			await this.app.fileManager.processFrontMatter(note, (fm: Record<string, unknown>) => {
				renameOldProperties(fm);
				fm[NOTE_PROPERTIES.status] = status;
			});
			return;
		}
		let problem = "";
		await this.app.vault.process(target.file, (text) => {
			const result = changeScene(text, target.index, (scene) => {
				// The landmark the popup was opened on: at its index, if it's still the same one there.
				const same = (l: BlockLandmark): boolean => JSON.stringify(l.shape) === JSON.stringify(landmark.shape) && l.label === landmark.label;
				const found = same(scene.landmarks[ref.index] ?? landmark) && scene.landmarks[ref.index] ? scene.landmarks[ref.index] : scene.landmarks.find(same);
				if (found) found.status = status;
				else problem = "The landmark has changed since the popup opened. Try again.";
			});
			if ("problem" in result) {
				problem = result.problem;
				return text;
			}
			return result.text;
		});
		if (problem) new Notice(problem);
	}

	/** What Anvil-Landmarks offers the suite: windows onto scenes, drawn anywhere, and the vault's units. */
	private publishApi(): void {
		const api: AnvilLandmarksApi = {
			plugin: LANDMARKS_PLUGIN_ID,
			pluginVersion: this.manifest.version,
			apiVersion: LANDMARKS_API_VERSION,
			render: (el, spec, sourcePath, owner) => void drawWindow(this.windowHost(), el, spec, sourcePath, owner),
			units: () => unitsApi(measuring),
			onUnitsChanged: (callback, owner) => owner.register(onMeasuringChange(callback)),
		};
		publishApi(this, api);
	}

	/**
	 * Downloads the sample scenes this version was built with and installs them:
	 * pictures into the chosen folder, then the notes. A file already at a path is
	 * kept, never replaced.
	 */
	async installSamples(folder: string): Promise<SampleReport> {
		const version = this.manifest.version;
		if (SAMPLE_FILES.length === 0) throw new Error("this build has no samples to install.");
		// Checked against the fingerprints this very build took, so a file that isn't
		// the one published with this version is refused, and nothing is installed.
		const entries = await Promise.all(
			SAMPLE_FILES.map(async ([path, hash]): Promise<SampleFile> => {
				const response = await requestUrl({ url: sampleFileUrl(version, path), throw: false });
				if (response.status === 404) throw new Error(`no samples are published for version ${version}.`);
				if (response.status >= 400) throw new Error(`GitHub answered with status ${response.status}.`);
				if ((await sha256Hex(response.arrayBuffer)) !== hash) {
					throw new Error("the samples downloaded don't match the ones published with this version, so nothing was installed.");
				}
				return { path, data: new Uint8Array(response.arrayBuffer) };
			})
		);
		return this.writeSamples(entries, folder);
	}

	/** Writes downloaded samples into the vault: pictures first, so the scenes find them. */
	async writeSamples(entries: SampleFile[], folder: string): Promise<SampleReport> {
		const plan = planSamples(entries, folder);
		const report: SampleReport = { written: 0, kept: [] };
		for (const entry of [...plan.files, ...plan.notes]) {
			const path = normalizePath(entry.path);
			if (this.app.vault.getAbstractFileByPath(path)) {
				report.kept.push(path);
				continue;
			}
			await ensureFolder(this.app, path.slice(0, path.lastIndexOf("/")));
			await this.app.vault.createBinary(path, entry.data.slice().buffer);
			report.written++;
		}
		return report;
	}

	/**
	 * The toolbar's More menu for a scene in a note, as its own tab has it: the sidebar
	 * and exporting. `withTarget` finds which block it is first.
	 */
	private blockActions(withTarget: (run: (target: SceneTarget) => void) => void): ViewerAction[] {
		return [
			{ title: "Show scene in sidebar", icon: "panel-right", run: () => withTarget((t) => void this.showSidebar(t)) },
			{ title: "Export scene", icon: "download", run: () => withTarget((t) => new ExportSceneModal(this.exchangeHost(), t.file, t.index).open()) },
			{ title: "Export scene to Canvas", icon: "layout-dashboard", run: () => withTarget((t) => new CanvasExportModal(this.exchangeHost(), t.file, t.index).open()) },
		];
	}

	/** Which scene block in its note a drawn block is: by its line, or failing that its text. */
	private async blockTarget(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<SceneTarget | null> {
		const file = this.app.vault.getFileByPath(ctx.sourcePath);
		if (!file) return null;
		// A block just drawn may not know its line yet: it does once it's on the page.
		let line = ctx.getSectionInfo(el)?.lineStart;
		for (let tries = 0; line === undefined && tries < 10; tries++) {
			await new Promise((resolve) => el.win.setTimeout(resolve, 50));
			line = ctx.getSectionInfo(el)?.lineStart;
		}
		// The open editor's text, not the file's: right after a save the file can lag behind it.
		const fences = findSceneFences(await currentText(this.app, file));
		const byText = fences.filter((f) => f.source.trim() === source.trim());
		const fence =
			fences.find((f) => f.open === line) ??
			// By its text only when that's unmistakable: two blocks can be the same.
			(byText.length === 1 ? byText[0] : undefined) ??
			(line === undefined && byText.length === 0 ? fences[0] : undefined);
		return fence ? { file, index: fence.index } : null;
	}

	/** Opens a scene in its own tab, or shows the tab it's already open in. */
	async openInTab(file: TFile, index: number): Promise<void> {
		const open = this.app.workspace.getLeavesOfType(SCENE_VIEW_TYPE).find((leaf) => {
			const state = leaf.getViewState().state;
			return state?.note === file.path && state.index === index;
		});
		if (open) {
			await this.app.workspace.revealLeaf(open);
			return;
		}
		const leaf = this.app.workspace.getLeaf("tab");
		const state: SceneViewState = { note: file.path, index };
		await leaf.setViewState({ type: SCENE_VIEW_TYPE, state, active: true });
	}
}

