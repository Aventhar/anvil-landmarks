/**
 * Which notes are landmarks on which scene, kept up to date as notes change. Read
 * from Obsidian's metadata cache, so it costs no file reads: rebuilt in full shortly
 * after the cache settles, and only callers whose scene changed are told.
 */

import { App, CachedMetadata, Component, TFile, debounce } from "obsidian";
import { NOTE_PROPERTIES, NoteLandmark, readNoteLandmark } from "../scene/note-landmark";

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

/** The note `landmark-on` names, resolved as a link from the note it's in. */
export function sceneNoteOf(app: App, file: TFile, cache: CachedMetadata): TFile | null {
	const value = cache.frontmatter?.[NOTE_PROPERTIES.on] as unknown;
	if (value === undefined || value === null || value === "") return null;
	// Written as a link, Obsidian has already found it; plain text is looked up the same way.
	const link = cache.frontmatterLinks?.find((l) => l.key === NOTE_PROPERTIES.on || l.key.startsWith(`${NOTE_PROPERTIES.on}.`));
	const target = (link?.link ?? (typeof value === "string" ? value : typeof value === "number" ? String(value) : ""))
		.replace(/^!?\[\[|\]\]$/g, "")
		.split("|")[0]
		.split("#")[0]
		.trim();
	if (!target) return null;
	return app.metadataCache.getFirstLinkpathDest(target, file.path);
}

export class NoteLandmarkIndex extends Component {
	/** Scene note path → the notes on it. */
	private byScene = new Map<string, SceneNotes>();
	/** Each scene's notes as last told, to tell only those that changed. */
	private signatures = new Map<string, string>();
	private listeners = new Set<(scenes: Set<string>) => void>();
	private ready = false;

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
		});
	}

	/** The notes on the scene in this note. Empty until the vault has loaded. */
	on(scenePath: string): SceneNotes {
		return this.byScene.get(scenePath) ?? EMPTY;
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
			const frontmatter = cache?.frontmatter;
			if (!cache || !frontmatter || frontmatter[NOTE_PROPERTIES.on] === undefined) continue;
			const scene = sceneNoteOf(this.app, file, cache);
			if (!scene) continue;
			const entry = next.get(scene.path) ?? { landmarks: [], problems: [] };
			next.set(scene.path, entry);
			const read = readNoteLandmark(frontmatter, { path: file.path, basename: file.basename });
			if ("landmark" in read) entry.landmarks.push(read.landmark);
			else entry.problems.push({ note: file.path, message: read.problem });
		}
		for (const entry of next.values()) entry.landmarks.sort((a, b) => a.note.localeCompare(b.note));

		const changed = new Set<string>();
		const signatures = new Map<string, string>();
		for (const [scene, entry] of next) signatures.set(scene, JSON.stringify(entry));
		for (const scene of new Set([...signatures.keys(), ...this.signatures.keys()])) {
			if (signatures.get(scene) !== this.signatures.get(scene)) changed.add(scene);
		}
		this.byScene = next;
		this.signatures = signatures;
		this.ready = true;
		if (changed.size) for (const listener of this.listeners) listener(changed);
	}
}
