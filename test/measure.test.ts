import { describe, expect, it } from "vitest";
import { areaText, figures, figuresText, formatNumber, lengthText, sceneRuler } from "../src/measure/measure";
import { Units, convert, readEquals } from "../src/measure/units";

const custom = new Units([
	{ name: "league", plural: "", symbol: "", equals: { amount: 3, unit: "mi" } },
	{ name: "hex", plural: "hexes", symbol: "", equals: { amount: 2, unit: "league" } },
	{ name: "span", plural: "", symbol: "sp", equals: null },
	{ name: "stride", plural: "", symbol: "", equals: { amount: 4, unit: "span" } },
	{ name: "loop", plural: "", symbol: "", equals: { amount: 1, unit: "knot" } },
	{ name: "knot", plural: "", symbol: "", equals: { amount: 1, unit: "loop" } },
	{ name: "Mile", plural: "", symbol: "", equals: { amount: 1, unit: "km" } },
]);

describe("units", () => {
	it("finds built-in units by symbol, name, plural and other spellings", () => {
		const units = new Units();
		expect(units.find("mi")?.def.name).toBe("mile");
		expect(units.find("Miles")?.def.symbol).toBe("mi");
		expect(units.find("meters")?.def.symbol).toBe("m");
		expect(units.find("furlong")).toBeNull();
	});

	it("converts within a family, through any chain", () => {
		const ft = custom.find("ft");
		const m = custom.find("m");
		const hex = custom.find("hexes");
		const mi = custom.find("mi");
		if (!ft || !m || !hex || !mi) throw new Error("missing");
		expect(convert(10, ft, m)).toBeCloseTo(3.048);
		expect(convert(1, hex, mi)).toBeCloseTo(6);
		const span = custom.find("sp");
		const stride = custom.find("stride");
		if (!span || !stride) throw new Error("missing");
		expect(convert(2, stride, span)).toBe(8);
		// A unit of its own doesn't convert to real lengths.
		expect(convert(1, span, m)).toBeNull();
		expect(custom.family(span).map((u) => u.def.name)).toEqual(["span", "stride"]);
	});

	it("reports units it can't work out, and doesn't let one take a built-in's name", () => {
		expect(custom.problems.map((p) => p.name).sort()).toEqual(["Mile", "knot", "loop"]);
		expect(custom.find("loop")).toBeNull();
		expect(custom.find("Mile")?.def.symbol).toBe("mi");
	});

	it("reads what a unit equals", () => {
		expect(readEquals("3 mi")).toEqual({ amount: 3, unit: "mi" });
		expect(readEquals("0.5 nautical mile")).toEqual({ amount: 0.5, unit: "nautical mile" });
		expect(readEquals("mi")).toBeNull();
		expect(readEquals("0 mi")).toBeNull();
	});
});

describe("measuring", () => {
	const units = new Units();

	it("writes numbers with grouped thousands and sensible decimals", () => {
		expect(formatNumber(1234.567, "auto")).toBe("1,235");
		expect(formatNumber(42.66, "auto")).toBe("42.7");
		expect(formatNumber(3.25, "auto")).toBe("3.25");
		expect(formatNumber(3, 2)).toBe("3.00");
	});

	it("measures in pixels without a scale", () => {
		const ruler = sceneRuler({ scale: null, units: "" }, units);
		expect(lengthText(86, ruler, "auto")).toBe("86 px");
		expect(areaText(1600, ruler, "auto")).toBe("1,600 px²");
	});

	it("measures in the scene's units, converting from the scale's", () => {
		const scene = { scale: { pixels: 40, amount: 1, unit: "ft" }, units: "" };
		expect(lengthText(400, sceneRuler(scene, units), "auto")).toBe("10 ft");
		const inMeters = sceneRuler({ ...scene, units: "m" }, units);
		expect(lengthText(400, inMeters, 2)).toBe("3.05 m");
		expect(areaText(1600 * 100, sceneRuler(scene, units), "auto")).toBe("100 ft²");
		// Shown in another unit on the spot.
		expect(lengthText(400, sceneRuler(scene, units, "in"), 0)).toBe("120 in");
	});

	it("falls back to the scale's unit, saying why", () => {
		const scene = { scale: { pixels: 100, amount: 5, unit: "mi" }, units: "span" };
		const ruler = sceneRuler(scene, units);
		expect(ruler.unit?.def.symbol).toBe("mi");
		expect(ruler.note).toMatch(/span/);
		// A scale in a unit the vault doesn't know still measures, in that unit as written.
		const unknown = sceneRuler({ scale: { pixels: 10, amount: 1, unit: "furlong" }, units: "" }, units);
		expect(lengthText(50, unknown, "auto")).toBe("5 furlong");
	});

	it("names units without symbols, one or many", () => {
		const scene = { scale: { pixels: 100, amount: 1, unit: "league" }, units: "" };
		const ruler = sceneRuler(scene, custom);
		expect(lengthText(100, ruler, 0)).toBe("1 league");
		expect(lengthText(300, ruler, 0)).toBe("3 leagues");
		expect(areaText(40000, ruler, 0)).toBe("4 sq leagues");
	});

	it("gives the figures for each kind of measurement", () => {
		const ruler = sceneRuler({ scale: { pixels: 10, amount: 1, unit: "m" }, units: "" }, units);
		const square = [
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 100, y: 100 },
			{ x: 0, y: 100 },
		];
		expect(figuresText(figures("area", square, ruler, "auto"))).toBe("Area 100 m² · Perimeter 40 m");
		expect(figuresText(figures("path", square, ruler, "auto"))).toBe("Length 30 m · Last leg 10 m");
		expect(figuresText(figures("ruler", square.slice(0, 2), ruler, "auto"))).toBe("Length 10 m");
		expect(figures("radius", square.slice(0, 2), ruler, 0)[1].value).toBe("314 m²");
	});
});
