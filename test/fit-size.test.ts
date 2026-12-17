import { describe, expect, it } from "vitest";
import { MIN_FITTED_HEIGHT, fittedSize } from "../src/view/fit-size";

const frame = { width: 2, height: 2 };

describe("a scene fitted to its picture", () => {
	it("fills the note's width, as tall as the picture's shape needs", () => {
		expect(fittedSize({ width: 2000, height: 1400 }, { width: 702, height: 900 }, frame)).toEqual({ width: null, height: 492 });
	});

	it("counts a toolbar strip in its height", () => {
		expect(fittedSize({ width: 2000, height: 1000 }, { width: 802, height: 900 }, { width: 2, height: 40 })).toEqual({ width: null, height: 440 });
	});

	it("stops at the pane's height, and narrows to keep the shape", () => {
		expect(fittedSize({ width: 1000, height: 2000 }, { width: 802, height: 602 }, frame)).toEqual({ width: 302, height: 602 });
	});

	it("is never too short to use", () => {
		expect(fittedSize({ width: 4000, height: 400 }, { width: 302, height: 900 }, frame).height).toBe(MIN_FITTED_HEIGHT);
		expect(fittedSize({ width: 1000, height: 2000 }, { width: 800, height: 50 }, frame)).toEqual({ width: 82, height: MIN_FITTED_HEIGHT + 2 });
	});
});
