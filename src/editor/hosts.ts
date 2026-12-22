/**
 * Where the scene editor lives: a dialog over the workspace, or a tab (a window is a
 * tab in a window of its own).
 *
 * Unsaved changes are never closed away without asking. A dialog asks before it
 * closes, with the kit's guardUnsaved: every way of closing it (Escape, its close
 * button, a click outside) comes through close(). A tab or window can't be stopped from closing, so it asks just
 * after: Save writes the changes to the note, Keep editing opens the editor again
 * with them, and only Discard lets them go.
 */

import type { Look } from "../look";
import type { LandmarkIcon } from "../scene/types";
import { App, ItemView, Modal, TFile, ViewStateResult, WorkspaceLeaf } from "obsidian";
import { EditorState, SceneEditor } from "./editor";
import { SceneTarget } from "./save";
import { guardUnsaved } from "../kit/ui/unsaved";
import { NoteLandmarkIndex } from "../view/note-index";
import { GridPreset } from "../grid-presets";

export const EDITOR_VIEW_TYPE = "anvil-landmarks-editor";

/** What the editor hosts need from the plugin. */
export interface EditorPlugin {
	app: App;
	openNote(file: TFile): void;
	/** Which notes are landmarks on which scene. */
	noteIndex: NoteLandmarkIndex;
	/** Settings, for grid presets, and saving them, and the vault's look. */
	data: { gridPresets: GridPreset[]; look: Look; recentColors: string[] };
	save(): Promise<void>;
	/** The Import fonts tool's families, for the label font. */
	fontFamilies(): string[];
	/** Where new drawings go: the Anvil folder's Drawings. */
	drawingsFolder(): string;
	/** Opens the glyph picker on an icon; `done` gets what was picked. */
	pickIcon(current: LandmarkIcon | null, done: (icon: LandmarkIcon) => void): void;
	/** A tab or window closed with unsaved changes: ask what to do with them. */
	unsavedEditorClosed(state: EditorState): void;
	/** The changes an editor tab opened to keep editing should start with, once. */
	takeEditorRestore(): EditorState | null;
}

/** A tab's saved state: the note, by path, and which scene in it. */
export interface EditorViewState extends Record<string, unknown> {
	note: string;
	index: number;
}

export class SceneEditorView extends ItemView {
	private editor: SceneEditor | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private plugin: EditorPlugin
	) {
		super(leaf);
		// The scene editor is on a page of its own, so it is never taken for a note.
		this.navigation = false;
	}

	getViewType(): string {
		return EDITOR_VIEW_TYPE;
	}

	getDisplayText(): string {
		const title = this.editor?.title ?? "Scene editor";
		return this.editor?.isDirty ? `${title} •` : title;
	}

	getIcon(): string {
		return "map-pinned";
	}

	/** The scene this tab edits, so a second tab isn't opened on it. */
	get target(): SceneTarget | null {
		return this.editor?.target ?? null;
	}

	getState(): Record<string, unknown> {
		const target = this.editor?.target;
		return target ? { note: target.file.path, index: target.index } : {};
	}

	async onOpen(): Promise<void> {
		const editor = new SceneEditor(
			this.app,
			this.plugin,
			this.contentEl,
			// This tab, with no dialog over it: Cmd+Z in a dialog is the dialog's.
			() => this.app.workspace.getActiveViewOfType(SceneEditorView) === this && this.contentEl.doc.querySelector(".modal-container") === null
		);
		this.editor = this.addChild(editor);
		// Obsidian redraws a tab's title only when asked, and asking isn't in its public API.
		editor.onTitleChange = () => (this.leaf as unknown as { updateHeader?: () => void }).updateHeader?.();
		editor.build();
		const restore = this.plugin.takeEditorRestore();
		if (restore) editor.restore(restore);
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const next = state as Partial<EditorViewState> | null;
		const file = typeof next?.note === "string" ? this.app.vault.getFileByPath(next.note) : null;
		const index = Number.isInteger(next?.index) ? Number(next?.index) : 0;
		const editor = this.editor;
		if (editor && file && !(editor.target?.file === file && editor.target.index === index)) {
			await editor.open({ file, index });
		}
		await super.setState(state, result);
	}

	async onClose(): Promise<void> {
		const unsaved = this.editor?.isDirty ? this.editor.snapshot() : null;
		if (this.editor) this.removeChild(this.editor);
		this.editor = null;
		if (unsaved) this.plugin.unsavedEditorClosed(unsaved);
	}
}

export class SceneEditorModal extends Modal {
	private editor: SceneEditor | null = null;

	constructor(
		app: App,
		private plugin: EditorPlugin,
		private start: SceneTarget | EditorState
	) {
		super(app);
		// Every way of closing it (Escape, its X, a click outside) asks first, with changes not saved.
		const guard = guardUnsaved(this, {
			changed: () => this.editor?.isDirty ?? false,
			save: async () => {
				if (!(await this.editor?.save())) return;
				guard.leave();
				this.close();
			},
			message: "This scene has changes that aren't saved.",
		});
	}

	async onOpen(): Promise<void> {
		this.modalEl.addClass("lm-editor-modal");
		const editor = new SceneEditor(this.app, this.plugin, this.contentEl, () => this.isTopmost());
		this.editor = editor;
		editor.load();
		editor.build();
		if ("draft" in this.start) editor.restore(this.start);
		else await editor.open(this.start);
	}

	onClose(): void {
		this.editor?.unload();
		this.editor = null;
		this.contentEl.empty();
	}

	/** Unless another dialog (the unsaved question, say) is open over this one. */
	private isTopmost(): boolean {
		const open = this.containerEl.doc.querySelectorAll(".modal-container");
		return open.length > 0 && open[open.length - 1] === this.containerEl;
	}
}
