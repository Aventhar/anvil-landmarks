import { describe, expect, it } from "vitest";
import { makeNote, noteDraft, sameNotes, landmarkGroups, validSelection, NoteDraft } from "../src/editor/draft";
import { readSceneBlock } from "../src/scene/read";
import { NoteLandmark, hasOldProperties, noteNameFor, noteProperties, pointsText, readNoteLandmark, renameOldInBase, renameOldProperties } from "../src/scene/note-landmark";
import { Scene } from "../src/scene/types";

const note = { path: "Garden/Tomatoes.md", basename: "Tomatoes" };
const problemOf = (read: ReturnType<typeof readNoteLandmark>): string => ("problem" in read ? read.problem : "");

describe("reading a note's landmark properties", () => {
	it("reads a point, its icon, layer, label and aliases", () => {
		const read = readNoteLandmark(
			{ "anv-landmark-on": "[[Kitchen Garden]]", "anv-landmark-at": [1140, 215], "anv-landmark-icon": "lucide:sprout", "anv-landmark-layer": "Beds", aliases: ["Toms", "Love apples"] },
			note
		);
		expect(read).toEqual({
			landmark: {
				shape: { kind: "point", at: { x: 1140, y: 215 } },
				label: "Tomatoes",
				aliases: ["Toms", "Love apples"],
				link: "Garden/Tomatoes.md",
				icon: { kind: "lucide", name: "sprout" },
				layer: "Beds",
				id: "",
				zoom: null,
				color: "",
				size: null,
				status: null,
				number: "",
				terrain: "",
				width: null,
				note: "Garden/Tomatoes.md",
			},
		});
	});

	it("reads a point written as text, an area, a path, and a label of its own", () => {
		expect(readNoteLandmark({ "anv-landmark-at": "10, 20" }, note)).toMatchObject({ landmark: { shape: { kind: "point", at: { x: 10, y: 20 } } } });
		expect(readNoteLandmark({ "anv-landmark-area": "950,650 1210,650 1210,1030 950,1030" }, note)).toMatchObject({ landmark: { shape: { kind: "area" } } });
		expect(readNoteLandmark({ "anv-landmark-path": "0,0 10,10", "anv-landmark-label": "Path to the shed", alias: "Shed path" }, note)).toMatchObject({
			landmark: { shape: { kind: "path" }, label: "Path to the shed", aliases: ["Shed path"] },
		});
	});

	it("says why a note can't be placed", () => {
		expect(problemOf(readNoteLandmark({ "anv-landmark-on": "[[X]]" }, note))).toMatch(/has no place/);
		expect(problemOf(readNoteLandmark({ "anv-landmark-at": [1, 2], "anv-landmark-area": "0,0 1,0 1,1" }, note))).toMatch(/more than one place/);
		expect(problemOf(readNoteLandmark({ "anv-landmark-at": "here" }, note))).toMatch(/^anv-landmark-at should be two numbers/);
		expect(problemOf(readNoteLandmark({ "anv-landmark-area": "0,0 1,1" }, note))).toMatch(/at least 3 points/);
	});

	it("keeps a landmark whose icon can't be read, with the default icon", () => {
		expect(readNoteLandmark({ "anv-landmark-at": [1, 2], "anv-landmark-icon": "image:clip.webm" }, note)).toMatchObject({ landmark: { icon: null } });
	});
});

describe("writing a note's landmark properties", () => {
	const landmark = (readNoteLandmark({ "anv-landmark-at": [1140, 215], "anv-landmark-icon": "emoji:🍅" }, note) as { landmark: NoteLandmark }).landmark;

	it("writes what's set and removes what isn't", () => {
		expect(noteProperties(landmark, "[[Kitchen Garden]]", "Tomatoes")).toEqual({
			"anv-landmark-on": "[[Kitchen Garden]]",
			"anv-landmark-at": [1140, 215],
			"anv-landmark-area": undefined,
			"anv-landmark-path": undefined,
			"anv-landmark-icon": "emoji:🍅",
			"anv-landmark-layer": undefined,
			"anv-landmark-label": undefined,
		});
		expect(noteProperties({ ...landmark, label: "Cherry tomatoes" }, "", "Tomatoes")["anv-landmark-label"]).toBe("Cherry tomatoes");
		expect(pointsText([{ x: 1, y: 2.5 }, { x: 3, y: 4 }])).toBe("1,2.5 3,4");
	});

	it("names a note for a label", () => {
		expect(noteNameFor("The Drowned Bell")).toBe("The Drowned Bell");
		expect(noteNameFor("Gate: north/south?")).toBe("Gate- north-south");
		expect(noteNameFor("  ...  ")).toBe("Landmark");
		expect(noteNameFor("[[x]]")).toBe("x");
	});
});

describe("a note landmark's pin size", () => {
	it("is read from anv-landmark-size and written back", () => {
		const read = readNoteLandmark({ "anv-landmark-on": "[[Map]]", "anv-landmark-at": [1, 2], "anv-landmark-size": "small" }, note);
		if ("problem" in read) throw new Error(read.problem);
		expect(read.landmark.size).toBe("small");
		expect(noteProperties(read.landmark, "[[Map]]", "Tomatoes")["anv-landmark-size"]).toBe("small");
		const bad = readNoteLandmark({ "anv-landmark-on": "[[Map]]", "anv-landmark-at": [1, 2], "anv-landmark-size": "enormous" }, note);
		expect("landmark" in bad && bad.landmark.size).toBeNull();
		expect("landmark" in bad && noteProperties(bad.landmark, "[[Map]]", "Tomatoes")["anv-landmark-size"]).toBeUndefined();
	});
});

describe("a note landmark's pin shape", () => {
	it("is read from anv-landmark-pin-shape and written back, and left off when it can't be read", () => {
		const read = readNoteLandmark({ "anv-landmark-on": "[[Map]]", "anv-landmark-at": [1, 2], "anv-landmark-pin-shape": "Map pin" }, note);
		if ("problem" in read) throw new Error(read.problem);
		expect(read.landmark.pinShape).toBe("teardrop");
		expect(noteProperties(read.landmark, "[[Map]]", "Tomatoes")["anv-landmark-pin-shape"]).toBe("teardrop");
		const bad = readNoteLandmark({ "anv-landmark-on": "[[Map]]", "anv-landmark-at": [1, 2], "anv-landmark-pin-shape": "star" }, note);
		expect("landmark" in bad && bad.landmark.pinShape).toBeUndefined();
	});
});

describe("a note landmark's pin background", () => {
	it("is read from anv-landmark-pin-background and written back", () => {
		const read = readNoteLandmark({ "anv-landmark-on": "[[Map]]", "anv-landmark-at": [1, 2], "anv-landmark-pin-background": "navy" }, note);
		if ("problem" in read) throw new Error(read.problem);
		expect(read.landmark.pinBackground).toBe("navy");
		expect(noteProperties(read.landmark, "[[Map]]", "Tomatoes")["anv-landmark-pin-background"]).toBe("navy");
	});
});

describe("a note landmark's icon color", () => {
	it("is read from anv-landmark-icon-color and written back, and left off when it isn't a color", () => {
		const read = readNoteLandmark({ "anv-landmark-on": "[[Map]]", "anv-landmark-at": [1, 2], "anv-landmark-icon-color": "#ffcc00" }, note);
		if ("problem" in read) throw new Error(read.problem);
		expect(read.landmark.iconColor).toBe("#ffcc00");
		expect(noteProperties(read.landmark, "[[Map]]", "Tomatoes")["anv-landmark-icon-color"]).toBe("#ffcc00");
		const bad = readNoteLandmark({ "anv-landmark-on": "[[Map]]", "anv-landmark-at": [1, 2], "anv-landmark-icon-color": "#zz" }, note);
		expect("landmark" in bad && bad.landmark.iconColor).toBeUndefined();
	});
});

describe("a note landmark's label settings", () => {
	it("are read from anv-landmark-label- properties and written back", () => {
		const read = readNoteLandmark(
			{ "anv-landmark-on": "[[Map]]", "anv-landmark-at": [1, 2], "anv-landmark-label-position": "right", "anv-landmark-label-shown": "hover", "anv-landmark-label-size": "huge" },
			note
		);
		if ("problem" in read) throw new Error(read.problem);
		expect(read.landmark.labelLook).toMatchObject({ labels: "pointed", labelPosition: "right", labelSize: null });
		const props = noteProperties(read.landmark, "[[Map]]", "Tomatoes");
		expect(props["anv-landmark-label-position"]).toBe("right");
		expect(props["anv-landmark-label-shown"]).toBe("pointed");
		expect(props["anv-landmark-label-color"]).toBeUndefined();
		expect("anv-landmark-label-color" in props).toBe(true);
	});
});

describe("note landmarks in the editor", () => {
	const scene = (): Scene =>
		readSceneBlock(`picture: map.png
layers:
  - name: Beds
    image: beds.png
landmarks:
  - at: 10, 20
    label: Well
    link: "[[Well notes]]"
    icon: lucide:droplet
    aliases: [Spring]
    layer: Beds
`).block as Scene;

	it("makes a block landmark a note, to be created on save", () => {
		const s = scene();
		const notes: NoteDraft[] = [];
		expect(makeNote(s, notes, 0, "Places/Well.md")).toBe(0);
		expect(s.landmarks).toEqual([]);
		expect(notes[0]).toEqual({
			landmark: {
				shape: { kind: "point", at: { x: 10, y: 20 } },
				label: "Well",
				aliases: ["Spring"],
				link: "Places/Well.md",
				icon: { kind: "lucide", name: "droplet" },
				layer: "Beds",
				id: "",
				zoom: null,
				color: "",
				size: null,
				status: null,
				number: "",
				terrain: "",
				width: null,
				note: "Places/Well.md",
			},
			removed: false,
			created: true,
			body: "[[Well notes]]\n",
		});
		expect(makeNote(s, notes, 5, "x.md")).toBe(-1);
	});

	it("lists notes with block landmarks, and leaves out those taken off", () => {
		const s = scene();
		const a = noteDraft((readNoteLandmark({ "anv-landmark-at": [1, 1] }, note) as { landmark: NoteLandmark }).landmark);
		const b = noteDraft((readNoteLandmark({ "anv-landmark-at": [2, 2], "anv-landmark-layer": "Beds" }, { path: "B.md", basename: "B" }) as { landmark: NoteLandmark }).landmark);
		expect(landmarkGroups(s, [a, b])).toEqual([
			{ layer: "", indexes: [], notes: [0] },
			{ layer: "Beds", indexes: [0], notes: [1] },
		]);
		b.removed = true;
		expect(landmarkGroups(s, [a, b])).toEqual([
			{ layer: "", indexes: [], notes: [0] },
			{ layer: "Beds", indexes: [0], notes: [] },
		]);
		expect(validSelection(s, { kind: "note", index: 1 }, [a, b])).toEqual({ kind: "scene" });
		expect(validSelection(s, { kind: "note", index: 0 }, [a, b])).toEqual({ kind: "note", index: 0 });
		expect(sameNotes([a], [noteDraft(a.landmark)])).toBe(true);
	});
});

describe("the property names from before 1.5.0", () => {
	const note = { path: "Places/Harbor.md", basename: "Harbor" };

	it("are still read, the new ones winning where a note has both", () => {
		const read = readNoteLandmark({ "landmark-on": "[[Saltmarsh]]", "landmark-at": [10, 20], "landmark-label": "Old", "anv-landmark-label": "New" }, note);
		expect("landmark" in read && read.landmark.shape).toEqual({ kind: "point", at: { x: 10, y: 20 } });
		expect("landmark" in read && read.landmark.label).toBe("New");
		expect(hasOldProperties({ "landmark-on": "x" })).toBe(true);
		expect(hasOldProperties({ "landmark-notes": "mine", "anv-landmark-on": "x" })).toBe(false);
	});

	it("are renamed in place, in order, leaving other properties alone", () => {
		const fm: Record<string, unknown> = { tags: ["port"], "landmark-on": "[[Saltmarsh]]", "landmark-at": [1, 2], "landmark-notes": "mine", "anv-landmark-icon": "lucide:anchor", "landmark-icon": "lucide:ship" };
		expect(renameOldProperties(fm)).toBe(true);
		expect(Object.keys(fm)).toEqual(["tags", "anv-landmark-on", "anv-landmark-at", "landmark-notes", "anv-landmark-icon"]);
		expect(fm["anv-landmark-icon"]).toBe("lucide:anchor");
		expect(renameOldProperties(fm)).toBe(false);
	});

	it("are renamed in bases, wherever a base names them", () => {
		const base = 'filters:\n  and:\n    - note["landmark-on"] != null\n    - landmark-label-color.isEmpty()\norder:\n  - note.landmark-at\n  - anv-landmark-icon\n  - my-landmark-on\n';
		expect(renameOldInBase(base)).toBe('filters:\n  and:\n    - note["anv-landmark-on"] != null\n    - anv-landmark-label-color.isEmpty()\norder:\n  - note.anv-landmark-at\n  - anv-landmark-icon\n  - my-landmark-on\n');
		expect(renameOldInBase("views: []\n")).toBeNull();
	});
});
