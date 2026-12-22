// Generated from anvil-kit 1.15.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Choosing things in the vault, the same way in every Anvil plugin: a file by its
 * kind (an export, a picture, a scene), a folder as its box is typed in, and a name
 * typed in a small window.
 */

import { AbstractInputSuggest, App, FuzzySuggestModal, Modal, Setting, TFile, TFolder } from "obsidian";
import { isPicture } from "../pictures";

export interface VaultFileOptions {
	/** Which files are offered. */
	match: (file: TFile) => boolean;
	placeholder: string;
	/** Files in this folder are listed first, newest first: where exports are written. */
	firstFolder?: string;
	/** What shows when there's nothing to choose. */
	empty?: string;
	onPick: (file: TFile) => void | Promise<void>;
}

/** A file from the vault, found by name or folder. Obsidian's settings folder is never offered. */
export class VaultFileModal extends FuzzySuggestModal<TFile> {
	constructor(
		app: App,
		private options: VaultFileOptions
	) {
		super(app);
		this.setPlaceholder(options.placeholder);
		if (options.empty) this.emptyStateText = options.empty;
	}

	getItems(): TFile[] {
		const { firstFolder, match } = this.options;
		const config = `${this.app.vault.configDir}/`;
		const files = this.app.vault.getFiles().filter((f) => !f.path.startsWith(config) && match(f));
		if (!firstFolder) return files.sort((a, b) => a.path.localeCompare(b.path));
		const rank = (f: TFile): number => (f.path.startsWith(`${firstFolder}/`) ? 0 : 1);
		return files.sort((a, b) => rank(a) - rank(b) || b.stat.mtime - a.stat.mtime);
	}

	getItemText(file: TFile): string {
		return file.path;
	}

	onChooseItem(file: TFile): void {
		void this.options.onPick(file);
	}
}

/** A picture in the vault (any Obsidian can show, raster or SVG), by name or folder. */
export class PictureFileModal extends VaultFileModal {
	constructor(app: App, placeholder: string, onPick: (file: TFile) => void) {
		super(app, { match: (f) => isPicture(f.path), placeholder, empty: "No pictures in this vault yet.", onPick });
	}
}

/** Suggests the vault's folders as a text box is typed in. */
export class FolderSuggest extends AbstractInputSuggest<TFolder> {
	constructor(
		app: App,
		private input: HTMLInputElement
	) {
		super(app, input);
	}

	getSuggestions(query: string): TFolder[] {
		const lower = query.toLowerCase();
		return this.app.vault
			.getAllLoadedFiles()
			.filter((f): f is TFolder => f instanceof TFolder && !f.isRoot())
			.filter((f) => f.path.toLowerCase().includes(lower))
			.sort((a, b) => a.path.localeCompare(b.path));
	}

	renderSuggestion(folder: TFolder, el: HTMLElement): void {
		el.setText(folder.path);
	}

	selectSuggestion(folder: TFolder): void {
		this.setValue(folder.path);
		this.input.dispatchEvent(new Event("input"));
		this.close();
	}
}

export interface AskTextOptions {
	/** "New style". */
	title: string;
	/** The field's name: "Name". */
	label: string;
	desc?: string;
	value?: string;
	placeholder?: string;
	/** The button that saves: "Save". */
	confirm: string;
	/** Why a value can't be used, or null when it can. Checked as it's typed. */
	check?: (value: string) => string | null;
}

/** A name or other short text, typed in a small window. Null when it's cancelled. */
export function askText(app: App, options: AskTextOptions): Promise<string | null> {
	return new Promise((resolve) => new TextModal(app, options, resolve).open());
}

class TextModal extends Modal {
	private answer: string | null = null;

	constructor(
		app: App,
		private options: AskTextOptions,
		private resolve: (value: string | null) => void
	) {
		super(app);
	}

	onOpen(): void {
		const { options } = this;
		this.titleEl.setText(options.title);
		this.modalEl.addClass("anvil-text-modal");
		let value = options.value ?? "";
		const problem = this.contentEl.createDiv({ cls: "anvil-field-problem" });
		let save: HTMLButtonElement | null = null;
		const check = (): boolean => {
			const why = value.trim() ? (options.check?.(value.trim()) ?? null) : "";
			problem.setText(why ?? "");
			if (save) save.disabled = why !== null;
			return why === null;
		};
		const submit = (): void => {
			if (!check()) return;
			this.answer = value.trim();
			this.close();
		};
		const field = new Setting(this.contentEl).setName(options.label).addText((text) => {
			text.setValue(value).onChange((v) => {
				value = v;
				check();
			});
			if (options.placeholder) text.setPlaceholder(options.placeholder);
			text.inputEl.addEventListener("keydown", (evt) => {
				if (evt.key !== "Enter" || evt.isComposing) return;
				evt.preventDefault();
				submit();
			});
			this.modalEl.win.setTimeout(() => {
				text.inputEl.focus();
				text.inputEl.select();
			}, 0);
		});
		if (options.desc) field.setDesc(options.desc);
		this.contentEl.append(problem);
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => {
				save = b.buttonEl;
				b.setButtonText(options.confirm).setCta().onClick(submit);
			});
		check();
	}

	onClose(): void {
		this.contentEl.empty();
		this.resolve(this.answer);
	}
}
