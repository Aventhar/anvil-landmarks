/**
 * Which notes are landmarks on which scene, kept up to date as notes change. Read
 * from Obsidian's metadata cache, so it costs no file reads: rebuilt in full shortly
 * after the cache settles, and only callers whose scene changed are told.
 */

import { App, CachedMetadata, Component, TFile, debounce } from "obsidian";
import { NOTE_PROPERTIES, NoteLandmark, currentProperties, readNoteLandmark } from "../scene/note-landmark";
import { firstSceneIndex, sceneKey, sceneKeys, sceneLinkParts } from "../scene/scene-link";

/** A note that names a scene but can't be placed on it, and why. */
export interface NoteProblem {
	note: string;
	message: string;
}

export interface SceneNotes {
	landmarks: NoteLandmark[];
	problems: NoteProblem[];
}

const EMPTY: SceneNotes = { landmarks: [], problems: [] };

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
	// The name the note uses: the new one, or the old one from before 1.5.0.
	const name = frontmatter?.[NOTE_PROPERTIES.on] !== undefined ? NOTE_PROPERTIES.on : NOTE_PROPERTIES.on.replace(/^anv-/, "");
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

export class NoteLandmarkIndex extends Component {
	/** Scene note path → the notes on it. */
	private byScene = new Map<string, SceneNotes>();
	/** Each scene's notes as last told, to tell only those that changed. */
	private signatures = new Map<string, string>();
	private listeners = new Set<(scenes: Set<string>) => void>();
	private ready = false;
	/** Scene note path → which of its blocks is its first scene, once read: a window can come before it. */
	private firstScenes = new Map<string, number>();

	constructor(private app: App) {
		super();
	}

	onload(): void {
		const rebuild = debounce(() => this.rebuild(), 300, true);
		this.app.workspace.onLayoutReady(() => {
			this.rebuild();
			this.registerEvent(this.app.metadataCache.on("resolved", rebuild));
			this.registerEvent(this.app.metadataCache.on("changed", rebuild));
			this.registerEvent(this.app.vault.on("delete", rebuild));
			this.registerEvent(this.app.vault.on("rename", rebuild));
			this.registerEvent(
				this.app.vault.on("modify", (file) => {
					if (this.firstScenes.has(file.path)) void this.learnFirstScenes([file.path]);
				})
			);
		});
	}

	/** The notes filed under one key: a note's path (its first scene), or `path#id`. Empty until the vault has loaded. */
	on(key: string): SceneNotes {
		return this.byScene.get(key) ?? EMPTY;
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

	rebuild(): void {
		const next = new Map<string, SceneNotes>();
		for (const file of this.app.vault.getMarkdownFiles()) {
			const cache = this.app.metadataCache.getFileCache(file);
			const frontmatter = cache?.frontmatter ? currentProperties(cache.frontmatter) : undefined;
			if (!cache || !frontmatter || frontmatter[NOTE_PROPERTIES.on] === undefined) continue;
			const targets = sceneTargetsOf(this.app, file, cache);
			const several = Array.isArray(frontmatter[NOTE_PROPERTIES.on]);
			for (const [place, target] of targets.entries()) {
				if (!target.note) continue;
				const key = sceneKey(target.note.path, target.scene);
				const entry = next.get(key) ?? { landmarks: [], problems: [] };
				next.set(key, entry);
				const read = readNoteLandmark(frontmatter, { path: file.path, basename: file.basename }, several ? place : -1);
				if ("landmark" in read) entry.landmarks.push(read.landmark);
				else entry.problems.push({ note: file.path, message: read.problem });
			}
		}
		for (const entry of next.values()) entry.landmarks.sort((a, b) => a.note.localeCompare(b.note));

		const changed = new Set<string>();
		const signatures = new Map<string, string>();
		for (const [scene, entry] of next) signatures.set(scene, JSON.stringify(entry));
		for (const scene of new Set([...signatures.keys(), ...this.signatures.keys()])) {
			if (signatures.get(scene) === this.signatures.get(scene)) continue;
			changed.add(scene);
			// Told by its note's path too, so those watching a note hear of any scene in it.
			const hash = scene.indexOf("#");
			if (hash >= 0) changed.add(scene.slice(0, hash));
		}
		this.byScene = next;
		this.signatures = signatures;
		this.ready = true;
		if (changed.size) for (const listener of this.listeners) listener(changed);
		// Notes naming a scene note without a # are on its first scene: which block that is, read from it.
		const unread = [...next.keys()].filter((key) => !key.includes("#") && !this.firstScenes.has(key));
		if (unread.length) void this.learnFirstScenes(unread);
	}
}
