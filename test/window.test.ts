import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";
import { Scene } from "../src/scene/types";
import { NoteLandmark } from "../src/scene/note-landmark";
import { deleteOverlay, renameOverlay } from "../src/editor/draft";
import { showView } from "../src/sidebar/changes";
import { findFocus, linkPath, windowScene, contractPlace } from "../src/window-plan";

const SOURCE = [
	"picture: map.png",
	"layers:",
	"  - name: Roads",
	"    image: roads.png",
	"  - name: GM notes",
	"    image: gm.png",
	"landmarks:",
	"  - at: 10, 20",
	"    label: The Drowned Bell",
	"    aliases: [Bell]",
	"  - at: 30, 40",
	"    label: Old Gate",
	"    id: gate",
	"overlays:",
	"  - name: Compass",
	"    image: compass.svg",
	"  - name: Scale",
	"    scale-bar: true",
	"views:",
	"  Player: [Roads]",
	"  GM:",
	"    layers: [Roads, GM notes]",
	"    overlays: [Scale, Legend]",
].join("\n");

function scene(): { scene: Scene; where: string[] } {
	const { block, problems } = readSceneBlock(SOURCE);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return { scene: block, where: problems.map((p) => p.where) };
}

describe("views choosing overlays", () => {
	it("read the long form, and leave out overlays the scene doesn't have", () => {
		const { scene: s, where } = scene();
		expect(s.views).toEqual({ Player: ["Roads"], GM: ["Roads", "GM notes"] });
		expect(s.viewOverlays).toEqual({ GM: ["Scale"] });
		expect(where).toEqual(["views, GM, overlays"]);
	});

	it("go round the block, the short form staying short", () => {
		const { scene: s } = scene();
		const text = writeScene(s);
		expect(text).toContain("views:\n  Player: [Roads]\n  GM:\n    layers: [Roads, GM notes]\n    overlays: [Scale]\n");
		const again = readSceneBlock(text);
		expect(again.problems).toEqual([]);
		expect(again.block).toEqual(s);
	});

	it("show their overlays; a view that doesn't choose leaves them alone", () => {
		const { scene: s } = scene();
		s.overlays[1].hidden = true;
		expect(showView(s, "Player")).toBe(true);
		expect(s.overlays.map((o) => o.hidden)).toEqual([false, true]);
		expect(showView(s, "GM")).toBe(true);
		expect(s.layers.map((l) => l.hidden)).toEqual([false, false]);
		expect(s.overlays.map((o) => o.hidden)).toEqual([true, false]);
		expect(showView(s, "Nobody")).toBe(false);
	});

	it("follow an overlay renamed, and forget one deleted", () => {
		const { scene: s } = scene();
		renameOverlay(s, 1, "Scale bar");
		expect(s.viewOverlays.GM).toEqual(["Scale bar"]);
		deleteOverlay(s, 1);
		expect(s.overlays.map((o) => o.name)).toEqual(["Compass"]);
		expect(s.viewOverlays.GM).toEqual([]);
	});
});

describe("windows", () => {
	it("read the note `show` names", () => {
		expect(linkPath('"[[Saltmarsh]]"'.slice(1, -1))).toBe("Saltmarsh");
		expect(linkPath("[[Maps/Saltmarsh|the town]]")).toBe("Maps/Saltmarsh");
		expect(linkPath("[[Saltmarsh#Docks]]")).toBe("Saltmarsh");
		expect(linkPath(" Saltmarsh.md ")).toBe("Saltmarsh.md");
	});

	it("focus on a landmark by id, label or another name, the scene's before its notes'", () => {
		const { scene: s } = scene();
		const note = { ...s.landmarks[0], label: "Harbor Inn", aliases: [], id: "", note: "Harbor Inn.md" } as NoteLandmark;
		expect(findFocus(s, [note], "gate")).toEqual({ kind: "block", index: 1 });
		expect(findFocus(s, [note], "the drowned bell")).toEqual({ kind: "block", index: 0 });
		expect(findFocus(s, [note], "bell")).toEqual({ kind: "block", index: 0 });
		expect(findFocus(s, [null, note], "Harbor inn")).toEqual({ kind: "note", index: 1 });
		expect(findFocus(s, [note], "Nowhere")).toBeNull();
		expect(findFocus(s, [note], "")).toBeNull();
	});

	it("show the scene through their view, at their height, leaving the scene itself alone", () => {
		const { scene: s } = scene();
		const shown = windowScene(s, { view: "Player", viewSize: { width: 100, widthUnit: "%", height: 240 }, align: "left" });
		expect(shown.problems).toEqual([]);
		expect(shown.scene.layers.map((l) => l.hidden)).toEqual([false, true]);
		expect(shown.scene.viewSize).toEqual({ width: 100, widthUnit: "%", height: 240 });
		expect(shown.scene.align).toBe("left");
		expect(s.viewSize).toBeNull();
		expect(windowScene(s, { view: "", viewSize: null, align: "center" }).scene.viewSize).toBeNull();
		expect(s.layers.map((l) => l.hidden)).toEqual([false, false]);
		expect(windowScene(s, { view: "Players", viewSize: null, align: "center" }).problems[0]).toMatch(/no view named "Players": it has Player, GM/);
	});

	it("are read from their block", () => {
		const { block, problems } = readSceneBlock('show: "[[Saltmarsh]]"\nfocus: The Drowned Bell\nzoom: 2\nview: Player\nstudy: where\nview-size: 100% x 300');
		expect(problems).toEqual([]);
		expect(block).toEqual({ kind: "window", format: 1, show: "[[Saltmarsh]]", focus: "The Drowned Bell", zoom: 2, view: "Player", study: "where", tour: "", compare: null, viewSize: { width: 100, widthUnit: "%", height: 300 }, align: "center" });
	});
});

describe("a window asked for through the contract", () => {
	it("reads its size and place as a block writes them", () => {
		expect(contractPlace({ viewSize: "640 x 320", align: "right" })).toEqual({ viewSize: { width: 640, widthUnit: "px", height: 320 }, align: "right", problems: [] });
		expect(contractPlace({ viewSize: "60% x 400" }).viewSize).toEqual({ width: 60, widthUnit: "%", height: 400 });
	});

	it("leaves the size to the scene and centers it when nothing is asked", () => {
		expect(contractPlace({})).toEqual({ viewSize: null, align: "center", problems: [] });
	});

	it("says what it can't read, and leaves it to the scene", () => {
		const place = contractPlace({ viewSize: "tall", align: "middle" });
		expect(place.viewSize).toBeNull();
		expect(place.align).toBe("center");
		expect(place.problems).toHaveLength(2);
	});
});
