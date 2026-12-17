// Generated from anvil-kit 1.4.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * The suite's palette, as one plugin holds it: read from `Palettes/palette.json` in
 * the plugin's Anvil folder, watched for changes from any plugin or device, written
 * through `vault.process` so two plugins saving at once keep both changes, and
 * defined as CSS variables on every window. See palette.ts and SUITE.md, Data.
 *
 * Each Anvil plugin using the palette adds one store as a child of the plugin. Every
 * store reads the same file, so they agree; they share the variables they define
 * through an object on the App, so a plugin unloading never takes away colours
 * another still shows.
 */

import { App, Component, TAbstractFile, TFile, debounce, normalizePath } from "obsidian";
import { anvilSubfolderOf } from "./folders";
import { PALETTE_FILE, PaletteColor, colorIdFor, mergeColors, paletteDeclarations, readPaletteFile, writePaletteFile } from "./palette";

export interface PaletteStoreOptions {
	/** The plugin's Anvil folder, as it is now. */
	folder: () => string;
}

/** What every copy of the kit shares, on the App, to define the variables once between them. */
interface SharedPaletteState {
	/** The stores loaded now, in any plugin. */
	holders: Set<object>;
	/** The variables set on each document, to take away those no longer wanted. */
	applied: WeakMap<Document, string[]>;
	docs: Set<Document>;
}

const SHARED_KEY = Symbol.for("anvil-suite.palette.v1");

function shared(app: App): SharedPaletteState {
	const host = app as unknown as Record<symbol, SharedPaletteState | undefined>;
	let found = host[SHARED_KEY];
	if (!found) {
		found = { holders: new Set(), applied: new WeakMap(), docs: new Set() };
		host[SHARED_KEY] = found;
	}
	return found;
}

/** The palette file's path in an Anvil folder. */
export function palettePath(folder: string): string {
	return normalizePath(`${anvilSubfolderOf(folder, "palettes")}/${PALETTE_FILE}`);
}

export class PaletteStore extends Component {
	private current: PaletteColor[] = [];
	private listeners = new Set<(colors: PaletteColor[]) => void>();
	/** Values being picked, written once picking settles. */
	private pending = new Map<string, string>();
	/** What the file said it couldn't read, last time it was read. */
	problems: string[] = [];
	/** The file came from a newer kit: it's read, but not written, so nothing in it is lost. */
	readOnly = false;

	constructor(
		private app: App,
		private options: PaletteStoreOptions
	) {
		super();
	}

	/** Where the palette is kept now. */
	get path(): string {
		return palettePath(this.options.folder());
	}

	onload(): void {
		const state = shared(this.app);
		state.holders.add(this);
		const { workspace, vault } = this.app;
		this.apply(activeDocument);
		this.registerEvent(workspace.on("window-open", (_, win) => this.apply(win.document)));
		const reload = debounce(() => void this.reload(), 100, true);
		const mine = (file: TAbstractFile, oldPath?: string): boolean => file.path === this.path || oldPath === this.path;
		workspace.onLayoutReady(() => {
			void this.reload();
			workspace.iterateAllLeaves((leaf) => this.apply(leaf.view.containerEl.doc));
			// Vault events fire for every file while the vault loads, so they're heard only after.
			this.registerEvent(vault.on("create", (file) => mine(file) && reload()));
			this.registerEvent(vault.on("modify", (file) => mine(file) && reload()));
			this.registerEvent(vault.on("delete", (file) => mine(file) && reload()));
			this.registerEvent(vault.on("rename", (file, oldPath) => mine(file, oldPath) && reload()));
		});
	}

	onunload(): void {
		const state = shared(this.app);
		state.holders.delete(this);
		// The last store to go takes the variables with it; until then, the others keep them.
		if (state.holders.size === 0) {
			for (const doc of state.docs) this.setDeclarations(doc, []);
			state.docs.clear();
		}
	}

	/** The colours, as they are now. */
	colors(): PaletteColor[] {
		return this.current.map((c) => ({ ...c }));
	}

	find(id: string): PaletteColor | undefined {
		const color = this.current.find((c) => c.id === id);
		return color ? { ...color } : undefined;
	}

	/** Calls back whenever the palette changes, here or anywhere else. Returns the way to stop. */
	onChange(callback: (colors: PaletteColor[]) => void): () => void {
		this.listeners.add(callback);
		return () => this.listeners.delete(callback);
	}

	/** Reads the file again: after a change from elsewhere, or a move of the Anvil folder. */
	async reload(): Promise<void> {
		const file = this.app.vault.getFileByPath(this.path);
		const read = file ? readPaletteFile(await this.app.vault.read(file)) : { colors: [], problems: [], newer: false };
		this.problems = read.problems;
		this.readOnly = read.newer;
		// A value still being picked here stays as picked until it's written.
		const colors = read.colors.map((c) => (this.pending.has(c.id) ? { ...c, value: this.pending.get(c.id) as string } : c));
		this.show(colors);
	}

	/** Adds a colour, with an id made from its name, and gives it back. */
	async add(name: string, value: string): Promise<PaletteColor> {
		let made: PaletteColor = { id: "", name: name.trim() || "Color", value: value.trim() };
		await this.update((colors) => {
			made = { ...made, id: colorIdFor(made.name, colors) };
			return [...colors, made];
		});
		return { ...made };
	}

	async rename(id: string, name: string): Promise<void> {
		const clean = name.trim();
		if (!clean) return;
		await this.update((colors) => colors.map((c) => (c.id === id ? { ...c, name: clean } : c)));
	}

	/**
	 * Changes a colour. Every window shows it at once; the file is written once the
	 * picking settles, so dragging through a picker writes once, not a hundred times.
	 */
	setValue(id: string, value: string): void {
		const clean = value.trim();
		if (!clean || !this.current.some((c) => c.id === id)) return;
		this.pending.set(id, clean);
		this.show(this.current.map((c) => (c.id === id ? { ...c, value: clean } : c)));
		this.writePending();
	}

	/** Writes any values still being picked now, rather than when picking settles. */
	async flush(): Promise<void> {
		if (!this.pending.size) return;
		const values = new Map(this.pending);
		this.pending.clear();
		await this.update((colors) => colors.map((c) => (values.has(c.id) ? { ...c, value: values.get(c.id) as string } : c)));
	}

	private writePending = debounce(() => void this.flush(), 400, true);

	/**
	 * Deletes a colour. Settings naming it keep its look through their fallbacks; each
	 * plugin writes the value in place of the reference in its own data (palette.ts,
	 * bakeReferences).
	 */
	async remove(id: string): Promise<void> {
		this.pending.delete(id);
		await this.update((colors) => colors.filter((c) => c.id !== id));
	}

	/** Adds colours the palette lacks, keeping its own where an id is taken: what moving a plugin's palette in, or an import, does. */
	async merge(incoming: PaletteColor[]): Promise<ReturnType<typeof mergeColors>> {
		let result: ReturnType<typeof mergeColors> = { colors: [], added: [], conflicts: [] };
		await this.update((colors) => {
			result = mergeColors(colors, incoming);
			return result.colors;
		});
		return result;
	}

	/**
	 * The Anvil folder moved: the palette moves with it, unless another plugin moved it
	 * first. When both folders hold one, the old one's colours are merged into the new,
	 * and it goes to the trash.
	 */
	async moveFolder(from: string, to: string): Promise<void> {
		const oldPath = palettePath(from);
		const newPath = palettePath(to);
		if (oldPath === newPath) return;
		const { vault, fileManager } = this.app;
		const old = vault.getFileByPath(oldPath);
		if (old) {
			if (!vault.getFileByPath(newPath)) {
				await this.ensureFolder(newPath);
				try {
					await fileManager.renameFile(old, newPath);
				} catch {
					// Another plugin got there first: its copy is the one to keep.
				}
			} else {
				const { colors } = readPaletteFile(await vault.read(old));
				await this.merge(colors);
				await fileManager.trashFile(old);
			}
		}
		await this.reload();
	}

	/**
	 * Changes the palette as the file holds it now, re-read inside the write, so a
	 * change made elsewhere a moment ago is kept.
	 */
	private async update(change: (colors: PaletteColor[]) => PaletteColor[]): Promise<void> {
		if (this.readOnly) throw new Error("The palette was saved by a newer version of an Anvil plugin. Update this plugin to change it.");
		const { vault } = this.app;
		const path = this.path;
		let written: PaletteColor[] = this.current;
		const transform = (text: string): string => {
			const read = readPaletteFile(text);
			written = change(read.colors);
			return writePaletteFile(written);
		};
		let file = vault.getFileByPath(path);
		if (!file) {
			await this.ensureFolder(path);
			try {
				file = await vault.create(path, transform(""));
			} catch {
				// Made a moment ago by another plugin: change that one instead.
				file = vault.getFileByPath(path);
				if (file) await vault.process(file, transform);
			}
		} else {
			await vault.process(file, transform);
		}
		this.show(written.map((c) => (this.pending.has(c.id) ? { ...c, value: this.pending.get(c.id) as string } : c)));
	}

	private async ensureFolder(filePath: string): Promise<void> {
		const folder = filePath.slice(0, filePath.lastIndexOf("/"));
		if (!folder || this.app.vault.getFolderByPath(folder)) return;
		try {
			await this.app.vault.createFolder(folder);
		} catch {
			// Made meanwhile: fine.
		}
	}

	/** Takes a palette in: defines it on every window and tells whoever listens, if it changed. */
	private show(colors: PaletteColor[]): void {
		const changed = JSON.stringify(colors) !== JSON.stringify(this.current);
		this.current = colors;
		for (const doc of shared(this.app).docs) this.apply(doc);
		if (!changed) return;
		for (const listener of Array.from(this.listeners)) {
			try {
				listener(this.colors());
			} catch (err) {
				console.error("Anvil: a palette listener failed", err);
			}
		}
	}

	/** Defines the palette on one document. */
	private apply(doc: Document): void {
		shared(this.app).docs.add(doc);
		this.setDeclarations(doc, paletteDeclarations(this.current));
	}

	private setDeclarations(doc: Document, declarations: Array<[string, string]>): void {
		const state = shared(this.app);
		const keep = new Set(declarations.map(([name]) => name));
		for (const name of state.applied.get(doc) ?? []) {
			if (!keep.has(name)) doc.body.style.removeProperty(name);
		}
		for (const [name, value] of declarations) doc.body.style.setProperty(name, value);
		state.applied.set(doc, Array.from(keep));
	}
}

/** Whether a file is the palette, for a plugin listing its own files. */
export function isPaletteFile(file: TFile, folder: string): boolean {
	return file.path === palettePath(folder);
}
