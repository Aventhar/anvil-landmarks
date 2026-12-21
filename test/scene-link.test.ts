import { describe, expect, it } from "vitest";
import { firstSceneIndex, sceneIndexFor, sceneKey, sceneKeys, sceneLinkParts } from "../src/scene/scene-link";
import { NoteLandmark, keepOnlyPlace, readNoteLandmark, removePlace, writePlace } from "../src/scene/note-landmark";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";

const note = { path: "Towns/Greyford.md", basename: "Greyford" };
const landmarkOf = (read: ReturnType<typeof readNoteLandmark>): NoteLandmark | null => ("landmark" in read ? read.landmark : null);
const problemOf = (read: ReturnType<typeof readNoteLandmark>): string => ("problem" in read ? read.problem : "");

describe("naming one of several scenes in a note", () => {
	it("splits a link into its note and the scene id after the #", () => {
		expect(sceneLinkParts("[[Saltmarsh#harbor]]")).toEqual({ note: "Saltmarsh", scene: "harbor" });
		expect(sceneLinkParts("[[Maps/Saltmarsh#harbor|The harbor]]")).toEqual({ note: "Maps/Saltmarsh", scene: "harbor" });
		expect(sceneLinkParts("[[Saltmarsh]]")).toEqual({ note: "Saltmarsh", scene: "" });
		expect(sceneLinkParts("Saltmarsh")).toEqual({ note: "Saltmarsh", scene: "" });
		expect(sceneLinkParts("![[Saltmarsh# north ]]")).toEqual({ note: "Saltmarsh", scene: "north" });
	});

	it("finds the scene by id, or the first for none", () => {
		expect(sceneIndexFor(["", "harbor"], "harbor")).toBe(1);
		expect(sceneIndexFor(["", "harbor"], "")).toBe(0);
		expect(sceneIndexFor(["", "harbor"], "north")).toBe(-1);
		expect(sceneIndexFor([], "")).toBe(-1);
	});

	it("files notes under the note's path for its first scene, and path#id for a named one", () => {
		expect(sceneKey("Saltmarsh.md", "")).toBe("Saltmarsh.md");
		expect(sceneKey("Saltmarsh.md", "harbor")).toBe("Saltmarsh.md#harbor");
		expect(sceneKeys("Saltmarsh.md", true, "")).toEqual(["Saltmarsh.md"]);
		expect(sceneKeys("Saltmarsh.md", true, "harbor")).toEqual(["Saltmarsh.md", "Saltmarsh.md#harbor"]);
		expect(sceneKeys("Saltmarsh.md", false, "harbor")).toEqual(["Saltmarsh.md#harbor"]);
		expect(sceneKeys("Saltmarsh.md", false, "")).toEqual([]);
	});

	it("counts a window before a note's first scene as not a scene", () => {
		const fence = (body: string): string => ["```anvil-landmarks", body, "```"].join("\n");
		expect(firstSceneIndex([fence("picture: a.png"), fence("picture: b.png")].join("\n\n"))).toBe(0);
		expect(firstSceneIndex([fence('show: "[[Other]]"'), fence("picture: b.png")].join("\n\n"))).toBe(1);
		expect(firstSceneIndex("No scenes here.")).toBe(0);
	});

	it("reads and writes a scene's id, first in the block", () => {
		const { block } = readSceneBlock("id: harbor\npicture: harbor.png\n");
		expect(block?.kind === "scene" && block.id).toBe("harbor");
		expect(block?.kind === "scene" && writeScene(block).startsWith("id: harbor\npicture: harbor.png\n")).toBe(true);
		const plain = readSceneBlock("picture: map.png\n").block;
		expect(plain?.kind === "scene" && plain.id).toBe("");
		expect(plain?.kind === "scene" && writeScene(plain).includes("id:")).toBe(false);
	});

	it("makes characters a link can't hold dashes, and says so", () => {
		const read = readSceneBlock("id: north#2\npicture: map.png\n");
		expect(read.block?.kind === "scene" && read.block.id).toBe("north-2");
		expect(read.problems.some((p) => p.where === "id")).toBe(true);
	});
});

describe("a note on several scenes", () => {
	const fm = (): Record<string, unknown> => ({
		"anv-landmark-on": ["[[Saltmarsh]]", "[[Coast#north]]"],
		"anv-landmark-at": ["1240, 860", "310, 95"],
		"anv-landmark-icon": "lucide:house",
	});

	it("reads its place on each scene from the matching entry", () => {
		const first = landmarkOf(readNoteLandmark(fm(), note, 0));
		const second = landmarkOf(readNoteLandmark(fm(), note, 1));
		expect(first?.shape).toEqual({ kind: "point", at: { x: 1240, y: 860 } });
		expect(second?.shape).toEqual({ kind: "point", at: { x: 310, y: 95 } });
		expect(second?.place).toBe(1);
		// The rest is the same on every scene.
		expect(second?.icon).toEqual(first?.icon);
	});

	it("takes points as lists too", () => {
		const read = readNoteLandmark({ ...fm(), "anv-landmark-at": [[1240, 860], [310, 95]] }, note, 1);
		expect(landmarkOf(read)?.shape).toEqual({ kind: "point", at: { x: 310, y: 95 } });
	});

	it("says which scene has no place, and how to give it one", () => {
		const short = { ...fm(), "anv-landmark-at": ["1240, 860"] };
		expect(problemOf(readNoteLandmark(short, note, 1))).toContain("second scene");
		// One point written as two numbers is one place, not two.
		expect(problemOf(readNoteLandmark({ ...fm(), "anv-landmark-at": [1240, 860] }, note, 0))).toContain("one entry per scene");
	});

	it("reads a note on one scene as it always has", () => {
		const read = readNoteLandmark({ "anv-landmark-on": "[[Saltmarsh]]", "anv-landmark-at": [1240, 860] }, note);
		expect(landmarkOf(read)?.shape).toEqual({ kind: "point", at: { x: 1240, y: 860 } });
	});

	it("moves its place on one scene, leaving the other alone", () => {
		const props = fm();
		writePlace(props, { kind: "point", at: { x: 400, y: 100 } }, 1);
		expect(props["anv-landmark-at"]).toEqual(["1240, 860", "400, 100"]);
		writePlace(props, { kind: "area", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] }, 0);
		expect(props["anv-landmark-area"]).toEqual(["0,0 10,0 10,10", ""]);
		expect(props["anv-landmark-at"]).toEqual(["", "400, 100"]);
	});

	it("moves a note on one scene as before", () => {
		const props: Record<string, unknown> = { "anv-landmark-on": "[[Saltmarsh]]", "anv-landmark-at": [1, 2] };
		writePlace(props, { kind: "path", points: [{ x: 0, y: 0 }, { x: 5, y: 5 }] }, -1);
		expect(props).toEqual({ "anv-landmark-on": "[[Saltmarsh]]", "anv-landmark-path": "0,0 5,5" });
	});

	it("is taken off one scene, and written as a note on one scene when one is left", () => {
		const props = fm();
		removePlace(props, 0);
		expect(props).toEqual({ "anv-landmark-on": "[[Coast#north]]", "anv-landmark-at": [310, 95], "anv-landmark-icon": "lucide:house" });
		removePlace(props, -1);
		expect(props).toEqual({});
	});

	it("keeps only one scene's place, for a note imported onto that scene", () => {
		const props = fm();
		keepOnlyPlace(props, 1);
		expect(props["anv-landmark-at"]).toEqual([310, 95]);
	});
});
