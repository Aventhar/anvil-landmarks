import { describe, expect, it } from "vitest";
import { BaseRow, baseNotes, chooseScene, labelText, newNoteProperties, notShown, placeProperties } from "../src/bases/base-plan";
import { NoteLandmark, readNoteLandmark } from "../src/scene/note-landmark";

const row = (path: string, scene: string | null, label = "", icon = ""): BaseRow => ({ path, scene, label, icon });
const noteOn = (path: string, x: number): NoteLandmark => {
	const read = readNoteLandmark({ "anv-landmark-on": "[[Garden]]", "anv-landmark-at": [x, 10] }, { path, basename: path.replace(/\.md$/, "") });
	if (!("landmark" in read)) throw new Error(read.problem);
	return read.landmark;
};

describe("choosing the scene for a base", () => {
	it("takes the one the options name", () => {
		expect(chooseScene([row("a.md", "Garden.md")], "Map.md")).toBe("Map.md");
	});

	it("else takes the one most results are on", () => {
		const rows = [row("a.md", "Map.md"), row("b.md", "Garden.md"), row("c.md", "Garden.md"), row("d.md", null)];
		expect(chooseScene(rows, null)).toBe("Garden.md");
	});

	it("breaks a tie by path", () => {
		expect(chooseScene([row("a.md", "Map.md"), row("b.md", "Garden.md")], null)).toBe("Garden.md");
	});

	it("is null when no result is on a scene", () => {
		expect(chooseScene([row("a.md", null)], null)).toBeNull();
		expect(chooseScene([], null)).toBeNull();
	});
});

describe("the notes a base shows", () => {
	const scene = [noteOn("Tomatoes.md", 1), noteOn("Beans.md", 2), noteOn("Leeks.md", 3)];

	it("keeps only the scene's notes among the results, in the scene's order", () => {
		const shown = baseNotes(scene, [row("Leeks.md", "Garden.md"), row("Tomatoes.md", "Garden.md")]);
		expect(shown.map((n) => n.note)).toEqual(["Tomatoes.md", "Leeks.md"]);
	});

	it("labels them from the options' property when it has a value", () => {
		const shown = baseNotes(scene, [row("Tomatoes.md", "Garden.md", "Water Tuesday"), row("Beans.md", "Garden.md", "  ")]);
		expect(shown.map((n) => n.label)).toEqual(["Water Tuesday", "Beans"]);
	});

	it("takes icons from the options' property, keeping the note's own when it can't be read", () => {
		const shown = baseNotes(scene, [row("Tomatoes.md", "Garden.md", "", "lucide:sprout"), row("Beans.md", "Garden.md", "", "not an icon at all!")]);
		expect(shown[0].icon).not.toBeNull();
		expect(shown[1].icon).toBeNull();
	});

	it("shows a link's display text, or its note's name", () => {
		expect(labelText("[[Places/Kitchen Garden]]")).toBe("Kitchen Garden");
		expect(labelText("[[Kitchen Garden|the garden]]")).toBe("the garden");
		expect(labelText("[[Garden#Beds]]")).toBe("Garden");
		expect(labelText(" Water Tuesday ")).toBe("Water Tuesday");
	});

	it("counts the results it can't show", () => {
		const rows = [row("Tomatoes.md", "Garden.md"), row("Ship.md", "Map.md"), row("Loose.md", null)];
		expect(notShown(rows, baseNotes(scene, rows))).toBe(2);
	});
});

describe("a note made by clicking on the scene", () => {
	it("is on the scene, at the rounded point", () => {
		expect(newNoteProperties("[[Garden]]", { x: 10.4, y: 20.6 })).toEqual({ "anv-landmark-on": "[[Garden]]", "anv-landmark-at": [10, 21] });
	});

	it("reads back as a note landmark", () => {
		const read = readNoteLandmark(newNoteProperties("[[Garden]]", { x: 5, y: 6 }), { path: "New.md", basename: "New" });
		expect("landmark" in read && read.landmark.shape).toEqual({ kind: "point", at: { x: 5, y: 6 } });
	});
});

describe("a note landmark dragged in the view", () => {
	it("writes its new point and clears the other places", () => {
		expect(placeProperties({ kind: "point", at: { x: 12, y: 34 } })).toEqual({ "anv-landmark-at": [12, 34], "anv-landmark-area": undefined, "anv-landmark-path": undefined });
	});

	it("writes a moved area as its points", () => {
		const area = placeProperties({ kind: "area", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] });
		expect(area["anv-landmark-area"]).toBe("0,0 10,0 10,10");
		expect(area["anv-landmark-at"]).toBeUndefined();
	});
});
