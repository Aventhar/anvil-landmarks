/**
 * Writing an edited scene back into its note, and asking about unsaved changes.
 *
 * The block is rewritten through anvil-kit's processNote, so typing not yet saved in
 * the note survives and Obsidian's undo works. Before writing, the block is checked
 * against what the editor read: if it changed in the note since (typed by hand,
 * synced from another device), saving asks first rather than overwriting it.
 */

import { settled } from "../scene/view-settings";
import { App, MarkdownView, Modal, Setting, TFile } from "obsidian";
import { processNote } from "../kit/notes";
import { SceneFence, findSceneFences } from "../scene/fences";
import { Scene } from "../scene/types";
import { replaceFence, writeScene } from "../scene/write";

/** Which scene an editor is on: its note, and which block in it, from 0. */
export interface SceneTarget {
	file: TFile;
	index: number;
}

/** Block text compared without the line breaks at its ends, which mean nothing. */
const normal = (source: string): string => source.replace(/^\s*\n|\s+$/g, "");

/**
 * The block an editor is on, found again in the note's text: the one at its index if
 * that still holds what was read, else the one that holds it, else the one at the index.
 */
export function findTargetFence(text: string, index: number, readSource: string): SceneFence | null {
	const fences = findSceneFences(text);
	const same = (fence: SceneFence): boolean => normal(fence.source) === normal(readSource);
	const at = fences[index];
	return (at && same(at) ? at : fences.find(same)) ?? at ?? null;
}

/** Whether the block still holds what was read. */
export function unchangedSince(fence: SceneFence, readSource: string): boolean {
	return normal(fence.source) === normal(readSource);
}

/** The note's text as it stands, including typing an open editor hasn't saved yet. */
export async function currentText(app: App, file: TFile): Promise<string> {
	let text: string | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		if (text === null && leaf.view instanceof MarkdownView && leaf.view.file?.path === file.path) {
			// In reading view the editor behind it isn't kept up to date when the file
			// changes elsewhere (a scene tab clearing fog, say); the view's own text is.
			text = leaf.view.getMode() === "source" ? leaf.view.editor.getValue() : leaf.view.data;
		}
	});
	return text ?? (await app.vault.read(file));
}

export type SaveResult =
	| { kind: "saved"; index: number; source: string }
	/** The block changed in the note since it was read. Nothing was written. */
	| { kind: "changed" }
	/** The note no longer has the block. Nothing was written. */
	| { kind: "missing" };

/**
 * Writes `scene` into its block. With `overwrite`, a block changed since it was read
 * is replaced anyway.
 */
export async function writeSceneToNote(
	app: App,
	target: SceneTarget,
	readSource: string,
	scene: Scene,
	overwrite = false
): Promise<SaveResult> {
	// A view's settings, edited, made its own again.
	const source = writeScene(settled(scene));
	let result: SaveResult = { kind: "missing" };
	await processNote(app, target.file, (text) => {
		const fence = findTargetFence(text, target.index, readSource);
		if (!fence) return text;
		if (!overwrite && !unchangedSince(fence, readSource)) {
			result = { kind: "changed" };
			return text;
		}
		result = { kind: "saved", index: fence.index, source };
		return replaceFence(text, fence, source);
	});
	return result;
}

export type UnsavedChoice = "save" | "discard" | "keep";

/**
 * Save, Discard or Keep editing. Closing the question any other way (Escape, a click
 * outside) keeps editing: nothing is lost by asking again.
 */
export function askUnsaved(app: App, message: string): Promise<UnsavedChoice> {
	return new Promise((resolve) => new UnsavedModal(app, message, resolve).open());
}

class UnsavedModal extends Modal {
	private choice: UnsavedChoice = "keep";

	constructor(
		app: App,
		private message: string,
		private resolve: (choice: UnsavedChoice) => void
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText("Unsaved changes");
		this.contentEl.createEl("p", { text: this.message });
		const pick = (choice: UnsavedChoice): void => {
			this.choice = choice;
			this.close();
		};
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Keep editing").onClick(() => pick("keep")))
			.addButton((b) => b.setButtonText("Discard").setDestructive().onClick(() => pick("discard")))
			.addButton((b) => b.setButtonText("Save").setCta().onClick(() => pick("save")));
	}

	onClose(): void {
		this.contentEl.empty();
		this.resolve(this.choice);
	}
}

export interface Question {
	title: string;
	message: string;
	/** The button that goes ahead: "Save anyway", "Discard". */
	yes: string;
	/** Going ahead throws something away, so the button says so. */
	destructive?: boolean;
}

/**
 * A yes or no question, as an Obsidian dialog in the window in use. Unlike the
 * system's, it doesn't stop Obsidian while it waits. Closing it any other way
 * (Escape, a click outside, Cancel) is no.
 */
export function ask(app: App, question: Question): Promise<boolean> {
	return new Promise((resolve) => new QuestionModal(app, question, resolve).open());
}

class QuestionModal extends Modal {
	private answer = false;

	constructor(
		app: App,
		private question: Question,
		private resolve: (yes: boolean) => void
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(this.question.title);
		this.contentEl.createEl("p", { text: this.question.message });
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => {
				b.setButtonText(this.question.yes).onClick(() => {
					this.answer = true;
					this.close();
				});
				if (this.question.destructive) b.setDestructive().setCta();
				else b.setCta();
			});
	}

	onClose(): void {
		this.contentEl.empty();
		this.resolve(this.answer);
	}
}
