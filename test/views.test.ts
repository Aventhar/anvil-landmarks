import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";
import { Scene } from "../src/scene/types";
import { layerLocked, validSelection } from "../src/editor/draft";
import { showView } from "../src/sidebar/changes";
import {
	deleteView,
	freeViewName,
	renameView,
	saveView,
	setViewChoosesOverlays,
	setViewLayer,
	setViewOverlay,
	shownView,
} from "../src/scene/views";

const SOURCE = [
	"picture: map.png",
	"layers:",
	"  - name: Frame",
	"    frame: frame.svg",
	"  - name: Roads",
	"    image: roads.png",
	"  - name: GM notes",
	"    image: gm.png",
	"    hidden: true",
	"    locked: true",
	"landmarks:",
	"  - at: 10, 20",
	"    label: Cave",
	"    layer: GM notes",
	"overlays:",
	"  - name: Compass",
	"    image: compass.svg",
	"    at: top right",
	"    locked: true",
	"  - name: Scale bar",
	"    scale-bar: true",
	"    at: bottom left",
	"views:",
	"  Player: [Frame, Roads]",
	"  GM:",
	"    layers: [Frame, Roads, GM notes]",
	"    overlays: [Compass]",
].join("\n");

function scene(source = SOURCE): Scene {
	const { block, problems } = readSceneBlock(source);
	expect(problems).toEqual([]);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return block;
}

describe("frames and views", () => {
	it("leave frames out of views when read, without a warning", () => {
		const s = scene();
		expect(s.views.Player).toEqual(["Roads"]);
		expect(s.views.GM).toEqual(["Roads", "GM notes"]);
	});

	it("show a frame in every view, and keep one hidden itself hidden", () => {
		const s = scene();
		showView(s, "GM");
		expect(s.layers[0].hidden).toBe(false);
		s.layers[0].hidden = true;
		showView(s, "Player");
		expect(s.layers[0].hidden).toBe(true);
		expect(shownView(s)).toBe("Player");
	});
});

describe("views, edited", () => {
	it("know which view is shown", () => {
		const s = scene();
		expect(shownView(s)).toBe("Player");
		showView(s, "GM");
		expect(shownView(s)).toBe("GM");
		s.overlays[1].hidden = false;
		expect(shownView(s)).toBe("");
	});

	it("save what's shown, with overlays when the scene has them, in place", () => {
		const s = scene();
		s.layers[1].hidden = true;
		expect(saveView(s, " Handout ")).toBe(true);
		expect(s.views.Handout).toEqual([]);
		expect(s.viewOverlays.Handout).toEqual(["Compass", "Scale bar"]);
		expect(saveView(s, "Player")).toBe(true);
		expect(Object.keys(s.views)).toEqual(["Player", "GM", "Handout"]);
		expect(s.views.Player).toEqual([]);
		expect(saveView(s, "  ")).toBe(false);
		const bare = scene("picture: p.png\nlayers:\n  - name: A\n    image: a.png");
		saveView(bare, "Only A");
		expect(bare.viewOverlays).toEqual({});
	});

	it("rename in place, overlays and all; refuse a taken or empty name", () => {
		const s = scene();
		expect(renameView(s, "GM", "Game master")).toBe(true);
		expect(Object.keys(s.views)).toEqual(["Player", "Game master"]);
		expect(s.viewOverlays).toEqual({ "Game master": ["Compass"] });
		expect(renameView(s, "Player", "Game master")).toBe(false);
		expect(renameView(s, "Player", " ")).toBe(false);
		expect(renameView(s, "Nobody", "X")).toBe(false);
		expect(renameView(s, "Player", "Player")).toBe(true);
	});

	it("delete, and a selected view goes with it", () => {
		const s = scene();
		deleteView(s, "GM");
		expect(s.views).toEqual({ Player: ["Roads"] });
		expect(s.viewOverlays).toEqual({});
		expect(validSelection(s, { kind: "view", name: "GM" })).toEqual({ kind: "scene" });
		expect(validSelection(s, { kind: "view", name: "Player" })).toEqual({ kind: "view", name: "Player" });
	});

	it("switch layers and overlays on and off in the scene's order", () => {
		const s = scene();
		setViewLayer(s, "Player", "GM notes", true);
		setViewLayer(s, "Player", "Roads", false);
		setViewLayer(s, "Player", "Roads", true);
		expect(s.views.Player).toEqual(["Roads", "GM notes"]);
		setViewOverlay(s, "Player", "Compass", true);
		expect(s.viewOverlays.Player).toBeUndefined();
		setViewChoosesOverlays(s, "Player", true);
		expect(s.viewOverlays.Player).toEqual(["Compass", "Scale bar"]);
		setViewOverlay(s, "Player", "Compass", false);
		expect(s.viewOverlays.Player).toEqual(["Scale bar"]);
		setViewOverlay(s, "Player", "Compass", true);
		expect(s.viewOverlays.Player).toEqual(["Compass", "Scale bar"]);
		setViewChoosesOverlays(s, "GM", false);
		expect(s.viewOverlays.GM).toBeUndefined();
	});

	it("find a free name", () => {
		const s = scene();
		expect(freeViewName(s)).toBe("View");
		saveView(s, "View");
		expect(freeViewName(s)).toBe("View 2");
	});

	it("are written the way they're read", () => {
		const s = scene();
		saveView(s, "Handout");
		setViewChoosesOverlays(s, "Handout", false);
		renameView(s, "GM", "GM: all");
		const again = scene(writeScene(s));
		expect(again).toEqual(s);
	});
});

describe("locks", () => {
	it("read and write a locked overlay", () => {
		const s = scene();
		expect(s.overlays.map((o) => o.locked)).toEqual([true, false]);
		const text = writeScene(s);
		expect(text).toContain("  - name: Compass\n    image: compass.svg\n    at: top right\n    locked: true\n");
		expect(scene(text)).toEqual(s);
	});

	it("warn on a lock that isn't true or false", () => {
		const { problems } = readSceneBlock("picture: p.png\noverlays:\n  - scale-bar: true\n    locked: maybe");
		expect(problems.map((p) => p.where)).toEqual(["overlays, item 1, locked"]);
	});

	it("tell a locked layer by name; the picture itself never is", () => {
		const s = scene();
		expect(layerLocked(s, "GM notes")).toBe(true);
		expect(layerLocked(s, "Roads")).toBe(false);
		expect(layerLocked(s, "")).toBe(false);
		expect(layerLocked(s, "Nowhere")).toBe(false);
	});
});
