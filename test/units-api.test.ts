import { describe, expect, it } from "vitest";
import { unitsApi } from "../src/units-api";
import { Units } from "../src/measure/units";
import { Decimals } from "../src/measure/measure";

const custom = [
	{ name: "league", plural: "", symbol: "", equals: { amount: 3, unit: "mi" } },
	{ name: "span", plural: "", symbol: "", equals: null },
	{ name: "hand", plural: "", symbol: "", equals: { amount: 4, unit: "span" } },
];
const api = (decimals: Decimals = "auto") => unitsApi(() => ({ units: new Units(custom), decimals }));

describe("the vault's units, as the suite sees them", () => {
	it("lists the built-in units, then the user's own, each with its family", () => {
		const list = api().list();
		expect(list.find((u) => u.symbol === "mi")).toEqual({ name: "mile", plural: "miles", symbol: "mi", family: "m" });
		expect(list.find((u) => u.name === "league")).toEqual({ name: "league", plural: "leagues", symbol: "", family: "m" });
		expect(list.find((u) => u.name === "hand")?.family).toBe("span");
		expect(list.findIndex((u) => u.name === "league")).toBeGreaterThan(list.findIndex((u) => u.symbol === "mi"));
	});

	it("finds a unit by name, plural or symbol, ignoring case", () => {
		expect(api().find("Miles")?.name).toBe("mile");
		expect(api().find("lea")).toBeNull();
		expect(api().find("leagues")?.name).toBe("league");
	});

	it("reads a length and nothing else", () => {
		expect(api().read("12 mi")).toEqual({ amount: 12, unit: "mile" });
		expect(api().read("12mi")).toEqual({ amount: 12, unit: "mile" });
		expect(api().read(" 1,200 ft ")).toEqual({ amount: 1200, unit: "foot" });
		expect(api().read("3.5 leagues")).toEqual({ amount: 3.5, unit: "league" });
		expect(api().read(".5 km")).toEqual({ amount: 0.5, unit: "kilometer" });
		expect(api().read("12")).toBeNull();
		expect(api().read("12 goats")).toBeNull();
		expect(api().read("about 12 mi")).toBeNull();
		expect(api().read("12 mi north")).toBeNull();
	});

	it("converts within a family, and not across", () => {
		expect(api().convert(1, "league", "mi")).toBeCloseTo(3);
		expect(api().convert(12, "mi", "km")).toBeCloseTo(19.312, 3);
		expect(api().convert(2, "hand", "span")).toBe(8);
		expect(api().convert(1, "hand", "m")).toBeNull();
		expect(api().convert(1, "goat", "m")).toBeNull();
	});

	it("writes lengths with the Decimals setting, by symbol or by name", () => {
		expect(api().format(19.312128, "km")).toBe("19.3 km");
		expect(api(2).format(19.312128, "km")).toBe("19.31 km");
		expect(api(0).format(19.312128, "km")).toBe("19 km");
		expect(api().format(1, "league")).toBe("1 league");
		expect(api().format(3, "leagues")).toBe("3 leagues");
		expect(api().format(1200, "ft")).toBe("1,200 ft");
		expect(api().format(3, "goats")).toBeNull();
	});
});
