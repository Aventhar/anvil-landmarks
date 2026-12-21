import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";
import { Scene } from "../src/scene/types";
import { noteProperties, readNoteLandmark } from "../src/scene/note-landmark";
import { readStatus } from "../src/scene/values";
import { badgeText, reviewCount, reviewText, toggledStatus } from "../src/review";

const SOURCE = [
	"picture: screen.png",
	"landmarks:",
	"  - at: 10, 20",
	"    label: Contrast",
	"    status: open",
	"    number: 1",
	"  - at: 30, 40",
	"    label: VAT",
	"    status: done",
	'    number: "A2"',
	"  - at: 50, 60",
	"    label: Logo",
	"  - at: 70, 80",
	"    label: Odd",
	"    status: maybe",
].join("\n");

function read(): { scene: Scene; where: string[] } {
	const { block, problems } = readSceneBlock(SOURCE);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return { scene: block, where: problems.map((p) => p.where) };
}

describe("review status in a block", () => {
	it("reads open and resolved (and other words for them), and a number as text", () => {
		const { scene: s, where } = read();
		expect(s.landmarks.map((l) => [l.status, l.number])).toEqual([
			["open", "1"],
			["resolved", "A2"],
			[null, ""],
			[null, ""],
		]);
		expect(where).toEqual(["landmarks, item 4, status"]);
	});

	it("goes round the block", () => {
		const { scene: s } = read();
		const text = writeScene(s);
		expect(text).toContain('    status: open\n    number: "1"\n');
		expect(text).toContain("    status: resolved\n    number: A2\n");
		expect(readSceneBlock(text).block).toEqual(s);
	});

	it("knows the words people use", () => {
		expect(readStatus("To do")).toEqual({ value: "open" });
		expect(readStatus("Fixed")).toEqual({ value: "resolved" });
		expect(readStatus(true)).toEqual({ value: "resolved" });
		expect("problem" in readStatus("later")).toBe(true);
	});
});

describe("review status on a note", () => {
	it("is read from anv-landmark-status and anv-landmark-number, and written back", () => {
		const read = readNoteLandmark({ "anv-landmark-on": "[[Shop]]", "anv-landmark-at": [1, 2], "anv-landmark-status": "Closed", "anv-landmark-number": 7 }, { path: "Comments/Fonts.md", basename: "Fonts" });
		if (!("landmark" in read)) throw new Error(read.problem);
		expect([read.landmark.status, read.landmark.number]).toEqual(["resolved", "7"]);
		const props = noteProperties(read.landmark, "[[Shop]]", "Fonts");
		expect([props["anv-landmark-status"], props["anv-landmark-number"]]).toEqual(["resolved", "7"]);
	});

	it("is left off a note that isn't in a review, and a bad one doesn't lose the landmark", () => {
		const read = readNoteLandmark({ "anv-landmark-on": "[[Shop]]", "anv-landmark-at": [1, 2], "anv-landmark-status": "someday" }, { path: "a.md", basename: "a" });
		if (!("landmark" in read)) throw new Error(read.problem);
		expect(read.landmark.status).toBeNull();
		expect(noteProperties(read.landmark, "[[Shop]]", "a")["anv-landmark-status"]).toBeUndefined();
	});
});

describe("counting and changing", () => {
	it("counts what's open and resolved", () => {
		const { scene: s } = read();
		const count = reviewCount([...s.landmarks, null]);
		expect(count).toEqual({ open: 1, resolved: 1 });
		expect(reviewText(count)).toBe("1 open, 1 resolved");
		expect(reviewText({ open: 0, resolved: 0 })).toBe("");
	});

	it("resolves what's open and reopens what's resolved", () => {
		expect(toggledStatus("open")).toBe("resolved");
		expect(toggledStatus("resolved")).toBe("open");
		expect(toggledStatus(null)).toBe("open");
	});

	it("keeps a badge short", () => {
		expect(badgeText(" 12345 ")).toBe("1234");
	});
});
