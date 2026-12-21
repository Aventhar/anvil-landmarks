import { afterEach, describe, expect, it } from "vitest";
import { blankLook } from "../src/look";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";
import { noteProperties } from "../src/scene/note-landmark";
import { isColor } from "../src/scene/values";
import { bakeColorIn, currentColor, setPaletteColors } from "../src/palette-colors";
import { GridPreset } from "../src/grid-presets";

const ink = { id: "ink", name: "Ink", value: "#2a2118" };

describe("palette colors in scenes", () => {
	afterEach(() => setPaletteColors([]));

	it("are colors, as theme variables are; a fallback must be a color too", () => {
		expect(isColor("var(--anvil-color-ink, #2a2118)")).toBe(true);
		expect(isColor("var(--anvil-color-ink, rgba(0, 0, 0, 0.5))")).toBe(true);
		expect(isColor("var(--text-muted)")).toBe(true);
		expect(isColor("var(--anvil-color-ink, #zz)")).toBe(false);
		expect(isColor("var(nope)")).toBe(false);
	});

	it("are brought up to date as they're written", () => {
		setPaletteColors([ink]);
		expect(currentColor("var(--al-color-ink, #000)")).toBe("var(--anvil-color-ink, #2a2118)");
		expect(currentColor("var(--anvil-color-gone, #123)")).toBe("var(--anvil-color-gone, #123)");
		expect(currentColor("teal")).toBe("teal");
		expect(currentColor("")).toBe("");
	});

	it("go round the block, quoted, and onto notes", () => {
		const source = [
			"picture: p.png",
			"look:",
			'  color: "var(--al-color-ink, #000)"',
			"layers:",
			"  - name: Grid",
			"    grid: square 5 ft",
			'    color: "var(--anvil-color-ink, #000)"',
			"landmarks:",
			"  - at: 1, 2",
			"    label: Inn",
			'    color: "var(--anvil-color-ink, #000)"',
		].join("\n");
		const { block, problems } = readSceneBlock(source);
		expect(problems).toEqual([]);
		if (block?.kind !== "scene") throw new Error("not a scene");
		expect(block.landmarks[0].color).toBe("var(--anvil-color-ink, #000)");
		setPaletteColors([ink]);
		const written = writeScene(block);
		expect(written).toContain('  color: "var(--anvil-color-ink, #2a2118)"');
		expect(written).toContain('    color: "var(--anvil-color-ink, #2a2118)"');
		expect(written).not.toContain("--al-color-");
		const again = readSceneBlock(written);
		expect(again.problems).toEqual([]);
		expect(noteProperties(block.landmarks[0], "Map", "Inn")["anv-landmark-color"]).toBe("var(--anvil-color-ink, #2a2118)");
	});

	it("deleted, are written into the vault's look and grid presets", () => {
		const look = { ...blankLook(), color: "var(--anvil-color-ink, #2a2118)", labelBackground: "none" };
		const presets = [{ name: "Ink grid", grid: "square 5 ft", color: "var(--al-color-ink, #2a2118)", weight: 1, opacity: 1, major: 0, labels: false }] as unknown as GridPreset[];
		expect(bakeColorIn(look, presets, ink)).toBe(true);
		expect(look.color).toBe("#2a2118");
		expect(look.labelBackground).toBe("none");
		expect(presets[0].color).toBe("#2a2118");
		expect(bakeColorIn(look, presets, ink)).toBe(false);
	});
});
