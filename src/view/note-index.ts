/**
 * Which notes are landmarks on which scene, kept up to date as notes change. Read
 * from Obsidian's metadata cache, so it costs no file reads: every note once the vault
 * is ready, then only the note that changed, was renamed or was deleted (and the notes
 * naming a scene note that came, went or moved). Only callers whose scene changed are
 * told, once a burst of changes settles.
 */

import { App, CachedMetadata, Component, TFile } from "obsidian";
import { NOTE_PROPERTIES, currentProperties, nameInNote, readNoteLandmark } from "../scene/note-landmark";
import { firstSceneIndex, sceneKey, sceneKeys, sceneLinkParts } from "../scene/scene-link";
import { NoteEntry, NoteLandmarkTable, NoteRead, SceneNotes } from "./note-table";

export type { NoteProblem, SceneNotes } from "./note-table";

/** One scene a note's `anv-landmark-on` names: its note (null when there's no such note) and its id, "" for the first. */
export interface SceneTarget {
	note: TFile | null;
	scene: string;
}

/**
 * The scenes `anv-landmark-on` names, in order, resolved as links from the note it's in:
 * one for a single value, one per entry for a list. Empty when it names none.
 */
export function sceneTargetsOf(app: App, file: TFile, cache: CachedMetadata): SceneTarget[] {
	const frontmatter = cache.frontmatter;
	// The name the note uses: the one in use, or an old one.
	const name = nameInNote(frontmatter, "on");
	if (!name) return [];
	const value = frontmatter?.[name] as unknown;
	if (value === undefined || value === null || value === "") return [];
	const entries = Array.isArray(value) ? value : [value];
	return entries.map((entry, i) => {
		// Written as a link, Obsidian has already found it; plain text is looked up the same way.
		const key = Array.isArray(value) ? `${name}.${i}` : name;
		const link = cache.frontmatterLinks?.find((l) => l.key === key || (!Array.isArray(value) && l.key.startsWith(`${name}.`)));
		const written = typeof entry === "string" ? entry : typeof entry === "number" ? String(entry) : "";
		const { note, scene } = sceneLinkParts(link ? `[[${link.link}]]` : written);
		return { note: note ? app.metadataCache.getFirstLinkpathDest(note, file.path) : null, scene };
	});
}

/** The note `anv-landmark-on` names (the first, for a list), resolved as a link from the note it's in. */
export function sceneNoteOf(app: App, file: TFile, cache: CachedMetadata): TFile | null {
	return sceneTargetsOf(app, file, cache)[0]?.note ?? null;
}

/** What one note puts on which scenes, read from its cached properties. Null when it isn't a landmark. */
export function noteReadOf(app: App, file: TFile, cache: CachedMetadata | null): NoteRead | null {
	const frontmatter = cache?.frontmatter ? currentProperties(cache.frontmatter) : undefined;
	if (!cache || !frontmatter || frontmatter[NOTE_PROPERTIES.on] === undefined) return null;
	const targets = sceneTargetsOf(app, file, cache);
	const several = Array.isArray(frontmatter[NOTE_PROPERTIES.on]);
	const entries: NoteEntry[] = [];
	const paths = new Set<string>();
	let unresolved = false;
	for (const [place, target] of targets.entries()) {
		if (!target.note) {
			unresolved = true;
			continue;
		}
		paths.add(target.note.path);
		const key = sceneKey(target.note.path, target.scene);
		const read = readNoteLandmark(frontmatter, { path: file.path, basename: file.basename }, several ? place : -1);
		entries.push("landmark" in read ? { key, landmark: read.landmark } : { key, problem: read.problem });
	}
	return { entries, targets: [...paths], unresolved };
}

export class NoteLandmarkIndex extends Component {
	private table = new NoteLandmarkTable();
	private listeners = new Set<(scenes: Set<string>) => void>();
	private ready = false;
	/** Scene note path → which of its blocks is its first scene, once read: a window can come before it. */
	private firstScenes = new Map<string, number>();
	/** Scenes changed since the listeners were last told. */
	private pending = new Set<string>();
	private timer = 0;

	constructor(private app: App) {
		super();
	}

	onload(): void {
		const { metadataCache, vault, workspace } = this.app;
		workspace.onLayoutReady(() => {
			this.rebuild();
			// Once more when the cache has first read every note, in case it hadn't yet.
			const first = metadataCache.on("resolved", () => {
				metadataCache.offref(first);
				this.rebuild();
			});
			this.registerEvent(first);
			this.registerEvent(metadataCache.on("changed", (file, _data, cache) => this.readNote(file, cache)));
			this.registerEvent(
				vault.on("delete", (file) => {
					this.firstScenes.delete(file.path);
					this.changed(this.table.set(file.path, null));
					// Notes on it now name a note that isn't there.
					this.readNotes(this.table.notesNaming(file.path));
				})
			);
			this.registerEvent(
				vault.on("rename", (file, old) => {
					const first = this.firstScenes.get(old);
					this.firstScenes.delete(old);
					if (first !== undefined) this.firstScenes.set(file.path, first);
					this.changed(this.table.set(old, null));
					if (file instanceof TFile && file.extension === "md") this.readNote(file, metadataCache.getFileCache(file));
					// Notes naming it by its old name, or naming a note not there before, may find another one now.
					this.readNotes(this.table.notesNaming(old));
				})
			);
			this.registerEvent(
				vault.on("create", (file) => {
					// A scene note that wasn't there: notes naming it find it now.
					if (file instanceof TFile && file.extension === "md") this.readNotes(this.table.notesNaming(file.path));
				})
			);
			this.registerEvent(
				vault.on("modify", (file) => {
					if (this.firstScenes.has(file.path)) void this.learnFirstScenes([file.path]);
				})
			);
		});
	}

	onunload(): void {
		window.clearTimeout(this.timer);
		this.listeners.clear();
	}

	/** The notes filed under one key: a note's path (its first scene), or `path#id`. Empty until the vault has loaded. */
	on(key: string): SceneNotes {
		return this.table.on(key);
	}

	/**
	 * The notes on one scene block: by `index` in its note, and its `id`. Those naming the
	 * note alone are on its first scene; those naming `#id`, on the scene with that id.
	 */
	forScene(path: string, index: number, id: string): SceneNotes {
		const keys = sceneKeys(path, this.isFirstScene(path, index), id);
		if (keys.length === 1) return this.on(keys[0]);
		const merged: SceneNotes = { landmarks: [], problems: [] };
		const seen = new Set<string>();
		for (const key of keys) {
			const entry = this.on(key);
			for (const landmark of entry.landmarks) {
				// A note naming the same scene both ways is drawn once.
				const name = `${landmark.note}|${landmark.place ?? -1}`;
				if (seen.has(name)) continue;
				seen.add(name);
				merged.landmarks.push(landmark);
			}
			merged.problems.push(...entry.problems);
		}
		merged.landmarks.sort((a, b) => a.note.localeCompare(b.note));
		return merged;
	}

	/** Whether this block is its note's first scene: what a link without a # names. Until the note is read, block 0. */
	isFirstScene(path: string, index: number): boolean {
		return index === (this.firstScenes.get(path) ?? 0);
	}

	/** Reads which block is each note's first scene, telling those watching a note when that changes. */
	private async learnFirstScenes(paths: string[]): Promise<void> {
		const changed = new Set<string>();
		for (const path of paths) {
			const file = this.app.vault.getFileByPath(path);
			if (!file) {
				this.firstScenes.delete(path);
				continue;
			}
			const first = firstSceneIndex(await this.app.vault.cachedRead(file));
			if (this.firstScenes.get(path) === first) continue;
			const told = this.firstScenes.has(path) || first !== 0;
			this.firstScenes.set(path, first);
			if (told) changed.add(path);
		}
		if (changed.size) for (const listener of this.listeners) listener(changed);
	}

	/** Calls back with the scene notes whose landmarks changed, until `owner` unloads. */
	onChange(callback: (scenes: Set<string>) => void, owner: Component): void {
		this.listeners.add(callback);
		owner.register(() => this.listeners.delete(callback));
	}

	get isReady(): boolean {
		return this.ready;
	}

	/**
	 * Reads every note again: when the vault is ready, and after the property names
	 * change. Only scenes that read differently are told.
	 */
	rebuild(): void {
		const changed = new Set<string>();
		const seen = new Set<string>();
		for (const file of this.app.vault.getMarkdownFiles()) {
			seen.add(file.path);
			for (const key of this.table.set(file.path, noteReadOf(this.app, file, this.app.metadataCache.getFileCache(file)))) changed.add(key);
		}
		for (const path of this.table.notePaths()) {
			if (!seen.has(path)) for (const key of this.table.set(path, null)) changed.add(key);
		}
		this.ready = true;
		this.changed(changed);
	}

	/** Reads one note again from its cache. */
	private readNote(file: TFile, cache: CachedMetadata | null): void {
		if (file.extension !== "md") return;
		this.changed(this.table.set(file.path, noteReadOf(this.app, file, cache)));
	}

	/** Reads these notes again, as they are in the vault now. */
	private readNotes(paths: string[]): void {
		for (const path of paths) {
			const file = this.app.vault.getFileByPath(path);
			if (file) this.readNote(file, this.app.metadataCache.getFileCache(file));
			else this.changed(this.table.set(path, null));
		}
	}

	/**
	 * Keeps the scenes that changed, and tells the listeners once a burst of changes
	 * settles. Notes naming a scene note without a # are on its first scene: which block
	 * that is, read from it.
	 */
	private changed(keys: Set<string>): void {
		if (!keys.size) return;
		for (const key of keys) this.pending.add(key);
		window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => {
			const told = this.pending;
			this.pending = new Set();
			for (const listener of this.listeners) listener(told);
			const unread = [...told].filter((key) => !key.includes("#") && this.table.on(key).landmarks.length + this.table.on(key).problems.length > 0 && !this.firstScenes.has(key));
			if (unread.length) void this.learnFirstScenes(unread);
		}, 100);
	}
}
