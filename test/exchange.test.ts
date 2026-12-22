import { describe, expect, it } from "vitest";
import { Choice, Definitions, LISTS, addImported, applyImport, listBody, planImport, readExchange, readList } from "../src/measure/exchange";
import { packExchange } from "../src/kit/exchange";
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

/** A file of definitions as versions before 1.8.0 wrote it. */
const oldFile = (definitions: Partial<Definitions>): string => JSON.stringify({ kind: "anvil-landmarks-units", version: 1, ...definitions });

describe("exporting and importing units and modes", () => {
	it("reads files from before 1.8.0", () => {
		const text = oldFile({ units: mine.units, travel: mine.travel });
		expect(read(text)).toEqual({ ...mine, timeUnits: [], terrains: [], grids: [] });
		expect(read(oldFile({ terrains: mine.terrains })).terrains).toEqual(mine.terrains);
		expect(read(oldFile({ grids: mine.grids })).grids).toEqual(mine.grids);
	});

	it("exports each list on its own, and reads it back", () => {
		for (const list of ["units", "travel", "terrains", "grids"] as const) {
			const text = packExchange(LISTS[list].kind, listBody(mine, list));
			const result = readList(text, list, readers);
			if ("problem" in result) throw new Error(result.problem);
			for (const key of LISTS[list].sections) expect(result.definitions[key]).toEqual(mine[key]);
		}
		// A list's file is no other list's.
		expect(readList(packExchange(LISTS.travel.kind, listBody(mine, "travel")), "terrains", readers)).toHaveProperty("problem");
	});

	it("imports one list from a file from before 1.8.0, leaving the rest", () => {
		const result = readList(oldFile({ travel: mine.travel, terrains: mine.terrains }), "terrains", readers);
		if ("problem" in result) throw new Error(result.problem);
		expect(result.definitions).toEqual({ units: [], timeUnits: [], travel: [], terrains: mine.terrains, grids: [] });
		expect(readList(oldFile({ travel: mine.travel }), "terrains", readers)).toEqual({ problem: "This file has no terrains in it." });
	});

	it("adds imports the suite's way: the same skipped, a name taken as (imported)", () => {
		const theirs: Definitions = {
			units: [{ name: "league", plural: "leagues", symbol: "lea", equals: { amount: 4, unit: "mi" } }],
			timeUnits: [],
			travel: [
				{ name: "Horse", icon: "🐎", speed: "30 mi per day", hoursPerDay: 8 },
				{ name: "Cart", icon: "", speed: "2 mph", hoursPerDay: 8, formerNames: ["Wagon"] },
			],
			terrains: [{ name: "Forest", cost: 3, color: "", modes: {} }],
			grids: [{ ...mine.grids[0], name: "Hexes, 1 mile" }],
		};
		const builtIn = (section: string, name: string): boolean => section === "grids" && name === "Hexes, 1 mile";
		const { definitions, added, skipped } = addImported(mine, theirs, builtIn);
		expect(skipped).toBe(1);
		expect(added).toEqual(["league (imported)", "Cart", "Forest (imported)", "Hexes, 1 mile (imported)"]);
		// A renamed unit gives up its plural and symbol, which are another's.
		expect(definitions.units[1]).toEqual({ name: "league (imported)", plural: "", symbol: "", equals: { amount: 4, unit: "mi" } });
		expect(definitions.travel.find((m) => m.name === "Cart")).not.toHaveProperty("formerNames");
		expect(definitions.terrains.map((t) => t.name)).toEqual(["Forest", "Forest (imported)"]);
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
