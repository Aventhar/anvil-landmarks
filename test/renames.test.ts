import { describe, expect, it } from "vitest";
import { copyName, defaultData, migrateData, putTerrain, putTravelMode, putUnit } from "../src/settings";
import { findMode, travelTimes } from "../src/measure/travel";
import { findTerrain } from "../src/measure/terrain";
import { UnitDef, Units } from "../src/measure/units";
import { findByName, formerNamesAfter } from "../src/measure/renames";

/**
 * M29: renaming a travel mode, a terrain or a unit in settings mustn't leave the scenes
 * written with its old name without it. Each keeps the names it had, and they still find it.
 */
describe("renaming what scenes name", () => {
	it("keeps a travel mode's old name, and finds it by it", () => {
		const data = defaultData();
		const horse = data.travel[1];
		putTravelMode(data, horse, { ...horse, name: "Pony" });
		const pony = data.travel[1];
		expect(pony).toMatchObject({ name: "Pony", formerNames: ["Horse"] });
		expect(findMode(data.travel, "horse")).toBe(pony);
		// Terrains' own costs for it follow it.
		expect(data.terrains.find((t) => t.name === "Forest")?.modes).toEqual({ Pony: 3 });
		// A scene that lists the old name still gets its time, under the name in use.
		const times = travelTimes(100, { scale: { pixels: 100, amount: 1, unit: "mi" }, units: "", travel: ["Horse"] }, { units: new Units(), timeUnits: [], modes: data.travel, terrains: [] });
		expect(times[0]).toMatchObject({ name: "Pony" });
		expect(times[0]).toHaveProperty("time");
	});

	it("lets the name in use win over an old one, and renaming back forgets it", () => {
		const data = defaultData();
		const horse = data.travel[1];
		putTravelMode(data, horse, { ...horse, name: "Pony" });
		putTravelMode(data, null, { name: "Horse", icon: "", speed: "40 mi per day", hoursPerDay: 8 });
		expect(findMode(data.travel, "Horse")?.speed).toBe("40 mi per day");
		putTravelMode(data, data.travel[1], { ...data.travel[1], name: "Old horse" });
		putTravelMode(data, data.travel[1], { ...data.travel[1], name: "Pony" });
		expect(data.travel[1].formerNames).toEqual(["Horse", "Old horse"]);
		expect(formerNamesAfter({ name: "Pony", formerNames: ["Horse"] }, ["horse"])).toEqual(["Pony"]);
	});

	it("keeps a terrain's old name, for areas and roads that name it", () => {
		const data = defaultData();
		const forest = data.terrains[1];
		putTerrain(data.terrains, forest, { ...forest, name: "Woods" });
		expect(findTerrain(data.terrains, "forest")?.name).toBe("Woods");
		expect(findByName(data.terrains, "")).toBeUndefined();
	});

	it("keeps a unit's old name, plural and symbol, and units defined from it follow", () => {
		const league: UnitDef = { name: "league", plural: "", symbol: "lea", equals: { amount: 3, unit: "mi" } };
		const march: UnitDef = { name: "march", plural: "", symbol: "", equals: { amount: 2, unit: "leagues" } };
		const list = putUnit([league, march], league, { ...league, name: "league of the realm", symbol: "lr" });
		expect(list[0].formerNames).toEqual(["league", "lea"]);
		expect(list[1].equals).toEqual({ amount: 2, unit: "lr" });
		const units = new Units(list);
		expect(units.find("leagues")?.def.name).toBe("league of the realm");
		expect(units.find("lea")?.def.name).toBe("league of the realm");
		expect(units.find("march")?.factor).toBeCloseTo(2 * 3 * 1609.344);
		expect(units.problems).toEqual([]);
	});

	it("saves and reads the old names", () => {
		const data = defaultData();
		putTravelMode(data, data.travel[0], { ...data.travel[0], name: "Walking" });
		putTerrain(data.terrains, data.terrains[0], { ...data.terrains[0], name: "Track" });
		data.units = putUnit([], null, { name: "hex", plural: "", symbol: "", equals: { amount: 6, unit: "mi" } });
		data.units = putUnit(data.units, data.units[0], { ...data.units[0], name: "cell" });
		const read = migrateData(JSON.parse(JSON.stringify(data)));
		expect(read.travel[0].formerNames).toEqual(["On foot"]);
		expect(read.terrains[0].formerNames).toEqual(["Road"]);
		expect(read.units[0].formerNames).toEqual(["hex"]);
	});

	it("names copies so they don't clash", () => {
		expect(copyName("Forest", [{ name: "Forest" }, { name: "forest 2" }])).toBe("Forest 3");
	});
});
