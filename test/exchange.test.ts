import { describe, expect, it } from "vitest";
import { Choice, Definitions, applyImport, exportText, planImport, readExchange } from "../src/measure/exchange";
import { readTerrain, readTravelMode, readUnitDef } from "../src/settings";
import { readGridPreset } from "../src/grid-presets";

const readers = { unit: readUnitDef, mode: readTravelMode, terrain: readTerrain, grid: readGridPreset };

const mine: Definitions = {
	units: [{ name: "league", plural: "", symbol: "", equals: { amount: 3, unit: "mi" } }],
	timeUnits: [],
	travel: [
		{ name: "On foot", icon: "🚶", speed: "3 mph", hoursPerDay: 8 },
		{ name: "Horse", icon: "🐎", speed: "30 mi per day", hoursPerDay: 8 },
	],
	terrains: [{ name: "Forest", cost: 2, color: "", modes: { Horse: 3 } }],
	grids: [{ name: "Wilderness", grid: "hex 6 mi flat", color: "", weight: 1, opacity: 0.4, major: null, labels: true, rule: "straight" }],
};

const read = (text: string): Definitions => {
	const result = readExchange(text, readers);
	if ("problem" in result) throw new Error(result.problem);
	return result.definitions;
};

describe("exporting and importing units and modes", () => {
	it("writes the sections chosen, and reads them back", () => {
		const text = exportText(mine, ["units", "travel"]);
		expect(JSON.parse(text)).not.toHaveProperty("timeUnits");
		expect(read(text)).toEqual({ ...mine, timeUnits: [], terrains: [], grids: [] });
		expect(read(exportText(mine, ["terrains"])).terrains).toEqual(mine.terrains);
		expect(read(exportText(mine, ["grids"])).grids).toEqual(mine.grids);
	});

	it("refuses files that aren't units and modes", () => {
		expect(readExchange("{", readers)).toHaveProperty("problem");
		expect(readExchange('{"kind":"layout"}', readers)).toHaveProperty("problem");
	});

	it("adds what's new, skips what's the same, and asks about what differs", () => {
		const theirs: Definitions = {
			units: [{ name: "League", plural: "", symbol: "", equals: { amount: 3, unit: "mi" } }],
			timeUnits: [{ name: "watch", plural: "watches", symbol: "", equals: { amount: 4, unit: "h" } }],
			travel: [
				{ name: "Horse", icon: "🐎", speed: "40 mi per day", hoursPerDay: 8 },
				{ name: "Cart", icon: "", speed: "2 mph", hoursPerDay: 8 },
			],
			terrains: [],
			grids: [],
		};
		const plan = planImport(mine, theirs);
		// The league differs only in how its name is written, which counts as different.
		expect(plan.map((p) => `${p.item.name}:${p.status}`)).toEqual(["League:different", "watch:new", "Horse:different", "Cart:new"]);

		const keepBoth = new Map<(typeof plan)[number], Choice>([[plan[2], "both"]]);
		const both = applyImport(mine, plan, keepBoth);
		expect(both.definitions.travel.map((m) => m.name)).toEqual(["On foot", "Horse", "Horse 2", "Cart"]);
		expect(both).toMatchObject({ added: 3, replaced: 0, skipped: 1 });

		const take = applyImport(mine, plan, new Map<(typeof plan)[number], Choice>([[plan[2], "theirs"]]));
		expect(take.definitions.travel[1].speed).toBe("40 mi per day");
		expect(take.replaced).toBe(1);
		// Nothing chosen keeps yours.
		expect(applyImport(mine, plan, new Map()).definitions.travel[1].speed).toBe("30 mi per day");
	});
});
