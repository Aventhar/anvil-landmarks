import { describe, expect, it } from "vitest";
import { inZoomRange, readZoomRange } from "../src/scene/values";
import { writeScene, zoomRangeText } from "../src/scene/write";
import { readSceneBlock } from "../src/scene/read";
import { noteProperties, readNoteLandmark } from "../src/scene/note-landmark";

describe("zoom ranges", () => {
	it("read as people write them", () => {
		expect(readZoomRange("150% to 400%")).toEqual({ value: { min: 1.5, max: 4 } });
		expect(readZoomRange("50-200")).toEqual({ value: { min: 0.5, max: 2 } });
		expect(readZoomRange("from 150%")).toEqual({ value: { min: 1.5, max: null } });
		expect(readZoomRange("Up to 80%")).toEqual({ value: { min: null, max: 0.8 } });
		expect(readZoomRange(150)).toEqual({ value: { min: 1.5, max: null } });
		expect(readZoomRange("big")).toHaveProperty("problem");
		expect(readZoomRange("400% to 150%")).toHaveProperty("problem");
	});

	it("write back as they read", () => {
		for (const text of ["150% to 400%", "from 150%", "up to 80%", "from 12.5%"]) {
			const read = readZoomRange(text);
			if ("problem" in read) throw new Error(read.problem);
			expect(zoomRangeText(read.value)).toBe(text);
		}
	});

	it("say what shows at a zoom", () => {
		expect(inZoomRange(null, 0.1)).toBe(true);
		expect(inZoomRange({ min: 1.5, max: null }, 1.2)).toBe(false);
		expect(inZoomRange({ min: 1.5, max: null }, 1.5)).toBe(true);
		expect(inZoomRange({ min: null, max: 1 }, 1)).toBe(true);
		expect(inZoomRange({ min: null, max: 1 }, 1.01)).toBe(false);
	});

	it("go on layers, landmarks and notes", () => {
		const source = ["picture: p.png", "layers:", "  - name: Towns", "    zoom: from 150%", "landmarks:", "  - at: 1, 2", "    label: Hamlet", "    zoom: 200% to 800%"].join("\n");
		const { block, problems } = readSceneBlock(source);
		expect(problems).toEqual([]);
		if (block?.kind !== "scene") throw new Error("not a scene");
		expect(block.layers[0].zoom).toEqual({ min: 1.5, max: null });
		expect(block.landmarks[0].zoom).toEqual({ min: 2, max: 8 });
		expect(writeScene(block)).toContain("    zoom: from 150%\n");
		const again = readSceneBlock(writeScene(block)).block;
		expect(again).toEqual(block);
		expect(noteProperties(block.landmarks[0], "[[Map]]", "Hamlet")["anv-landmark-zoom"]).toBe("200% to 800%");
		const note = readNoteLandmark({ "anv-landmark-on": "[[Map]]", "anv-landmark-at": [1, 2], "anv-landmark-zoom": "from 300%" }, { path: "Hamlet.md", basename: "Hamlet" });
		expect("landmark" in note && note.landmark.zoom).toEqual({ min: 3, max: null });
		const bad = readNoteLandmark({ "anv-landmark-on": "[[Map]]", "anv-landmark-at": [1, 2], "anv-landmark-zoom": "soon" }, { path: "Hamlet.md", basename: "Hamlet" });
		expect("landmark" in bad && bad.landmark.zoom).toBeNull();
	});
});
