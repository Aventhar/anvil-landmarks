/**
 * A Landmarks view for Obsidian Bases: the base's results, shown as landmarks on a
 * scene. The base's filters decide what shows: unvisited places, plants due for
 * water, open review comments. See DESIGN.md, "Obsidian Bases".
 *
 * The scene is the one the view's options name, or the one most results are on. Each
 * result that's a note landmark on it shows where its landmark- properties put it;
 * the scene's own block landmarks show too if the options say so. A toolbar button
 * makes a new note at a clicked spot, through Bases' own new-note flow, with
 * anv-landmark-on and anv-landmark-at filled in, and dragging a note's landmark moves it,
 * rewriting its place.
 */

import { BasesAllOptions, BasesEntry, BasesPropertyId, BasesView, BasesViewConfig, Notice, QueryController, TFile, debounce } from "obsidian";
import { sceneLinkParts } from "../scene/scene-link";
import { sceneNoteOf } from "../view/note-index";
import { SceneViewer } from "../view/viewer";
import { SceneTarget } from "../editor/save";
import { WindowHost, sceneIn } from "../window";
import { BaseRow, baseNotes, chooseScene, labelText, newNoteProperties, notShown } from "./base-plan";
import { renameOldProperties, writePlace } from "../scene/note-landmark";
import { LandmarkShape } from "../scene/types";

export const BASES_VIEW_ID = "anvil-landmarks-scene";

const OPTION = { scene: "scene", label: "label", icon: "icon", own: "ownLandmarks" } as const;

/** The view's options, in the base's view settings. */
export function sceneBaseOptions(): BasesAllOptions[] {
	return [
		{
			type: "file",
			key: OPTION.scene,
			displayName: "Scene",
			placeholder: "The scene most results are on",
			filter: (file: TFile) => file.extension === "md",
		},
		{ type: "property", key: OPTION.label, displayName: "Label", placeholder: "The note's own" },
		{ type: "property", key: OPTION.icon, displayName: "Icon", placeholder: "The note's own" },
		{ type: "toggle", key: OPTION.own, displayName: "Show the scene's own landmarks", default: false },
	];
}

export class SceneBaseView extends BasesView {
	type = BASES_VIEW_ID;
	private viewer: SceneViewer | null = null;
	/** The scene shown, by path, to redraw when it or its notes change. */
	private shownPath: string | null = null;
	/** Bumped with each draw, so a slow read never draws over a newer one. */
	private drawing = 0;

	constructor(
		controller: QueryController,
		private holderEl: HTMLElement,
		private host: WindowHost
	) {
		super(controller);
		this.app = host.app;
	}

	onload(): void {
		this.holderEl.addClass("anvil-landmarks", "lm-base-view");
		const redraw = debounce(() => void this.draw(), 200, true);
		this.host.noteIndex.onChange((scenes) => {
			if (this.shownPath && scenes.has(this.shownPath)) redraw();
		}, this);
		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (file.path === this.shownPath) redraw();
			})
		);
	}

	onDataUpdated(): void {
		void this.draw();
	}

	/** The note the options name for the scene, as a path or a link. */
	private chosenScene(config: BasesViewConfig): TFile | null {
		const value = config.get(OPTION.scene);
		const text = typeof value === "string" ? sceneLinkParts(value).note : "";
		if (!text) return null;
		const file = this.app.vault.getFileByPath(text) ?? this.app.metadataCache.getFirstLinkpathDest(text, "");
		return file instanceof TFile ? file : null;
	}

	/** The scene id the options name after a #, when they name `file`; "" for its first scene. */
	private chosenSceneId(config: BasesViewConfig, file: TFile): string {
		const value = config.get(OPTION.scene);
		return typeof value === "string" && this.chosenScene(config)?.path === file.path ? sceneLinkParts(value).scene : "";
	}

	private rows(label: BasesPropertyId | null, icon: BasesPropertyId | null): BaseRow[] {
		const textOf = (entry: BasesEntry, property: BasesPropertyId | null): string => {
			const value = property ? entry.getValue(property) : null;
			return value && value.isTruthy() ? value.toString() : "";
		};
		return this.data.data.map((entry) => {
			const cache = this.app.metadataCache.getFileCache(entry.file);
			const scene = cache ? sceneNoteOf(this.app, entry.file, cache) : null;
			return { path: entry.file.path, scene: scene?.path ?? null, label: labelText(textOf(entry, label)), icon: textOf(entry, icon) };
		});
	}

	private async draw(): Promise<void> {
		const turn = ++this.drawing;
		const config = this.config;
		const rows = this.rows(config.getAsPropertyId(OPTION.label), config.getAsPropertyId(OPTION.icon));
		const chosen = this.chosenScene(config);
		const path = chooseScene(rows, chosen?.path ?? null);
		const file = path ? this.app.vault.getFileByPath(path) : null;
		const found = file ? await sceneIn(this.app, file, this.chosenSceneId(config, file)) : null;
		if (turn !== this.drawing) return;

		const camera = this.viewer?.currentCamera() ?? null;
		if (this.viewer) this.removeChild(this.viewer);
		this.viewer = null;
		this.holderEl.empty();
		this.shownPath = file?.path ?? null;
		if (!file || !found) {
			this.holderEl.createDiv({
				cls: "lm-viewer-notice",
				text: !path
					? "None of these results is a landmark on a scene. Pick a scene in this view's options, or filter for notes with anv-landmark-on."
					: `${file?.basename ?? path} has no scene. Pick a note with a scene in this view's options.`,
			});
			return;
		}

		const notes = baseNotes(this.host.noteIndex.forScene(file.path, found.index, found.scene.id).landmarks, rows);
		const scene = { ...found.scene, landmarks: config.get(OPTION.own) === true ? found.scene.landmarks : [] };
		const target: SceneTarget = { file, index: found.index };
		// Properties take wikilinks, whatever the vault's link style.
		const link = `[[${this.app.metadataCache.fileToLinktext(file, "")}]]`;
		this.viewer = this.addChild(
			new SceneViewer(this.holderEl, {
				app: this.app,
				scene,
				sourcePath: file.path,
				inTab: true,
				camera,
				notes,
				openInTab: () => void this.host.openInTab(file, found.index),
				edit: this.host.editScene ? () => this.host.editScene?.(target) : undefined,
				sidebar: () => this.host.showSidebar(target),
				moveNote: (note, shape, place) => void this.moveNote(note, shape, place),
				addNote: (at) => {
					void this.createFileForView(undefined, (frontmatter: Record<string, unknown>) => {
						Object.assign(frontmatter, newNoteProperties(link, at));
					});
				},
			})
		);
		const hidden = notShown(rows, notes);
		if (hidden) {
			this.holderEl.createDiv({
				cls: "lm-base-note",
				text: `${hidden === 1 ? "1 result isn't a landmark" : `${hidden} results aren't landmarks`} on ${file.basename}, so ${hidden === 1 ? "it isn't" : "they aren't"} shown.`,
			});
		}
	}

	/** A note landmark dragged to a new place: its anv-landmark-at (or -area, -path) rewritten, nothing else. */
	private async moveNote(path: string, shape: LandmarkShape, place: number): Promise<void> {
		const file = this.app.vault.getFileByPath(path);
		if (!file) return;
		try {
			// On one of several scenes, only that scene's entry moves.
			await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
				renameOldProperties(frontmatter);
				writePlace(frontmatter, shape, place);
			});
		} catch (error) {
			console.error(`Anvil-Landmarks: moving the landmark in ${path} failed`, error);
			new Notice(`Couldn't move ${file.basename}: its properties couldn't be written.`);
			void this.draw();
		}
	}
}
