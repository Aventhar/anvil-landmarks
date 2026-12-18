/**
 * Exporting a scene to an Obsidian Canvas: finding and measuring its files, then
 * writing what canvas.ts makes of it into the Exports folder, through a dialog that
 * asks what to bring.
 */

import { App, Modal, Notice, Setting, TFile, normalizePath } from "obsidian";
import { freePath } from "../anvil-folder";
import { findSceneFences } from "../scene/fences";
import { readSceneBlock } from "../scene/read";
import { Scene, Size } from "../scene/types";
import { findPicture } from "../view/picture";
import { layerRatio } from "../view/layers";
import { measuring } from "../measure/current";
import { CanvasChoices, CanvasLayer, canvasText, sceneCanvas } from "./canvas";
import { SceneExchangeHost, ensureFolder } from "./scene-exchange";
import { safeName } from "./scene-package";

/** A picture's own size, as the browser reads it, or null if it can't be read. */
async function naturalSize(app: App, file: TFile): Promise<Size | null> {
	const img = createEl("img");
	img.src = app.vault.getResourcePath(file);
	try {
		await img.decode();
	} catch {
		return null;
	}
	return img.naturalWidth && img.naturalHeight ? { width: img.naturalWidth, height: img.naturalHeight } : null;
}

/** The scene block at an index in a note, or null. */
async function readScene(app: App, file: TFile, index: number): Promise<Scene | null> {
	const fence = findSceneFences(await app.vault.read(file))[index];
	const block = fence ? readSceneBlock(fence.source).block : null;
	return block?.kind === "scene" ? block : null;
}

export interface CanvasExportChoices extends CanvasChoices {
	name: string;
}

/** Writes the canvas; says where, and which files it couldn't find. */
export async function exportCanvas(host: SceneExchangeHost, file: TFile, index: number, choices: CanvasExportChoices): Promise<{ path: string; missing: string[] } | { problem: string }> {
	const { app } = host;
	const scene = await readScene(app, file, index);
	if (!scene) return { problem: `${file.basename} has no scene here to export.` };
	const pictureFile = findPicture(app, scene.picture, file.path);
	if (!pictureFile) return { problem: `The scene's picture, "${scene.picture}", isn't in the vault.` };
	const pictureSize = scene.size ?? (await naturalSize(app, pictureFile));
	if (!pictureSize) return { problem: `The size of ${pictureFile.name} couldn't be read.` };

	const missing: string[] = [];
	const layers: CanvasLayer[] = [];
	if (choices.layers) {
		for (const layer of scene.layers) {
			const { content } = layer;
			if (layer.hidden || (content.kind !== "image" && content.kind !== "drawing" && content.kind !== "frame")) continue;
			const found = findPicture(app, content.file, file.path);
			if (!found) {
				missing.push(content.file);
				continue;
			}
			if (content.kind === "frame") {
				layers.push({ layer, path: found.path, at: { x: 0, y: 0 }, size: pictureSize });
				continue;
			}
			let size = layer.size;
			if (!size) {
				const own = await naturalSize(app, found);
				const ratio = layerRatio(layer, scene, measuring().units);
				size = own ? { width: own.width * ratio, height: own.height * ratio } : null;
			}
			if (!size) missing.push(content.file);
			else layers.push({ layer, path: found.path, at: layer.at, size });
		}
	}

	const notes = index === 0 ? host.noteIndex.on(file.path).landmarks : [];
	const data = sceneCanvas({ name: file.basename, scene, notes, picture: { path: pictureFile.path, size: pictureSize }, layers }, choices);
	const folder = host.exportsFolder();
	await ensureFolder(app, folder);
	const name = safeName(choices.name) || file.basename;
	const path = freePath(normalizePath(`${folder}/${name}.canvas`), (p) => app.vault.getAbstractFileByPath(p) !== null);
	await app.vault.create(path, canvasText(data));
	return { path, missing };
}

/** Asks what to bring onto the canvas, then writes it, and opens it if asked. */
export class CanvasExportModal extends Modal {
	constructor(
		private host: SceneExchangeHost,
		private file: TFile,
		private index: number
	) {
		super(host.app);
	}

	onOpen(): void {
		void this.draw();
	}

	private async draw(): Promise<void> {
		const scene = await readScene(this.app, this.file, this.index);
		const layers = scene?.layers.filter((l) => !l.hidden && (l.content.kind === "image" || l.content.kind === "drawing" || l.content.kind === "frame")).length ?? 0;
		const tours = scene?.tours.length ?? 0;
		const choices: CanvasExportChoices = { name: this.file.basename, layers: layers > 0, tours: tours > 0 };
		let open = true;
		this.titleEl.setText("Export to Canvas");
		this.contentEl.createEl("p", {
			text: `Writes a canvas to ${this.host.exportsFolder()}: the picture at its full size, with the landmarks where they are on it, to plan round the scene, connect landmarks and add notes in the margins. Areas become groups; note landmarks bring their notes.`,
		});
		new Setting(this.contentEl).setName("Name").addText((t) => t.setValue(choices.name).onChange((v) => (choices.name = v.trim())));
		new Setting(this.contentEl)
			.setName("Layers")
			.setDesc(layers ? "The image, frame and drawing layers shown now, over the picture." : "None shown to bring.")
			.addToggle((t) =>
				t
					.setValue(choices.layers)
					.setDisabled(layers === 0)
					.onChange((on) => (choices.layers = on))
			);
		new Setting(this.contentEl)
			.setName("Tours")
			.setDesc(tours ? "Each tour as arrows from stop to stop." : "It has none.")
			.addToggle((t) =>
				t
					.setValue(choices.tours)
					.setDisabled(tours === 0)
					.onChange((on) => (choices.tours = on))
			);
		new Setting(this.contentEl).setName("Open it").addToggle((t) => t.setValue(open).onChange((on) => (open = on)));
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) =>
				b
					.setButtonText("Export")
					.setCta()
					.onClick(async () => {
						b.setDisabled(true);
						const result = await exportCanvas(this.host, this.file, this.index, choices);
						this.close();
						if ("problem" in result) {
							new Notice(result.problem);
							return;
						}
						const missing = result.missing.length ? ` Not found, so left off: ${result.missing.join(", ")}.` : "";
						new Notice(`Exported to ${result.path}.${missing}`);
						const made = this.app.vault.getFileByPath(result.path);
						if (open && made) await this.app.workspace.getLeaf("tab").openFile(made);
					})
			);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
