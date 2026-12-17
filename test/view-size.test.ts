import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";
import { Scene, SceneWindow } from "../src/scene/types";
import { viewSizeText, readAlign, readViewSize } from "../src/scene/values";
import { setSize } from "../src/view/fit-size";

const scene = (source: string): { scene: Scene; where: string[] } => {
	const { block, problems } = readSceneBlock(source);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return { scene: block, where: problems.map((p) => p.where) };
};

describe("viewer viewSize", () => {
	it("read a width and height in pixels, or a share of the note's width", () => {
		expect(readViewSize("800 x 500")).toEqual({ value: { width: 800, widthUnit: "px", height: 500 } });
		expect(readViewSize("800px × 500px")).toEqual({ value: { width: 800, widthUnit: "px", height: 500 } });
		expect(readViewSize("60% x 400")).toEqual({ value: { width: 60, widthUnit: "%", height: 400 } });
		for (const bad of ["500", "0 x 500", "120% x 400", "wide x tall", "800 x 50%"]) expect(readViewSize(bad)).toHaveProperty("problem");
	});

	it("are written as they're read", () => {
		expect(viewSizeText({ width: 800, widthUnit: "px", height: 500 })).toBe("800 x 500");
		expect(viewSizeText({ width: 100, widthUnit: "%", height: 320 })).toBe("100% x 320");
	});

	it("go round the block with align; center and fitting are left out", () => {
		const { scene: s, where } = scene("picture: p.png\nview-size: 800 x 500\nalign: right");
		expect(where).toEqual([]);
		expect(s.viewSize).toEqual({ width: 800, widthUnit: "px", height: 500 });
		expect(s.align).toBe("right");
		expect(writeScene(s)).toBe("picture: p.png\nview-size: 800 x 500\nalign: right\n");
		const plain = scene("picture: p.png").scene;
		expect([plain.viewSize, plain.align]).toEqual([null, "center"]);
		expect(writeScene(plain)).toBe("picture: p.png\n");
	});

	it("replace height:, which is no longer read", () => {
		const { scene: s, where } = scene("picture: p.png\nheight: 400");
		expect(s.viewSize).toBeNull();
		expect(where).toEqual(["height"]);
	});

	it("warn on a bad align, keeping center; centre counts", () => {
		expect(scene("picture: p.png\nalign: middle").where).toEqual(["align"]);
		expect(readAlign("Centre")).toEqual({ value: "center" });
	});

	it("work for windows too", () => {
		const { block, problems } = readSceneBlock('show: "[[Map]]"\nview-size: 400 x 300\nalign: left');
		expect(problems).toEqual([]);
		expect((block as SceneWindow).viewSize).toEqual({ width: 400, widthUnit: "px", height: 300 });
		expect((block as SceneWindow).align).toBe("left");
	});
});

describe("a set size in a note", () => {
	it("keeps its shape, shrinking for a narrower note", () => {
		expect(setSize({ width: 800, widthUnit: "px", height: 500 }, { width: 1200, height: 900 })).toEqual({ width: 800, height: 500 });
		expect(setSize({ width: 800, widthUnit: "px", height: 500 }, { width: 400, height: 900 })).toEqual({ width: 400, height: 250 });
	});

	it("takes a share of the note's width at a set height", () => {
		expect(setSize({ width: 100, widthUnit: "%", height: 320 }, { width: 700, height: 900 })).toEqual({ width: null, height: 320 });
		expect(setSize({ width: 50, widthUnit: "%", height: 320 }, { width: 700, height: 900 })).toEqual({ width: 350, height: 320 });
	});
});
