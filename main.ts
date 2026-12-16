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
import { SceneTarget, askUnsaved, writeSceneToNote } from "./src/editor/save";
import { openFloatingOverFullScreen } from "./src/editor/window-float";
import { EditorMode, LandmarksData, defaultData, migrateData } from "./src/settings";
import { AnvilToolsApi, TOOLS_API_VERSION, TOOLS_PLUGIN_ID } from "./src/kit/contracts/tools";
import { anvilSubfolderOf } from "./src/kit/folders";
import { getApi } from "./src/kit/registry";
import { SampleFile, planSamples, sampleFileUrl, sha256Hex } from "./src/samples";
import { SampleReport } from "./src/samples-modal";
import { findSceneFences } from "./src/scene/fences";
import { SCENE_BLOCK_LANGUAGE, readSceneBlock } from "./src/scene/read";
import { Problem } from "./src/scene/types";
import { SCENE_VIEW_TYPE, SceneView, SceneViewState } from "./src/view/scene-view";
import { SceneViewer, setToolbarPlace } from "./src/view/viewer";
import { LandmarksSettingTab } from "./src/settings-tab";

/**
 * Every sample file this build was made with, as [path from examples/, SHA-256],
 * written in by esbuild from the source (scripts/sample-files.mjs).
 */
declare const SAMPLE_FILES: Array<[string, string]>;

/** The scene editor's own window, as large as Anvil-Layouts' editor's. */
const EDITOR_WINDOW_SIZE = { width: 1280, height: 860 };

export default class AnvilLandmarksPlugin extends Plugin {
	data: LandmarksData = defaultData();
	private settingTab!: LandmarksSettingTab;
	/** Unsaved changes for the editor tab being opened to keep editing them. */
	private pendingRestore: EditorState | null = null;

	async onload(): Promise<void> {
		this.data = migrateData(await this.loadData());
		setToolbarPlace(this.data.toolbar);
		// Editing is desktop first: on mobile, scenes are for viewing.
		const canEdit = !Platform.isMobile;
		const edit = canEdit ? (file: TFile, index: number) => void this.editScene({ file, index }) : undefined;

		this.registerView(SCENE_VIEW_TYPE, (leaf) => new SceneView(leaf, edit));
		this.registerView(EDITOR_VIEW_TYPE, (leaf) => new SceneEditorView(leaf, this));
		this.settingTab = new LandmarksSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);

		this.registerMarkdownCodeBlockProcessor(SCENE_BLOCK_LANGUAGE, (source, el, ctx) => {
			el.addClass("anvil-landmarks");
			const { block, problems } = readSceneBlock(source);
			if (block?.kind === "scene") {
				const child = new MarkdownRenderChild(el);
				child.addChild(
					new SceneViewer(el, {
						app: this.app,
						scene: block,
						sourcePath: ctx.sourcePath,
						inTab: false,
						openInTab: () => void this.blockTarget(source, el, ctx).then((t) => t && this.openInTab(t.file, t.index)),
						edit: canEdit ? () => void this.blockTarget(source, el, ctx).then((t) => t && this.editScene(t)) : undefined,
					})
				);
				ctx.addChild(child);
			} else if (block?.kind === "window") {
				el.createDiv({
					cls: "lm-viewer-notice",
					text: `A window onto ${block.show}. Windows onto another note's scene come in a later version of Anvil-Landmarks.`,
				});
			}
			if (problems.length) drawProblems(el, problems, block !== null);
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
	}

	async onExternalSettingsChange(): Promise<void> {
		this.data = migrateData(await this.loadData());
		setToolbarPlace(this.data.toolbar);
		if (this.settingTab.containerEl.isShown()) this.settingTab.update();
	}

	async save(): Promise<void> {
		setToolbarPlace(this.data.toolbar);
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
				let result = await writeSceneToNote(this.app, state.target, state.readSource, state.draft);
				if (result.kind === "changed" && activeWindow.confirm(`The scene was changed in ${name} since the editor opened it. Save over those changes?`)) {
					result = await writeSceneToNote(this.app, state.target, state.readSource, state.draft, true);
				}
				if (result.kind === "saved") {
					new Notice(`Saved the scene in ${name}.`);
				} else {
					// Not saved: back to the editor, rather than losing the changes.
					new Notice(result.kind === "missing" ? `${name} has no scene here any more. The editor is open again with your changes.` : "Not saved. The editor is open again with your changes.");
					await this.editScene(state);
				}
			}
		})();
	}

	/**
	 * Where samples are offered to go: Samples in the Anvil folder, which is Anvil-Tools'
	 * when it's installed. Landmarks has no Anvil folder setting of its own yet.
	 */
	samplesFolder(): string {
		const tools = getApi<AnvilToolsApi>(this.app, TOOLS_PLUGIN_ID, TOOLS_API_VERSION);
		return normalizePath(anvilSubfolderOf(tools?.anvilFolder?.() ?? "", "samples"));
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
			await this.ensureFolder(path.slice(0, path.lastIndexOf("/")));
			await this.app.vault.createBinary(path, entry.data.slice().buffer);
			report.written++;
		}
		return report;
	}

	private async ensureFolder(folder: string): Promise<void> {
		if (!folder || this.app.vault.getAbstractFileByPath(folder)) return;
		await this.ensureFolder(folder.slice(0, Math.max(0, folder.lastIndexOf("/"))));
		await this.app.vault.createFolder(folder);
	}

	/** Which scene block in its note a drawn block is: by its line, or failing that its text. */
	private async blockTarget(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<SceneTarget | null> {
		const file = this.app.vault.getFileByPath(ctx.sourcePath);
		if (!file) return null;
		const fences = findSceneFences(await this.app.vault.cachedRead(file));
		const line = ctx.getSectionInfo(el)?.lineStart;
		const fence =
			fences.find((f) => f.open === line) ?? fences.find((f) => f.source.trim() === source.trim()) ?? fences[0];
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

/** What's wrong with a block: errors in full, skipped parts folded away under a count. */
function drawProblems(el: HTMLElement, problems: Problem[], shown: boolean): void {
	const list = (parent: HTMLElement): void => {
		const ul = parent.createEl("ul");
		for (const problem of problems) {
			ul.createEl("li", {
				cls: problem.severity === "error" ? "lm-problem-error" : "",
				text: problem.where ? `${problem.where}: ${problem.message}` : problem.message,
			});
		}
	};
	if (!shown) {
		const box = el.createDiv({ cls: "lm-problems" });
		box.createDiv({ cls: "lm-problems-title", text: "This scene can't be shown" });
		list(box);
		return;
	}
	const details = el.createEl("details", { cls: "lm-problems" });
	details.createEl("summary", {
		cls: "lm-problems-title",
		text: problems.length === 1 ? "1 thing in this scene was skipped" : `${problems.length} things in this scene were skipped`,
	});
	list(details);
}
