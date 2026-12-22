/**
 * Exporting a scene to an Obsidian Canvas: finding and measuring its files, then
 * writing what canvas.ts makes of it into the Exports folder, through a dialog that
 * asks what to bring.
 */

import { App, ButtonComponent, Modal, Notice, Setting, TFile, normalizePath } from "obsidian";
import { freePath } from "../kit/paths";
import { findSceneFences } from "../scene/fences";
import { readSceneBlock } from "../scene/read";
import { Scene, Size } from "../scene/types";
import { findPicture } from "../view/picture";
import { layerRatio } from "../view/layers";
import { measuring } from "../measure/current";
import { findTerrain } from "../measure/terrain";
import { currentColor } from "../palette-colors";
import { currentVaultLook } from "../view/viewer-shared";
import { CanvasChoices, CanvasLayer, canvasText, sceneCanvas } from "./canvas";
import { SceneExchangeHost } from "./scene-exchange";
import { ensureFolder } from "../kit/vault-files";
import { VaultFileModal } from "../kit/ui/pickers";
import { enterSubmits, focusFirst } from "../kit/ui/windows";
import { safeName } from "./scene-package";
import { canvasScene, pictureNode, pictureOf, readCanvas } from "./canvas-import";
import { writeScene } from "../scene/write";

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
			if (layer.hidden || (content.kind !== "image" && content.kind !== "drawing")) continue;
			const found = findPicture(app, content.file, file.path);
			if (!found) {
				missing.push(content.file);
				continue;
			}
			if (content.kind === "image" && content.stretched) {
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

	const notes = host.noteIndex.forScene(file.path, index, scene.id).landmarks;
	const areaColor = currentColor(scene.look?.color || currentVaultLook().color);
	const terrainColor = (name: string): string => currentColor(findTerrain(measuring().terrains, name)?.color ?? "");
	const data = sceneCanvas({ name: file.basename, scene, notes, picture: { path: pictureFile.path, size: pictureSize }, layers, areaColor, terrainColor }, choices);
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
		const layers = scene?.layers.filter((l) => !l.hidden && (l.content.kind === "image" || l.content.kind === "drawing")).length ?? 0;
		const tours = scene?.tours.length ?? 0;
		const choices: CanvasExportChoices = { name: this.file.basename, layers: layers > 0, tours: tours > 0 };
		let open = true;
		this.titleEl.setText("Export scene to Canvas");
		this.contentEl.createEl("p", {
			text: `Writes a canvas to ${this.host.exportsFolder()}: the picture at its full size, with the landmarks where they are on it, to plan round the scene, connect landmarks and add notes in the margins. Areas become groups; note landmarks bring their notes.`,
		});
		new Setting(this.contentEl).setName("Name").addText((t) => {
			t.setValue(choices.name).onChange((v) => (choices.name = v.trim()));
			focusFirst(t.inputEl);
		});
		new Setting(this.contentEl)
			.setName("Layers")
			.setDesc(layers ? "The picture, frame and drawing layers shown now, over the scene's picture." : "None shown to bring.")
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
		let exportButton: ButtonComponent | null = null;
		const run = async (): Promise<void> => {
			if (!exportButton || exportButton.disabled) return;
			exportButton.setDisabled(true);
			const result = await exportCanvas(this.host, this.file, this.index, choices);
			this.close();
			if ("problem" in result) {
				new Notice(`Couldn't export: ${result.problem}`);
				return;
			}
			const missing = result.missing.length ? ` Not found, so left off: ${result.missing.join(", ")}.` : "";
			new Notice(`Exported to ${result.path}.${missing}`);
			const made = this.app.vault.getFileByPath(result.path);
			if (open && made) await this.app.workspace.getLeaf("tab").openFile(made);
		};
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => {
				exportButton = b;
				b.setButtonText("Export")
					.setCta()
					.onClick(() => void run());
			});
		enterSubmits(this, () => void run());
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/**
 * Makes a scene from a canvas: a note beside it, named after it, with the scene's
 * block. Says what was left out, and opens the note.
 */
export async function importCanvas(app: App, canvas: TFile): Promise<{ path: string; skipped: string[] } | { problem: string }> {
	const read = readCanvas(await app.vault.read(canvas));
	if ("problem" in read) return { problem: `${canvas.name} ${read.problem}` };
	const node = pictureNode(read);
	if (!node) return { problem: `${canvas.name} has no picture on it to make a scene of. Put the map or picture on the canvas first.` };
	const path = pictureOf(node) ?? "";
	const file = findPicture(app, path, canvas.path);
	if (!file) return { problem: `The canvas's picture, "${path}", isn't in the vault.` };
	const size = await naturalSize(app, file);
	if (!size) return { problem: `The size of ${file.name} couldn't be read.` };
	const { scene, skipped } = canvasScene(read, node, size);
	scene.picture = file.path;
	const folder = canvas.parent && !canvas.parent.isRoot() ? `${canvas.parent.path}/` : "";
	const notePath = freePath(normalizePath(`${folder}${canvas.basename}.md`), (p) => app.vault.getAbstractFileByPath(p) !== null);
	await app.vault.create(notePath, `\`\`\`anvil-landmarks\n${writeScene(scene)}\`\`\`\n`);
	return { path: notePath, skipped };
}

/** Imports a canvas and opens the scene, saying what was left out. */
export async function importCanvasAndOpen(app: App, canvas: TFile): Promise<void> {
	const result = await importCanvas(app, canvas);
	if ("problem" in result) {
		new Notice(`Couldn't import from Canvas: ${result.problem}`);
		return;
	}
	const left = result.skipped.length ? ` Left out: ${[...new Set(result.skipped)].join(", ")}.` : "";
	new Notice(`Made a scene from ${canvas.basename} in ${result.path}.${left}`, left ? 8000 : 4000);
	const note = app.vault.getFileByPath(result.path);
	if (note) await app.workspace.getLeaf("tab").openFile(note);
}

/** Choosing a canvas in the vault to make a scene from. */
export class CanvasFileModal extends VaultFileModal {
	constructor(app: App, chosen: (file: TFile) => void) {
		super(app, { match: (f) => f.extension === "canvas", placeholder: "Find a canvas to make a scene from", empty: "No canvases in the vault.", onPick: chosen });
	}
}
