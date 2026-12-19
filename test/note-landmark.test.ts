import { describe, expect, it } from "vitest";
import { makeNote, noteDraft, sameNotes, landmarkGroups, validSelection, NoteDraft } from "../src/editor/draft";
import { readSceneBlock } from "../src/scene/read";
import { NoteLandmark, noteNameFor, noteProperties, pointsText, readNoteLandmark } from "../src/scene/note-landmark";
import { Scene } from "../src/scene/types";

const note = { path: "Garden/Tomatoes.md", basename: "Tomatoes" };
const problemOf = (read: ReturnType<typeof readNoteLandmark>): string => ("problem" in read ? read.problem : "");

describe("reading a note's landmark properties", () => {
	it("reads a point, its icon, layer, label and aliases", () => {
		const read = readNoteLandmark(
			{ "landmark-on": "[[Kitchen Garden]]", "landmark-at": [1140, 215], "landmark-icon": "lucide:sprout", "landmark-layer": "Beds", aliases: ["Toms", "Love apples"] },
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
		expect(readNoteLandmark({ "landmark-at": "10, 20" }, note)).toMatchObject({ landmark: { shape: { kind: "point", at: { x: 10, y: 20 } } } });
		expect(readNoteLandmark({ "landmark-area": "950,650 1210,650 1210,1030 950,1030" }, note)).toMatchObject({ landmark: { shape: { kind: "area" } } });
		expect(readNoteLandmark({ "landmark-path": "0,0 10,10", "landmark-label": "Path to the shed", alias: "Shed path" }, note)).toMatchObject({
			landmark: { shape: { kind: "path" }, label: "Path to the shed", aliases: ["Shed path"] },
		});
	});

	it("says why a note can't be placed", () => {
		expect(problemOf(readNoteLandmark({ "landmark-on": "[[X]]" }, note))).toMatch(/has no place/);
		expect(problemOf(readNoteLandmark({ "landmark-at": [1, 2], "landmark-area": "0,0 1,0 1,1" }, note))).toMatch(/more than one place/);
		expect(problemOf(readNoteLandmark({ "landmark-at": "here" }, note))).toMatch(/^landmark-at should be two numbers/);
		expect(problemOf(readNoteLandmark({ "landmark-area": "0,0 1,1" }, note))).toMatch(/at least 3 points/);
	});

	it("keeps a landmark whose icon can't be read, with the default icon", () => {
		expect(readNoteLandmark({ "landmark-at": [1, 2], "landmark-icon": "image:clip.webm" }, note)).toMatchObject({ landmark: { icon: null } });
	});
});

describe("writing a note's landmark properties", () => {
	const landmark = (readNoteLandmark({ "landmark-at": [1140, 215], "landmark-icon": "emoji:🍅" }, note) as { landmark: NoteLandmark }).landmark;

	it("writes what's set and removes what isn't", () => {
		expect(noteProperties(landmark, "[[Kitchen Garden]]", "Tomatoes")).toEqual({
			"landmark-on": "[[Kitchen Garden]]",
			"landmark-at": [1140, 215],
			"landmark-area": undefined,
			"landmark-path": undefined,
			"landmark-icon": "emoji:🍅",
			"landmark-layer": undefined,
			"landmark-label": undefined,
		});
		expect(noteProperties({ ...landmark, label: "Cherry tomatoes" }, "", "Tomatoes")["landmark-label"]).toBe("Cherry tomatoes");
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
	it("is read from landmark-size and written back", () => {
		const read = readNoteLandmark({ "landmark-on": "[[Map]]", "landmark-at": [1, 2], "landmark-size": "small" }, note);
		if ("problem" in read) throw new Error(read.problem);
		expect(read.landmark.size).toBe("small");
		expect(noteProperties(read.landmark, "[[Map]]", "Tomatoes")["landmark-size"]).toBe("small");
		const bad = readNoteLandmark({ "landmark-on": "[[Map]]", "landmark-at": [1, 2], "landmark-size": "enormous" }, note);
		expect("landmark" in bad && bad.landmark.size).toBeNull();
		expect("landmark" in bad && noteProperties(bad.landmark, "[[Map]]", "Tomatoes")["landmark-size"]).toBeUndefined();
	});
});

describe("a note landmark's label settings", () => {
	it("are read from landmark-label- properties and written back", () => {
		const read = readNoteLandmark(
			{ "landmark-on": "[[Map]]", "landmark-at": [1, 2], "landmark-label-position": "right", "landmark-label-shown": "hover", "landmark-label-size": "huge" },
			note
		);
		if ("problem" in read) throw new Error(read.problem);
		expect(read.landmark.labelLook).toMatchObject({ labels: "pointed", labelPosition: "right", labelSize: null });
		const props = noteProperties(read.landmark, "[[Map]]", "Tomatoes");
		expect(props["landmark-label-position"]).toBe("right");
		expect(props["landmark-label-shown"]).toBe("pointed");
		expect(props["landmark-label-color"]).toBeUndefined();
		expect("landmark-label-color" in props).toBe(true);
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
		const a = noteDraft((readNoteLandmark({ "landmark-at": [1, 1] }, note) as { landmark: NoteLandmark }).landmark);
		const b = noteDraft((readNoteLandmark({ "landmark-at": [2, 2], "landmark-layer": "Beds" }, { path: "B.md", basename: "B" }) as { landmark: NoteLandmark }).landmark);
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
