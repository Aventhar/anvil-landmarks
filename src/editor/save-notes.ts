/**
 * Saving note landmarks: their landmark- properties written with processFrontMatter,
 * notes made from block landmarks created, and notes taken off the scene cleared of
 * them. Only what changed is written, and a note's other properties are never touched.
 */

import { App, TFile, normalizePath } from "obsidian";
import { freePath } from "../anvil-folder";
import { NOTE_PROPERTIES, noteNameFor, noteProperties, removePlace, renameOldProperties, writePlace } from "../scene/note-landmark";
import { NoteDraft } from "./draft";

export interface NotesSaved {
	/** Each draft's note path after saving: created notes have theirs now. */
	paths: string[];
	/** Notes that couldn't be written, with why. */
	failed: string[];
}

/** Where a note made from a block landmark goes: beside the scene's note, named for its label. */
export function plannedNotePath(app: App, sceneFile: TFile, label: string, taken: (path: string) => boolean = () => false): string {
	const folder = sceneFile.parent && !sceneFile.parent.isRoot() ? `${sceneFile.parent.path}/` : "";
	return freePath(normalizePath(`${folder}${noteNameFor(label)}.md`), (p) => app.vault.getAbstractFileByPath(p) !== null || taken(p));
}

/** The link a note's anv-landmark-on holds to the scene's note, as Obsidian would write it from there. */
function sceneLink(app: App, sceneFile: TFile, from: string, sceneId: string): string {
	return `[[${app.metadataCache.fileToLinktext(sceneFile, from, true)}${sceneId ? `#${sceneId}` : ""}]]`;
}

/** Sets or removes each property: undefined removes it. */
function apply(frontmatter: Record<string, unknown>, properties: Record<string, unknown>): void {
	for (const [key, value] of Object.entries(properties)) {
		if (value === undefined) delete frontmatter[key];
		else frontmatter[key] = value;
	}
}

/** sceneId names the scene in the links of notes it creates: "" for a note's first scene. */
export async function writeNotes(app: App, sceneFile: TFile, drafts: NoteDraft[], saved: NoteDraft[], sceneId = ""): Promise<NotesSaved> {
	const paths = drafts.map((d) => d.landmark.note);
	const failed: string[] = [];
	const created = new Set<string>();
	for (const [index, draft] of drafts.entries()) {
		const before = saved[index];
		if (before && JSON.stringify(before) === JSON.stringify(draft)) continue;
		const { landmark } = draft;
		try {
			if (draft.created) {
				if (draft.removed) continue;
				const path = plannedNotePath(app, sceneFile, landmark.label, (p) => created.has(p));
				created.add(path);
				const file = await app.vault.create(path, draft.body);
				const basename = file.basename;
				await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
					apply(fm, noteProperties(landmark, sceneLink(app, sceneFile, file.path, sceneId), basename));
					if (landmark.aliases.length) fm.aliases = [...landmark.aliases];
				});
				paths[index] = file.path;
				continue;
			}
			const file = app.vault.getFileByPath(landmark.note);
			if (!file) {
				failed.push(`${landmark.note} isn't in the vault anymore.`);
				continue;
			}
			const place = landmark.place ?? -1;
			await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
				// Written with the new names only: a note never has both.
				renameOldProperties(fm);
				// On one of several scenes, it's taken off only this one.
				if (draft.removed) {
					removePlace(fm, place);
					return;
				}
				const properties = noteProperties(landmark, "", file.basename);
				// The note already names its scene, its own way: that's left as written.
				delete properties[NOTE_PROPERTIES.on];
				// Its place is written for this scene alone; the rest is the same on every scene.
				for (const key of [NOTE_PROPERTIES.at, NOTE_PROPERTIES.area, NOTE_PROPERTIES.path]) delete properties[key];
				apply(fm, properties);
				writePlace(fm, landmark.shape, place);
				if (JSON.stringify(before?.landmark.aliases ?? []) !== JSON.stringify(landmark.aliases)) {
					if (landmark.aliases.length) fm.aliases = [...landmark.aliases];
					else delete fm.aliases;
				}
			});
		} catch (error) {
			console.error(`Anvil-Landmarks: saving the landmark in ${landmark.note} failed`, error);
			failed.push(`${landmark.note}: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
	return { paths, failed };
}
