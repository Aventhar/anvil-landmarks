/**
 * Renaming old note property names, from before 1.5.0 ("landmark-at") or from before
 * they were renamed in settings, to the names in use, in every note and base at once.
 * Old names are read either way; renaming keeps bases that filter on them working as notes get the new
 * names, which happens to a note whenever Anvil-Landmarks writes to it.
 */

import { App, ButtonComponent, Modal, Notice, TFile } from "obsidian";
import { NOTE_PROPERTIES, hasOldProperties, renameOldInBase, renameOldProperties } from "./scene/note-landmark";

export interface OldProperties {
	notes: TFile[];
	bases: TFile[];
}

/** The notes with old property names, and the bases that name them. */
export async function findOldProperties(app: App): Promise<OldProperties> {
	const notes = app.vault.getMarkdownFiles().filter((file) => hasOldProperties(app.metadataCache.getFileCache(file)?.frontmatter));
	const bases: TFile[] = [];
	for (const file of app.vault.getFiles()) {
		if (file.extension !== "base") continue;
		if (renameOldInBase(await app.vault.cachedRead(file)) !== null) bases.push(file);
	}
	return { notes, bases };
}

/** Says what will change, and renames everything when the person agrees. */
export class RenameOldPropertiesModal extends Modal {
	constructor(
		app: App,
		private found: OldProperties
	) {
		super(app);
	}

	onOpen(): void {
		const { notes, bases } = this.found;
		this.setTitle("Rename old landmark properties");
		const count = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n} ${many}`);
		this.contentEl.createEl("p", {
			text: `Anvil-Landmarks names its note properties ${NOTE_PROPERTIES.on}, ${NOTE_PROPERTIES.at} and so on, as its settings say. Notes with old names, from before 1.5.0 or from before you renamed them, still work.`,
		});
		const list = this.contentEl.createEl("ul");
		if (notes.length) list.createEl("li", { text: `${count(notes.length, "note", "notes")} with old property names ${notes.length === 1 ? "gets" : "get"} the names in use.` });
		if (bases.length) {
			const one = bases.length === 1;
			list.createEl("li", { text: `${count(bases.length, "base", "bases")} that ${one ? "names" : "name"} them ${one ? "gets" : "get"} the new names too, so ${one ? "its" : "their"} filters keep working.` });
		}
		const buttons = this.contentEl.createDiv({ cls: "modal-button-container" });
		new ButtonComponent(buttons)
			.setButtonText("Rename")
			.setCta()
			.onClick(() => {
				this.close();
				void renameEverywhere(this.app, this.found);
			});
		new ButtonComponent(buttons).setButtonText("Cancel").onClick(() => this.close());
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

async function renameEverywhere(app: App, found: OldProperties): Promise<void> {
	let notes = 0;
	let bases = 0;
	const failed: string[] = [];
	for (const file of found.notes) {
		try {
			await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
				if (renameOldProperties(fm)) notes++;
			});
		} catch (error) {
			console.error(`Anvil-Landmarks: renaming the properties of ${file.path} failed`, error);
			failed.push(file.path);
		}
	}
	for (const file of found.bases) {
		try {
			await app.vault.process(file, (text) => {
				const renamed = renameOldInBase(text);
				if (renamed === null) return text;
				bases++;
				return renamed;
			});
		} catch (error) {
			console.error(`Anvil-Landmarks: renaming the properties in ${file.path} failed`, error);
			failed.push(file.path);
		}
	}
	const done = [notes ? `${notes} ${notes === 1 ? "note" : "notes"}` : "", bases ? `${bases} ${bases === 1 ? "base" : "bases"}` : ""].filter(Boolean).join(" and ");
	new Notice(
		failed.length
			? `Renamed the properties in ${done || "nothing"}. ${failed.length} couldn't be changed: ${failed.join(", ")}.`
			: `Renamed the landmark properties in ${done}.`
	);
}

/** Opens the rename, or says there's nothing to rename. */
export async function offerRenameOldProperties(app: App): Promise<void> {
	const found = await findOldProperties(app);
	if (!found.notes.length && !found.bases.length) {
		new Notice("Every note already uses the property names in use.");
		return;
	}
	new RenameOldPropertiesModal(app, found).open();
}
