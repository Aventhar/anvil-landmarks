/**
 * A scene in its own tab: the same viewer, filling the tab, where the wheel zooms.
 * It remembers the note and which scene block in it, follows the note when it's
 * renamed, and redraws when it changes, keeping where you were looking.
 */

import { ItemView, Menu, Notice, TFile, ViewStateResult, WorkspaceLeaf } from "obsidian";
import { findFocus } from "../window-plan";
import { findSceneFences } from "../scene/fences";
import { readSceneBlock } from "../scene/read";
import { viewed } from "../scene/view-settings";
import { BlockLandmark, Corner, Point, ReviewStatus, Scene } from "../scene/types";
import { LandmarkRef } from "./landmarks";
import { Camera } from "./camera";
import { SceneViewer } from "./viewer";
import { FogHost, ViewerAction } from "./viewer-types";
import { NoteLandmarkIndex } from "./note-index";

export const SCENE_VIEW_TYPE = "anvil-landmarks-scene";

export interface SceneViewState extends Record<string, unknown> {
	/** The note holding the scene. Not `file`: tools that tidy tabs read that as the file a tab shows, and two scenes in one note would look like duplicates. */
	note: string;
	/** Which scene block in the note, from 0. */
	index: number;
}

export class SceneView extends ItemView {
	private state: SceneViewState = { note: "", index: 0 };
	private viewer: SceneViewer | null = null;
	/** The scene shown, so its note landmarks can be drawn again on their own. */
	private scene: Scene | null = null;
	/** A landmark a link asked for: shown close up the next time the scene is drawn. */
	private asked: { landmark: string; landmarkNote: string } | null = null;

	/** `edit` opens the scene editor on a scene: given on desktop only. */
	constructor(
		leaf: WorkspaceLeaf,
		private noteIndex: NoteLandmarkIndex,
		private edit?: (file: TFile, index: number) => void,
		private sidebar?: (file: TFile, index: number) => void,
		private exportScene?: (file: TFile, index: number) => void,
		private setStatus?: (target: { file: TFile; index: number }, ref: LandmarkRef, landmark: BlockLandmark, status: ReviewStatus) => void,
		private exportCanvas?: (file: TFile, index: number) => void,
		private fog?: (file: TFile, index: number) => FogHost,
		private copyLink?: (target: { file: TFile; index: number }, ref: LandmarkRef, landmark: BlockLandmark) => void,
		private changeOverlay?: (target: { file: TFile; index: number }, name: string, change: { corner?: Corner; offset?: Point; width?: number; turned?: number }) => void
	) {
		super(leaf);
	}

	/** The tab's own menu: the scene's actions, export among them. */
	onPaneMenu(menu: Menu, source: string): void {
		const file = this.app.vault.getFileByPath(this.state.note);
		if (file) {
			const { edit } = this;
			const { index } = this.state;
			if (edit) menu.addItem((item) => item.setSection("action").setTitle("Edit scene").setIcon("pencil").onClick(() => edit(file, index)));
			for (const action of this.moreActions(file, index)) {
				menu.addItem((item) => item.setSection("action").setTitle(action.title).setIcon(action.icon).onClick(() => action.run()));
			}
		}
		super.onPaneMenu(menu, source);
	}

	/** What the toolbar's More menu and the tab's menu offer: the sidebar, and exporting. */
	private moreActions(file: TFile, index: number): ViewerAction[] {
		const { sidebar, exportScene, exportCanvas } = this;
		const actions: ViewerAction[] = [];
		if (sidebar) actions.push({ title: "Show scene in sidebar", icon: "panel-right", run: () => sidebar(file, index) });
		if (exportScene) actions.push({ title: "Export scene", icon: "download", run: () => exportScene(file, index) });
		if (exportCanvas) actions.push({ title: "Export scene to Canvas", icon: "layout-dashboard", run: () => exportCanvas(file, index) });
		return actions;
	}

	getViewType(): string {
		return SCENE_VIEW_TYPE;
	}

	getDisplayText(): string {
		const file = this.app.vault.getFileByPath(this.state.note);
		return file ? file.basename : "Scene";
	}

	getIcon(): string {
		return "map";
	}

	getState(): Record<string, unknown> {
		return { ...this.state };
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const next = state as Partial<SceneViewState> | null;
		if (typeof next?.note === "string") {
			this.state = { note: next.note, index: Number.isInteger(next.index) ? Number(next.index) : 0 };
			await this.draw(null);
			this.retitle();
		}
		await super.setState(state, result);
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass("anvil-landmarks", "lm-scene-view");
		// Notes are on the first scene in the note they name, or the one whose id they name.
		this.noteIndex.onChange((scenes) => {
			const viewer = this.viewer;
			if (viewer && this.scene && scenes.has(this.state.note)) viewer.showLandmarks(this.scene, null, this.noteIndex.forScene(this.state.note, this.state.index, this.scene.id).landmarks);
		}, this);
		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (file.path === this.state.note) void this.draw(this.viewer?.currentCamera() ?? null);
			})
		);
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				if (oldPath !== this.state.note) return;
				this.state.note = file.path;
				this.app.workspace.requestSaveLayout();
				this.retitle();
			})
		);
		await this.draw(null);
	}

	/**
	 * Names the tab and its header after the note. Obsidian draws the header as the
	 * view opens, before it knows which note it shows, and doesn't redraw its title.
	 */
	private retitle(): void {
		(this.leaf as unknown as { updateHeader?: () => void }).updateHeader?.();
		this.containerEl.querySelector(".view-header-title")?.setText(this.getDisplayText());
	}

	async onClose(): Promise<void> {
		this.clearViewer();
	}

	private clearViewer(): void {
		if (this.viewer) this.removeChild(this.viewer);
		this.viewer = null;
		this.contentEl.empty();
	}

	private async draw(camera: Camera | null): Promise<void> {
		const file = this.app.vault.getFileByPath(this.state.note);
		if (!(file instanceof TFile)) {
			this.clearViewer();
			if (this.state.note) this.contentEl.createDiv({ cls: "lm-viewer-notice lm-viewer-notice-error", text: `The note "${this.state.note}" isn't in the vault anymore.` });
			return;
		}
		const text = await this.app.vault.cachedRead(file);
		const fence = findSceneFences(text)[this.state.index];
		this.clearViewer();
		if (!fence) {
			this.contentEl.createDiv({ cls: "lm-viewer-notice lm-viewer-notice-error", text: `${file.basename} has no scene here anymore.` });
			return;
		}
		const { block, problems } = readSceneBlock(fence.source);
		if (!block || block.kind !== "scene") {
			const reason = problems.find((p) => p.severity === "error")?.message ?? "This block shows another note's scene. Open that note's scene instead.";
			this.contentEl.createDiv({ cls: "lm-viewer-notice lm-viewer-notice-error", text: reason });
			return;
		}
		const index = fence.index;
		const edit = this.edit;
		this.scene = viewed(block);
		const notes = this.noteIndex.forScene(file.path, index, block.id).landmarks;
		const asked = this.asked;
		this.asked = null;
		const focus = asked
			? asked.landmarkNote
				? ((i) => (i >= 0 ? { kind: "note" as const, index: i } : null))(notes.findIndex((n) => n?.note === asked.landmarkNote))
				: findFocus(block, notes, asked.landmark)
			: null;
		if (asked && !focus) new Notice(`${file.basename} has no landmark "${asked.landmarkNote || asked.landmark}" on this scene anymore.`);
		this.viewer = this.addChild(
			new SceneViewer(this.contentEl, {
				app: this.app,
				scene: this.scene,
				sourcePath: file.path,
				inTab: true,
				camera,
				edit: edit ? () => edit(file, index) : undefined,
				more: this.moreActions(file, index),
				notes,
				start: focus ? { focus, zoom: null, study: null, closeUp: true } : undefined,
				copyLink: this.copyLink ? (ref, landmark) => this.copyLink?.({ file, index }, ref, landmark) : undefined,
				overlayMoved: this.changeOverlay
					? (i, place) => {
							const name = block.overlays[i]?.name;
							if (place && name) this.changeOverlay?.({ file, index }, name, place);
						}
					: undefined,
				overlayStretched: this.changeOverlay
					? (i, width) => {
							const name = block.overlays[i]?.name;
							if (name) this.changeOverlay?.({ file, index }, name, { width });
						}
					: undefined,
				overlayTurned: this.changeOverlay
					? (i, turned) => {
							const name = block.overlays[i]?.name;
							if (name) this.changeOverlay?.({ file, index }, name, { turned });
						}
					: undefined,
				setStatus: this.setStatus ? (ref, landmark, status) => this.setStatus?.({ file, index }, ref, landmark, status) : undefined,
				fog: this.fog?.(file, index),
			})
		);
		this.viewer.sceneIndex = index;
	}

	/** Shows a landmark close up and ringed, as a link to it asks: by id or label, or by its note's path. */
	async showLandmark(landmark: string, landmarkNote: string): Promise<void> {
		this.asked = { landmark, landmarkNote };
		await this.draw(null);
	}

	/** The note and scene this tab shows, for the scene sidebar to follow. */
	shows(): SceneViewState {
		return { ...this.state };
	}
}
