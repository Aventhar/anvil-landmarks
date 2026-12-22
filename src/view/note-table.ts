/**
 * The note landmarks of every scene, kept note by note: what each note puts on which
 * scene, and each scene's landmarks gathered from the notes on it. Changing one note
 * gathers again only the scenes it was on or is on now, and says which of those read
 * differently. Plain code, no Obsidian: NoteLandmarkIndex feeds it from the vault.
 */

import type { NoteLandmark } from "../scene/note-landmark";

/** A note that names a scene but can't be placed on it, and why. */
export interface NoteProblem {
	note: string;
	message: string;
}

export interface SceneNotes {
	landmarks: NoteLandmark[];
	problems: NoteProblem[];
}

/** One scene a note is on: the key it's filed under (`sceneKey`), and its landmark or why it can't be placed. */
export type NoteEntry = { key: string; landmark: NoteLandmark } | { key: string; problem: string };

/** What a note gives the table: its entries, and the scene notes it names, found or not. */
export interface NoteRead {
	entries: NoteEntry[];
	/** Paths of the scene notes it names that are in the vault. */
	targets: string[];
	/** Whether it names a scene note that isn't in the vault (yet). */
	unresolved: boolean;
}

const EMPTY: SceneNotes = { landmarks: [], problems: [] };

export class NoteLandmarkTable {
	/** Note path → what it gave. */
	private notes = new Map<string, NoteRead>();
	/** Scene key → the notes with an entry under it. */
	private notesOn = new Map<string, Set<string>>();
	/** Scene key → its notes, gathered. */
	private scenes = new Map<string, SceneNotes>();
	/** Scene key → its notes as last told, to tell only those that changed. */
	private signatures = new Map<string, string>();

	/** The notes filed under one key: a note's path (its first scene), or `path#id`. */
	on(key: string): SceneNotes {
		return this.scenes.get(key) ?? EMPTY;
	}

	/** Every key with notes on it. */
	keys(): string[] {
		return [...this.scenes.keys()];
	}

	/** Every note with something in the table. */
	notePaths(): string[] {
		return [...this.notes.keys()];
	}

	/**
	 * Takes what one note gives now (null for nothing: not a landmark, or gone) and
	 * returns the scene keys whose notes read differently for it, with each `path#id`
	 * key's note path too, so those watching a note hear of any scene in it.
	 */
	set(path: string, read: NoteRead | null): Set<string> {
		const before = this.notes.get(path);
		const keys = new Set<string>(before?.entries.map((e) => e.key) ?? []);
		if (read && (read.entries.length || read.unresolved)) this.notes.set(path, read);
		else this.notes.delete(path);
		for (const key of keys) this.notesOn.get(key)?.delete(path);
		for (const entry of read?.entries ?? []) {
			keys.add(entry.key);
			let on = this.notesOn.get(entry.key);
			if (!on) this.notesOn.set(entry.key, (on = new Set()));
			on.add(path);
		}
		return this.gather(keys);
	}

	/** Notes that name the scene note at this path, or name one that isn't in the vault: those a rename, delete or new note may change. */
	notesNaming(path: string): string[] {
		const found: string[] = [];
		for (const [note, read] of this.notes) if (read.unresolved || read.targets.includes(path)) found.push(note);
		return found;
	}

	/** Gathers these scenes again from their notes; returns the keys that read differently. */
	private gather(keys: Set<string>): Set<string> {
		const changed = new Set<string>();
		for (const key of keys) {
			const notes = [...(this.notesOn.get(key) ?? [])].sort((a, b) => a.localeCompare(b));
			const entry: SceneNotes = { landmarks: [], problems: [] };
			for (const note of notes) {
				for (const e of this.notes.get(note)?.entries ?? []) {
					if (e.key !== key) continue;
					if ("landmark" in e) entry.landmarks.push(e.landmark);
					else entry.problems.push({ note, message: e.problem });
				}
			}
			const empty = !entry.landmarks.length && !entry.problems.length;
			if (empty) {
				this.scenes.delete(key);
				this.notesOn.delete(key);
			} else this.scenes.set(key, entry);
			const signature = empty ? undefined : JSON.stringify(entry);
			if (signature === this.signatures.get(key)) continue;
			if (signature === undefined) this.signatures.delete(key);
			else this.signatures.set(key, signature);
			changed.add(key);
			const hash = key.indexOf("#");
			if (hash >= 0) changed.add(key.slice(0, hash));
		}
		return changed;
	}
}
