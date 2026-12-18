import { describe, expect, it } from "vitest";
import { Units } from "../src/measure/units";
import {
	defaultTravelModes,
	durationText,
	readSpeed,
	readTravelItem,
	timeUnitsFor,
	travelText,
	travelTimes,
} from "../src/measure/travel";

const lengths = new Units([{ name: "hex", plural: "hexes", symbol: "", equals: { amount: 6, unit: "mi" } }]);
const watch = { name: "watch", plural: "watches", symbol: "", equals: { amount: 4, unit: "h" } };
const times = timeUnitsFor([watch], null);

const speedOf = (text: string): string => {
	const read = readSpeed(text, lengths, times);
	return "problem" in read ? read.problem : `${read.speed.amount} ${read.speed.distance.def.symbol || read.speed.distance.def.name}/${read.speed.per.def.symbol || read.speed.per.def.name}`;
};

describe("speeds", () => {
	it("reads speeds as people write them", () => {
		expect(speedOf("3 mph")).toBe("3 mi/h");
		expect(speedOf("5 knots")).toBe("5 nmi/h");
		expect(speedOf("30 mi per day")).toBe("30 mi/day");
		expect(speedOf("10 km/h")).toBe("10 km/h");
		expect(speedOf("2 hexes per watch")).toBe("2 hex/watch");
		expect(speedOf("24 miles a day")).toBe("24 mi/day");
	});

	it("says what's wrong with a speed it can't read", () => {
		expect(speedOf("fast")).toMatch(/should be a number/);
		expect(speedOf("3 furlongs per day")).toMatch(/furlongs, which isn't a unit/);
		expect(speedOf("3 mi per fortnight")).toMatch(/fortnight, which isn't a unit of time/);
	});
});

describe("durations", () => {
	it("writes times in the largest sensible units, at most two", () => {
		expect(durationText(2 * 86400 + 3 * 3600, times)).toBe("2 days 3 h");
		expect(durationText(3 * 3600 + 20 * 60, times)).toBe("3 h 20 min");
		expect(durationText(45 * 60, times)).toBe("45 min");
		expect(durationText(86400, times)).toBe("1 day");
		expect(durationText(10, times)).toBe("under a minute");
		// Rounding up carries into the bigger unit.
		expect(durationText(86400 + 23 * 3600 + 59 * 60 + 50, times)).toBe("2 days");
	});

	it("counts days of travel, not of the clock, when a mode travels some hours a day", () => {
		const eight = timeUnitsFor([], 8);
		expect(durationText(19 * 3600, eight)).toBe("2 days 3 h");
	});

	it("answers in the user's own unit when a speed is per one", () => {
		const per = times.find("watch");
		expect(durationText(13 * 3600, times, per)).toBe("3 watches 1 h");
	});
});

describe("travel times on a scene", () => {
	const settings = { units: lengths, timeUnits: [watch], modes: defaultTravelModes(), terrains: [] };
	const scene = { scale: { pixels: 100, amount: 5, unit: "mi" }, units: "mi", travel: ["On foot", "Horse: 15 mi per day", "Balloon"] };

	it("gives each mode's time, a scene's own speed first", () => {
		// 960 px = 48 mi. On foot at 3 mph, 8 h a day: 16 h = 2 days. The horse here, 15 mi a day: 3 days 1.6 h.
		const list = travelTimes(960, scene, settings);
		expect(list[0]).toMatchObject({ name: "On foot", time: "2 days" });
		expect(list[1]).toMatchObject({ name: "Horse", time: "3 days 2 h" });
		expect(list[2]).toMatchObject({ name: "Balloon", problem: "isn't a travel mode in Settings." });
		expect(travelText(list)).toBe("On foot 2 days · Horse 3 days 2 h");
	});

	it("has nothing to say without a scale or modes", () => {
		expect(travelTimes(100, { ...scene, scale: null }, settings)).toEqual([]);
		expect(travelTimes(100, { ...scene, travel: [] }, settings)).toEqual([]);
	});

	it("says when a mode's units don't convert from the scene's", () => {
		const own = new Units([{ name: "span", plural: "", symbol: "", equals: null }]);
		const list = travelTimes(100, { scale: { pixels: 10, amount: 1, unit: "span" }, units: "", travel: ["On foot"] }, { ...settings, units: own });
		expect(list[0]).toMatchObject({ problem: expect.stringMatching(/convert/) as unknown });
	});

	it("reads a scene's travel items", () => {
		expect(readTravelItem("Horse")).toEqual({ name: "Horse", speed: "" });
		expect(readTravelItem("Horse: 20 mi per day")).toEqual({ name: "Horse", speed: "20 mi per day" });
	});
});
