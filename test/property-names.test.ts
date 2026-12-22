import { afterEach, describe, expect, it } from "vitest";
import {
	NOTE_PROPERTIES,
	currentProperties,
	nameInNote,
	readNoteLandmark,
	renameOldInBase,
	renameOldProperties,
	setNoteProperties,
	withDefaultNames,
} from "../src/scene/note-landmark";
import { noteIconRefs, repointNote } from "../src/exchange/scene-package";
import { defaultData, migrateData, renameNoteProperty, setNotePrefix } from "../src/settings";

const note = { path: "Garden/Tomatoes.md", basename: "Tomatoes" };

/** Applies a settings object's names, as the plugin does on loading and saving. */
const apply = (data: ReturnType<typeof defaultData>): void => setNoteProperties(data.noteProperties, data.formerNoteProperties, data.notePrefix);

afterEach(() => setNoteProperties());

describe("renaming note properties", () => {
	it("reads and writes a property under the name settings give it", () => {
		const data = defaultData();
		expect(renameNoteProperty(data, "at", "where")).toBeNull();
		apply(data);
		expect(NOTE_PROPERTIES.at).toBe("where");
		const read = readNoteLandmark({ "anv-landmark-on": "[[Map]]", where: [10, 20] }, note);
		expect("landmark" in read && read.landmark.shape).toEqual({ kind: "point", at: { x: 10, y: 20 } });
	});

	it("still reads notes that use the name a property had", () => {
		const data = defaultData();
		renameNoteProperty(data, "at", "where");
		renameNoteProperty(data, "at", "place");
		apply(data);
		expect(data.formerNoteProperties.at).toEqual(["anv-landmark-at", "where"]);
		for (const old of ["anv-landmark-at", "where", "landmark-at"]) {
			const read = readNoteLandmark(currentProperties({ "anv-landmark-on": "[[Map]]", [old]: [1, 2] }), note);
			expect("landmark" in read).toBe(true);
		}
		expect(nameInNote({ where: [1, 2] }, "at")).toBe("where");
		const fm: Record<string, unknown> = { where: [1, 2], other: 1 };
		expect(renameOldProperties(fm)).toBe(true);
		expect(fm).toEqual({ place: [1, 2], other: 1 });
		expect(renameOldInBase('filters:\n  - note["where"] != null\norder:\n  - note.where-else')).toBe('filters:\n  - note["place"] != null\norder:\n  - note.where-else');
	});

	it("refuses a name another property has, or one YAML can't hold", () => {
		const data = defaultData();
		expect(renameNoteProperty(data, "at", "anv-landmark-on")).toMatch(/another/);
		expect(renameNoteProperty(data, "at", "a: b")).toMatch(/can't be/);
		expect(data.noteProperties).toEqual({});
	});

	it("gives a property back its default when left blank", () => {
		const data = defaultData();
		renameNoteProperty(data, "icon", "glyph");
		renameNoteProperty(data, "icon", "");
		expect(data.noteProperties).toEqual({});
		expect(data.formerNoteProperties.icon).toEqual(["glyph"]);
	});

	it("keeps what it's given across saving and loading", () => {
		const data = defaultData();
		setNotePrefix(data, "anv.");
		renameNoteProperty(data, "at", "where");
		const again = migrateData(JSON.parse(JSON.stringify(data)));
		expect(again.notePrefix).toBe("anv.");
		expect(again.noteProperties).toEqual({ at: "where" });
		expect(again.formerNoteProperties).toEqual(data.formerNoteProperties);
	});
});

describe("the property prefix", () => {
	it("starts every name without one of its own", () => {
		const data = defaultData();
		expect(data.notePrefix).toBe("anv-");
		renameNoteProperty(data, "at", "where");
		expect(setNotePrefix(data, "anv.")).toBeNull();
		apply(data);
		expect(NOTE_PROPERTIES.on).toBe("anv.landmark-on");
		expect(NOTE_PROPERTIES.labelColor).toBe("anv.landmark-label-color");
		expect(NOTE_PROPERTIES.at).toBe("where");
		expect(nameInNote({ "anv-landmark-on": "[[Map]]" }, "on")).toBe("anv-landmark-on");
		expect(currentProperties({ "anv-landmark-color": "red" })).toEqual({ "anv.landmark-color": "red" });
	});

	it("can be blank, and refuses what can't start a name", () => {
		const data = defaultData();
		expect(setNotePrefix(data, "")).toBeNull();
		apply(data);
		expect(NOTE_PROPERTIES.on).toBe("landmark-on");
		expect(setNotePrefix(data, "a b")).toMatch(/can't start a property name/);
	});

	it("reads label settings under the prefix", () => {
		const data = defaultData();
		setNotePrefix(data, "x-");
		apply(data);
		const read = readNoteLandmark({ "x-landmark-on": "[[Map]]", "x-landmark-at": [1, 2], "x-landmark-label-color": "red" }, note);
		expect("landmark" in read && read.landmark.labelLook).toMatchObject({ labelColor: "red" });
	});
});

describe("note properties in scene packages", () => {
	it("are written under the default names, and read back under the names in use", () => {
		const data = defaultData();
		setNotePrefix(data, "anv.");
		renameNoteProperty(data, "icon", "glyph");
		apply(data);
		const text = "---\nanv.landmark-on: \"[[Map]]\"\nglyph: image:Pins/well.png\ntags: [x]\n---\nBody: glyph: no\n";
		const packed = withDefaultNames(text);
		expect(packed).toBe("---\nanv-landmark-on: \"[[Map]]\"\nanv-landmark-icon: image:Pins/well.png\ntags: [x]\n---\nBody: glyph: no\n");
		expect(noteIconRefs(packed)).toEqual(["Pins/well.png"]);
		expect(repointNote(packed, new Map([["Pins/well.png", "Imported/well.png"]]))).toContain("anv-landmark-icon: image:Imported/well.png");
		const fm: Record<string, unknown> = { "anv-landmark-on": "[[Map]]", "anv-landmark-icon": "lucide:x" };
		renameOldProperties(fm);
		expect(fm).toEqual({ "anv.landmark-on": "[[Map]]", glyph: "lucide:x" });
	});
});
