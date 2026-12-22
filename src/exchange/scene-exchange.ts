/**
 * Exporting and importing scenes in the vault: reading the files a scene names into a
 * `.scene.json`, and writing one back out, through the dialogs that ask how. The
 * format and every choice about where things go are in scene-package.ts.
 */

import { App, ButtonComponent, Modal, Notice, Setting, TFile, normalizePath } from "obsidian";
import { freePath } from "../kit/paths";
import { plural } from "../kit/text";
import { ensureFolder } from "../kit/vault-files";
import { FolderSuggest, VaultFileModal } from "../kit/ui/pickers";
import { enterSubmits, focusFirst } from "../kit/ui/windows";
import { Definitions, applyImport, planImport } from "../measure/exchange";
import { findSceneFences } from "../scene/fences";
import { NOTE_PROPERTIES, keepOnlyPlace, renameOldProperties, withDefaultNames } from "../scene/note-landmark";
import { readSceneBlock } from "../scene/read";
import { replaceFence, writeScene } from "../scene/write";
import { findPicture } from "../view/picture";
import { NoteLandmarkIndex } from "../view/note-index";
import {
	FileRole,
	ImportPlaces,
	PackedDefinitions,
	PackedFile,
	PackedNote,
	SCENE_FORMAT,
	SCENE_KIND,
	ScenePackage,
	groupRefs,
	noteIconRefs,
	packageText,
	planFiles,
	readPackage,
	refMap,
	repointNote,
	repointScene,
	safeName,
	sceneRefs,
	toBase64,
	usedDefinitions,
} from "./scene-package";

/** What exporting and importing need from the plugin. */
export interface SceneExchangeHost {
	app: App;
	noteIndex: NoteLandmarkIndex;
	exportsFolder(): string;
	drawingsFolder(): string;
	vectorsFolder(): string;
	rasterFolder(): string;
	definitions(): Definitions;
	/** Saves the units and travel modes after an import added some. */
	applyDefinitions(definitions: Definitions): Promise<void>;
}

const fileName = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** The landmark notes on a scene, with which of their scenes it is (-1 for a note on one). */
function landmarkNotes(host: SceneExchangeHost, file: TFile, index: number, id: string): Array<{ file: TFile; place: number }> {
	const found: Array<{ file: TFile; place: number }> = [];
	for (const landmark of host.noteIndex.forScene(file.path, index, id).landmarks) {
		if (found.some((f) => f.file.path === landmark.note)) continue;
		const note = host.app.vault.getFileByPath(landmark.note);
		if (note) found.push({ file: note, place: landmark.place ?? -1 });
	}
	return found;
}

export interface ExportChoices {
	name: string;
	/** The rest of the note, not just the block. */
	wholeNote: boolean;
	/** The landmark notes on the scene. */
	notes: boolean;
}

/** Writes the export; says where, and what it couldn't find. */
export async function exportScene(host: SceneExchangeHost, file: TFile, index: number, choices: ExportChoices): Promise<{ path: string; missing: string[] } | { problem: string }> {
	const { app } = host;
	const text = await app.vault.read(file);
	const fence = findSceneFences(text)[index];
	const block = fence ? readSceneBlock(fence.source).block : null;
	if (!fence || block?.kind !== "scene") return { problem: `${file.basename} has no scene here to export.` };

	const refs: Array<{ role: FileRole; ref: string; from: string }> = sceneRefs(block).map((r) => ({ ...r, from: file.path }));
	const notes: PackedNote[] = [];
	if (choices.notes) {
		for (const { file: note, place } of landmarkNotes(host, file, index, block.id)) {
			// Under the default names: whoever opens it reads those, whatever they've renamed theirs to.
			const noteText = withDefaultNames(await app.vault.read(note));
			notes.push(place >= 0 ? { name: note.name, text: noteText, place } : { name: note.name, text: noteText });
			for (const ref of noteIconRefs(noteText)) if (!refs.some((r) => r.ref === ref)) refs.push({ role: "icon", ref, from: note.path });
		}
	}
	const from = new Map(refs.map((r) => [r.ref, r.from]));
	const grouped = groupRefs(refs, (ref) => findPicture(app, ref, from.get(ref) ?? file.path)?.path ?? null);
	const files: PackedFile[] = [];
	for (const entry of grouped.files) {
		const found = app.vault.getFileByPath(entry.path);
		if (!found) continue;
		files.push({ role: entry.role, name: fileName(entry.path), refs: entry.refs, data: toBase64(new Uint8Array(await app.vault.readBinary(found))) });
	}
	const defs = host.definitions();
	const pkg: ScenePackage = {
		kind: SCENE_KIND,
		formatVersion: SCENE_FORMAT,
		name: file.basename,
		block: fence.source,
		note: choices.wholeNote ? text : null,
		blockIndex: index,
		files,
		notes,
		definitions: usedDefinitions(
			block,
			{ units: defs.units, timeUnits: defs.timeUnits, travel: defs.travel, terrains: defs.terrains },
			choices.notes ? host.noteIndex.forScene(file.path, index, block.id).landmarks.map((l) => l.terrain) : []
		),
	};
	const folder = host.exportsFolder();
	await ensureFolder(app, folder);
	const name = safeName(choices.name) || file.basename;
	const path = freePath(normalizePath(`${folder}/${name}.scene.json`), (p) => app.vault.getAbstractFileByPath(p) !== null);
	await app.vault.create(path, packageText(pkg));
	return { path, missing: grouped.missing };
}

export interface ImportSummary {
	note: string;
	lines: string[];
}

/** Imports an export into `folder`. Everything is read and checked before anything is written. */
export async function importScene(host: SceneExchangeHost, file: TFile, folder: string): Promise<ImportSummary | { problem: string }> {
	const { app } = host;
	const read = readPackage(await app.vault.read(file));
	if ("problem" in read) return { problem: `${file.name} ${read.problem}` };
	const { pkg } = read;
	const sceneRead = readSceneBlock(pkg.block).block;
	if (sceneRead?.kind !== "scene") return { problem: `${file.name} has a scene in it that can't be read.` };

	const places: ImportPlaces = { folder: normalizePath(folder || "/").replace(/^\/$/, ""), drawings: host.drawingsFolder(), vectors: host.vectorsFolder(), raster: host.rasterFolder() };
	const join = (dir: string, name: string): string => normalizePath(dir ? `${dir}/${name}` : name);
	places.folder = places.folder === "." ? "" : places.folder;
	// The bytes of whatever's already where each file would go, to reuse what's the same.
	const there = new Map<string, Uint8Array>();
	for (const f of pkg.files) {
		const dir = f.role === "picture" ? places.folder : f.role === "drawing" ? places.drawings : /\.svg$/i.test(f.name) ? places.vectors : places.raster;
		const existing = app.vault.getFileByPath(join(dir, f.name));
		if (existing) there.set(existing.path, new Uint8Array(await app.vault.readBinary(existing)));
	}
	const planned = planFiles(read, places, (p) => there.get(p) ?? (app.vault.getAbstractFileByPath(p) ? "taken" : null));
	const map = refMap(read, planned);

	// Writing, from here.
	const lines: string[] = [];
	for (const [i, plan] of planned.entries()) {
		if (plan.reused) continue;
		const slash = plan.path.lastIndexOf("/");
		await ensureFolder(app, slash > 0 ? plan.path.slice(0, slash) : "");
		const bytes = read.bytes[i];
		await app.vault.createBinary(plan.path, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
	}
	const written = planned.filter((p) => !p.reused).length;
	const reused = planned.filter((p) => p.reused).length;
	const renamed = planned.filter((p) => p.renamed);
	if (written) lines.push(`Added ${plural(written, "file")}.`);
	if (reused) lines.push(`Used ${plural(reused, "file")} already in the vault, the same to the byte.`);
	for (const r of renamed) lines.push(`Saved ${fileName(r.path)} under that name, as another file had its own.`);

	const source = writeScene(repointScene(sceneRead, map));
	let noteText = `\`\`\`anvil-landmarks\n${source}\`\`\`\n`;
	if (pkg.note !== null) {
		const fence = findSceneFences(pkg.note)[pkg.blockIndex];
		if (fence) noteText = replaceFence(pkg.note, fence, source);
	}
	await ensureFolder(app, places.folder);
	const notePath = freePath(join(places.folder, `${safeName(pkg.name) || "Scene"}.md`), (p) => app.vault.getAbstractFileByPath(p) !== null);
	const sceneNote = await app.vault.create(notePath, noteText);
	lines.unshift(`The scene is in ${sceneNote.path}.`);

	let notesMade = 0;
	const importedId = sceneRead.id;
	for (const note of pkg.notes) {
		const path = freePath(join(places.folder, note.name.endsWith(".md") ? note.name : `${note.name}.md`), (p) => app.vault.getAbstractFileByPath(p) !== null);
		const made = await app.vault.create(path, repointNote(note.text, map));
		// On the new scene, never on a note of the same name already here; by its id, if it has one.
		await app.fileManager.processFrontMatter(made, (fm: Record<string, unknown>) => {
			// A package has the default names, or before 1.5.0 the old ones: the ones in use, first.
			renameOldProperties(fm);
			if (note.place !== undefined) keepOnlyPlace(fm, note.place);
			fm[NOTE_PROPERTIES.on] = `[[${app.metadataCache.fileToLinktext(sceneNote, made.path, true)}${importedId ? `#${importedId}` : ""}]]`;
		});
		notesMade++;
	}
	if (notesMade) lines.push(`Made ${plural(notesMade, "landmark note")} beside it.`);

	const defs: PackedDefinitions = pkg.definitions;
	const mine = host.definitions();
	const plan = planImport(mine, { ...defs, grids: [] });
	if (plan.length) {
		// What differs from yours under the same name stays yours.
		const result = applyImport(mine, plan, new Map());
		if (result.added) await host.applyDefinitions(result.definitions);
		if (result.added) lines.push(`Added ${result.added === 1 ? "1 unit, travel mode or terrain" : `${result.added} units, travel modes and terrains`} to Settings.`);
		const kept = plan.filter((p) => p.status === "different").map((p) => p.item.name);
		if (kept.length) lines.push(`Kept your own ${kept.join(", ")}, which the scene defines differently.`);
	}
	const fonts = [...new Set(sceneRead.landmarks.flatMap((l) => (l.icon?.kind === "glyph" ? [l.icon.font] : [])))];
	if (fonts.length) lines.push(`Its icons use ${fonts.join(", ")}: fonts aren't carried, so install them if this vault lacks them.`);
	return { note: sceneNote.path, lines };
}

/** Asks what to put in an export, then writes it. */
export class ExportSceneModal extends Modal {
	constructor(
		private host: SceneExchangeHost,
		private file: TFile,
		private index: number
	) {
		super(host.app);
	}

	onOpen(): void {
		this.titleEl.setText("Export scene");
		void this.host.app.vault.cachedRead(this.file).then((text) => {
			const fence = findSceneFences(text)[this.index];
			const block = fence ? readSceneBlock(fence.source).block : null;
			this.draw(landmarkNotes(this.host, this.file, this.index, block?.kind === "scene" ? block.id : "").length);
		});
	}

	private draw(notes: number): void {
		const choices: ExportChoices = { name: this.file.basename, wholeNote: true, notes: notes > 0 };
		this.contentEl.createEl("p", {
			text: `Writes one file to ${this.host.exportsFolder()} with the scene and everything it shows, to import into any vault.`,
		});
		new Setting(this.contentEl).setName("Name").addText((t) => {
			t.setValue(choices.name).onChange((v) => (choices.name = v.trim()));
			focusFirst(t.inputEl);
		});
		new Setting(this.contentEl)
			.setName("The rest of the note")
			.setDesc("Off, just the scene's block goes.")
			.addToggle((t) => t.setValue(choices.wholeNote).onChange((on) => (choices.wholeNote = on)));
		new Setting(this.contentEl)
			.setName(notes === 1 ? "Include its landmark note" : `Include ${plural(notes, "landmark note")}`)
			.setDesc(notes ? "Notes placed on the scene by their properties. Left out, the scene shows its own landmarks only." : "It has none.")
			.addToggle((t) =>
				t
					.setValue(choices.notes)
					.setDisabled(notes === 0)
					.onChange((on) => (choices.notes = on))
			);
		let exportButton: ButtonComponent | null = null;
		const run = async (): Promise<void> => {
			if (!exportButton || exportButton.disabled) return;
			exportButton.setDisabled(true);
			const result = await exportScene(this.host, this.file, this.index, choices);
			if ("problem" in result) new Notice(`Couldn't export: ${result.problem}`);
			else {
				const missing = result.missing.length ? ` Not found, so not carried: ${result.missing.join(", ")}.` : "";
				new Notice(`Exported to ${result.path}.${missing}`);
			}
			this.close();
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

/** Choosing a `.scene.json` file in the vault to import: those in the Exports folder first, when given. */
export class SceneFileModal extends VaultFileModal {
	constructor(app: App, chosen: (file: TFile) => void, exportsFolder?: string) {
		super(app, {
			match: (f) => f.name.endsWith(".scene.json"),
			placeholder: "Find a scene to import (.scene.json)",
			firstFolder: exportsFolder,
			empty: "No .scene.json files in the vault. Scene exports from Anvil-Landmarks end in .scene.json.",
			onPick: chosen,
		});
	}
}

/** Asks where an imported scene goes, imports it, and says what happened. */
export class ImportSceneModal extends Modal {
	constructor(
		private host: SceneExchangeHost,
		private file: TFile,
		private folder: string
	) {
		super(host.app);
	}

	onOpen(): void {
		let folder = this.folder;
		this.titleEl.setText(`Import ${this.file.name.replace(/\.scene\.json$/, "")}`);
		this.contentEl.createEl("p", {
			text: "The scene's note, its pictures and its landmark notes go in the folder below; drawings and icon pictures in the Anvil folder. Nothing is overwritten.",
		});
		new Setting(this.contentEl)
			.setName("Folder")
			.setDesc("Made if it isn't there. Empty for the vault's top.")
			.addText((t) => {
				t.setValue(folder).setPlaceholder("Scenes").onChange((v) => (folder = v.trim()));
				new FolderSuggest(this.app, t.inputEl);
				focusFirst(t.inputEl);
			});
		let importButton: ButtonComponent | null = null;
		let done = false;
		const run = async (): Promise<void> => {
			if (done || !importButton || importButton.disabled) return;
			importButton.setDisabled(true);
			const result = await importScene(this.host, this.file, folder);
			done = true;
			this.contentEl.empty();
			if ("problem" in result) {
				this.contentEl.createEl("p", { text: `Couldn't import: ${result.problem}` });
				new Setting(this.contentEl).addButton((close) => close.setButtonText("Close").onClick(() => this.close()));
			} else {
				for (const line of result.lines) this.contentEl.createEl("p", { text: line });
				new Setting(this.contentEl)
					.addButton((close) => close.setButtonText("Close").onClick(() => this.close()))
					.addButton((open) => {
						open.setButtonText("Open it")
							.setCta()
							.onClick(() => {
								void this.app.workspace.openLinkText(result.note, "", false);
								this.close();
							});
						open.buttonEl.win.setTimeout(() => open.buttonEl.focus(), 0);
					});
			}
		};
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => {
				importButton = b;
				b.setButtonText("Import")
					.setCta()
					.onClick(() => void run());
			});
		enterSubmits(this, () => void run());
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
