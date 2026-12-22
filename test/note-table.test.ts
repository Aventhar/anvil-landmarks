import { describe, expect, it } from "vitest";
import type { App, TFile } from "obsidian";
import { noteReadOf } from "../src/view/note-index";
import { NoteLandmarkTable, NoteRead } from "../src/view/note-table";
import { NoteLandmark } from "../src/scene/note-landmark";

/** A note landmark at a point: only what the table looks at matters. */
const landmark = (note: string, x: number, place = -1): NoteLandmark => ({ note, place, link: note, label: note, shape: { kind: "point", at: { x, y: 0 } } }) as NoteLandmark;

const on = (key: string, ...landmarks: NoteLandmark[]): NoteRead => ({
	entries: landmarks.map((l) => ({ key, landmark: l })),
	targets: [key.split("#")[0]],
	unresolved: false,
});

describe("the note landmark table", () => {
	it("gathers each scene's notes, sorted by note, and tells which scenes changed", () => {
		const table = new NoteLandmarkTable();
		expect([...table.set("b.md", on("Map.md", landmark("b.md", 2)))]).toEqual(["Map.md"]);
		expect([...table.set("a.md", on("Map.md", landmark("a.md", 1)))]).toEqual(["Map.md"]);
		expect(table.on("Map.md").landmarks.map((l) => l.note)).toEqual(["a.md", "b.md"]);
	});

	it("tells nothing when a note reads the same as before", () => {
		const table = new NoteLandmarkTable();
		table.set("a.md", on("Map.md", landmark("a.md", 1)));
		expect(table.set("a.md", on("Map.md", landmark("a.md", 1))).size).toBe(0);
		// A note that isn't a landmark, before and after, changes nothing either.
		expect(table.set("plain.md", null).size).toBe(0);
	});

	it("tells the scene a note left and the one it moved to", () => {
		const table = new NoteLandmarkTable();
		table.set("a.md", on("Map.md", landmark("a.md", 1)));
		const changed = table.set("a.md", on("Other.md", landmark("a.md", 1)));
		expect([...changed].sort()).toEqual(["Map.md", "Other.md"]);
		expect(table.on("Map.md").landmarks).toEqual([]);
		expect(table.keys()).toEqual(["Other.md"]);
	});

	it("tells a named scene's key and its note's path", () => {
		const table = new NoteLandmarkTable();
		expect([...table.set("a.md", on("Map.md#harbor", landmark("a.md", 1)))].sort()).toEqual(["Map.md", "Map.md#harbor"]);
	});

	it("forgets a deleted note", () => {
		const table = new NoteLandmarkTable();
		table.set("a.md", on("Map.md", landmark("a.md", 1)));
		table.set("b.md", on("Map.md", landmark("b.md", 2)));
		expect([...table.set("a.md", null)]).toEqual(["Map.md"]);
		expect(table.on("Map.md").landmarks.map((l) => l.note)).toEqual(["b.md"]);
		expect(table.notePaths()).toEqual(["b.md"]);
	});

	it("keeps a note on two scenes, and its places in order on one", () => {
		const table = new NoteLandmarkTable();
		table.set("a.md", {
			entries: [
				{ key: "Map.md", landmark: landmark("a.md", 1, 0) },
				{ key: "Map.md", landmark: landmark("a.md", 5, 2) },
				{ key: "Town.md", problem: "has no place" },
			],
			targets: ["Map.md", "Town.md"],
			unresolved: false,
		});
		expect(table.on("Map.md").landmarks.map((l) => l.place)).toEqual([0, 2]);
		expect(table.on("Town.md").problems).toEqual([{ note: "a.md", message: "has no place" }]);
	});

	it("finds the notes a rename or delete of a scene note can change", () => {
		const table = new NoteLandmarkTable();
		table.set("a.md", on("Map.md", landmark("a.md", 1)));
		table.set("b.md", on("Town.md", landmark("b.md", 1)));
		// Names a scene note not in the vault: kept, so a note made by that name is found.
		table.set("c.md", { entries: [], targets: [], unresolved: true });
		expect(table.notesNaming("Map.md").sort()).toEqual(["a.md", "c.md"]);
		expect(table.notesNaming("Nowhere.md")).toEqual(["c.md"]);
		table.set("c.md", null);
		expect(table.notesNaming("Nowhere.md")).toEqual([]);
	});
});

describe("what a note gives the table", () => {
	const files: Record<string, { path: string }> = { Map: { path: "Maps/Map.md" } };
	const app = { metadataCache: { getFirstLinkpathDest: (name: string) => files[name] ?? null } } as unknown as App;
	const file = { path: "Notes/Inn.md", basename: "Inn", extension: "md" } as unknown as TFile;

	it("files a note under the scene it names, and remembers a scene note not in the vault", () => {
		const read = noteReadOf(app, file, {
			frontmatter: { "anv-landmark-on": ["[[Map#harbor]]", "[[Lost]]"], "anv-landmark-at": [[1, 2], [3, 4]] },
			frontmatterLinks: [
				{ key: "anv-landmark-on.0", link: "Map#harbor", original: "[[Map#harbor]]", displayText: "Map" },
				{ key: "anv-landmark-on.1", link: "Lost", original: "[[Lost]]", displayText: "Lost" },
			],
		});
		expect(read?.entries.map((e) => e.key)).toEqual(["Maps/Map.md#harbor"]);
		expect(read?.targets).toEqual(["Maps/Map.md"]);
		expect(read?.unresolved).toBe(true);
	});

	it("gives nothing for a note that isn't a landmark", () => {
		expect(noteReadOf(app, file, { frontmatter: { tags: ["inn"] } })).toBeNull();
	});
});
