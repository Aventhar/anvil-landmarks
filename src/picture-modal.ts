/**
 * Choosing a picture in the vault, for an image layer, a frame or an overlay: any
 * picture Obsidian can show, raster or SVG, found by name or folder.
 */

import { App, FuzzySuggestModal, TFile } from "obsidian";
import { isPicture } from "./kit";

export class PictureFileModal extends FuzzySuggestModal<TFile> {
	constructor(
		app: App,
		placeholder: string,
		private onPick: (file: TFile) => void
	) {
		super(app);
		this.setPlaceholder(placeholder);
	}

	getItems(): TFile[] {
		return this.app.vault.getFiles().filter((f) => isPicture(f.path));
	}

	getItemText(file: TFile): string {
		return file.path;
	}

	onChooseItem(file: TFile): void {
		this.onPick(file);
	}
}
