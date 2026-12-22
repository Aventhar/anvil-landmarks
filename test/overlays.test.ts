import { describe, expect, it } from "vitest";
import { keepBoxInside, overlayPlaceText, placeFromBox, readOverlayPlace, scaleBar, shiftInside } from "../src/overlays";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";

const scene = (lines: string[]) => {
	const { block, problems } = readSceneBlock(["picture: p.png", ...lines].join("\n"));
	if (block?.kind !== "scene") throw new Error("not a scene");
	return { scene: block, problems };
};

describe("frames", () => {
	it("are read as pictures on top, stretched over the picture, and written that way", () => {
		const { scene: s, problems } = scene(["layers:", "  - name: Border", "    frame: Frames/old map.png", "    opacity: 0.9"]);
		expect(problems).toEqual([]);
		expect(s.layers[0].content).toEqual({ kind: "image", file: "Frames/old map.png", onTop: true, stretched: true });
		expect(writeScene(s)).toContain("  - name: Border\n    image: Frames/old map.png\n    on-top: true\n    size: picture\n    opacity: 0.9\n");
		expect(readSceneBlock(writeScene(s)).block).toEqual(s);
	});

	it("take on-top and a stretched size on any picture layer, and warn on-top elsewhere", () => {
		const { scene: s, problems } = scene(["layers:", "  - name: Mount", "    image: m.png", "    on-top: true", "  - name: Paper", "    image: p.png", "    size: picture", "    at: 10, 10", "  - name: Ink", "    drawing: d.svg", "    on-top: true"]);
		expect(s.layers[0].content).toEqual({ kind: "image", file: "m.png", onTop: true });
		expect(s.layers[1].content).toEqual({ kind: "image", file: "p.png", stretched: true });
		expect(s.layers[1].at).toEqual({ x: 0, y: 0 });
		expect(problems.map((p) => p.where)).toEqual(["layers, item 3, on-top"]);
	});

	it("can't also be a picture or a grid", () => {
		const { scene: s, problems } = scene(["layers:", "  - name: Both", "    frame: a.png", "    image: b.png"]);
		expect(s.layers).toEqual([]);
		expect(problems[0].message).toMatch(/more than one of a picture \(image:\), a frame/);
	});
});

describe("overlays", () => {
	it("read their corner and how far in", () => {
		expect(readOverlayPlace("top right")).toEqual({ value: { corner: "top right", offset: { x: 16, y: 16 } } });
		expect(readOverlayPlace("Bottom-Left 12, 40")).toEqual({ value: { corner: "bottom left", offset: { x: 12, y: 40 } } });
		expect(readOverlayPlace("middle")).toHaveProperty("problem");
		expect(overlayPlaceText({ corner: "top left", offset: { x: 16, y: 16 } })).toBe("top left");
		expect(overlayPlaceText({ corner: "bottom right", offset: { x: 8.4, y: 30 } })).toBe("bottom right 8, 30");
	});

	it("are pictures or the scale bar, named, and go round the block", () => {
		const { scene: s, problems } = scene([
			"scale: 100 px = 5 mi",
			"overlays:",
			"  - image: Overlays/compass rose.svg",
			"    width: 120",
			"  - name: Scale",
			"    scale-bar: true",
			"    at: bottom right 24, 24",
			"    hidden: true",
		]);
		expect(problems).toEqual([]);
		expect(s.overlays).toEqual([
			{ name: "compass rose", content: { kind: "image", file: "Overlays/compass rose.svg" }, corner: "top right", offset: { x: 16, y: 16 }, width: 120, hidden: false, locked: false },
			{ name: "Scale", content: { kind: "scale-bar" }, corner: "bottom right", offset: { x: 24, y: 24 }, width: null, hidden: true, locked: false },
		]);
		const text = writeScene(s);
		expect(text).toContain("overlays:\n  - name: compass rose\n    image: Overlays/compass rose.svg\n    at: top right\n    width: 120\n");
		expect(readSceneBlock(text).block).toEqual(s);
	});

	it("skip what shows nothing, or two things, or a name taken", () => {
		const { scene: s, problems } = scene([
			"overlays:",
			"  - name: Empty",
			"  - image: a.png",
			"    scale-bar: true",
			"  - name: Rose",
			"    image: rose.png",
			"  - name: Rose",
			"    image: other.png",
			"  - name: Odd",
			"    image: odd.png",
			"    at: center",
		]);
		expect(s.overlays.map((o) => o.name)).toEqual(["Rose", "Odd"]);
		expect(s.overlays[1].corner).toBe("top right");
		expect(problems.map((p) => p.where)).toEqual(["overlays, item 1", "overlays, item 2", "overlays, item 4", "overlays, item 5, at"]);
	});

	it("dropped somewhere, keep their place from the nearest corner", () => {
		const view = { width: 800, height: 600 };
		expect(placeFromBox({ x: 20, y: 30, width: 100, height: 50 }, view)).toEqual({ corner: "top left", offset: { x: 20, y: 30 } });
		expect(placeFromBox({ x: 680, y: 500, width: 100, height: 50 }, view)).toEqual({ corner: "bottom right", offset: { x: 20, y: 50 } });
		expect(placeFromBox({ x: 700, y: -10, width: 120, height: 40 }, view)).toEqual({ corner: "top right", offset: { x: 0, y: 0 } });
	});

	it("dropped partly past an edge, are kept inside the view", () => {
		const view = { width: 800, height: 600 };
		// Past the left and bottom edges: moved in to them.
		expect(placeFromBox({ x: -40, y: 580, width: 100, height: 50 }, view)).toEqual({ corner: "bottom left", offset: { x: 0, y: 0 } });
		// Its middle past the right edge still keeps it from the right.
		expect(placeFromBox({ x: 780, y: 100, width: 100, height: 50 }, view)).toEqual({ corner: "top right", offset: { x: 0, y: 100 } });
	});

	it("are moved the least they can to lie inside the view", () => {
		const view = { width: 800, height: 600 };
		expect(shiftInside({ x: 20, y: 30, width: 100, height: 50 }, view)).toEqual({ x: 0, y: 0 });
		expect(shiftInside({ x: 750, y: -20, width: 100, height: 50 }, view)).toEqual({ x: -50, y: 20 });
		expect(keepBoxInside({ x: 750, y: 580, width: 100, height: 50 }, view)).toEqual({ x: 700, y: 550, width: 100, height: 50 });
		// Bigger than the view: lined up with its top left.
		expect(keepBoxInside({ x: 100, y: -30, width: 900, height: 700 }, view)).toEqual({ x: 0, y: 0, width: 900, height: 700 });
	});
});

describe("the scale bar", () => {
	it("shows the longest round length that fits", () => {
		// 100 px = 5 mi: 0.05 mi a picture pixel. At 100%, 160 px is 8 mi: the bar is 5 mi, 100 px.
		expect(scaleBar(0.05, 1, 160)).toEqual({ amount: 5, width: 100 });
		// At 400%, 160 px is 2 mi.
		expect(scaleBar(0.05, 4, 160)).toEqual({ amount: 2, width: 160 });
		// At 25%, 160 px is 32 mi: 20 mi, 100 px.
		expect(scaleBar(0.05, 0.25, 160)).toEqual({ amount: 20, width: 100 });
		// Small lengths stay round.
		expect(scaleBar(0.001, 1, 150)?.amount).toBe(0.1);
		expect(scaleBar(0, 1, 150)).toBeNull();
	});
});

describe("turned overlays", () => {
	it("read a picture's turn, and write it back", () => {
		const { scene: s, problems } = scene(["overlays:", "  - name: Compass", "    image: compass.svg", "    turned: 375°"]);
		expect(problems).toEqual([]);
		expect(s.overlays[0].turned).toBe(15);
		expect(writeScene(s)).toContain("    turned: 15");
	});

	it("leave out a turn of none", () => {
		const { scene: s } = scene(["overlays:", "  - name: Compass", "    image: compass.svg", "    turned: 0"]);
		expect(s.overlays[0].turned).toBeUndefined();
		expect(writeScene(s)).not.toContain("turned");
	});

	it("keep the scale bar straight", () => {
		const { scene: s, problems } = scene(["overlays:", "  - scale-bar: true", "    turned: 30"]);
		expect(s.overlays[0].turned).toBeUndefined();
		expect(problems.map((p) => p.where)).toEqual(["overlays, item 1, turned"]);
	});

	it("warn about a turn that isn't a number", () => {
		const { problems } = scene(["overlays:", "  - name: Compass", "    image: compass.svg", "    turned: north"]);
		expect(problems.map((p) => p.where)).toEqual(["overlays, item 1, turned"]);
	});
});
