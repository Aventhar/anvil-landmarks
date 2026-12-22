import { describe, expect, it } from "vitest";
import { arrivalCalendar, arrivalOffset, arrivals, arrivalsCopyText, arrivalText, DateReader, travelDays } from "../src/measure/arrival";
import { defaultTravelModes, timeUnitsFor, travelTimes } from "../src/measure/travel";
import { Units } from "../src/measure/units";

/** A calendar of 30-day months, "1 Thawmoot 1042" from day 0, read and written by a fake Anvil-Chronicles. */
const MONTHS = ["Thawmoot", "Seedtide"];
const reader: DateReader = {
	parseDate(text, calendar) {
		if (calendar !== "Reach") return null;
		const year = /^(\d+)$/.exec(text);
		if (year) return { calendar: "Reach", day: 0, precision: "year", text: year[1] };
		const day = /^(\d+) (\w+) (\d+)$/.exec(text);
		const month = day ? MONTHS.indexOf(day[2]) : -1;
		if (!day || month < 0) return null;
		return { calendar: "Reach", day: month * 30 + Number(day[1]) - 1, precision: "day", text };
	},
	formatDay(day, calendar) {
		if (calendar !== "Reach") return null;
		return `${(day % 30) + 1} ${MONTHS[Math.floor(day / 30) % 2]} 1042`;
	},
};

describe("travel days", () => {
	it("counts in the mode's own days", () => {
		expect(travelDays(16 * 3600, timeUnitsFor([], 8))).toBe(2);
		expect(travelDays(12 * 3600, timeUnitsFor([], null))).toBe(0.5);
	});

	it("come with each travel time", () => {
		const lengths = new Units([]);
		const scene = { scale: { pixels: 100, amount: 5, unit: "mi" }, units: "mi", travel: ["On foot"] };
		// 960 px = 48 mi, on foot at 3 mph and 8 h a day: 16 h, two days.
		const [foot] = travelTimes(960, scene, { units: lengths, timeUnits: [], modes: defaultTravelModes(), terrains: [] });
		expect(foot).toMatchObject({ time: "2 days", days: 2 });
	});
});

describe("arrival day", () => {
	it("counts the day of leaving as the first, and part of a day as a whole one", () => {
		expect(arrivalOffset(0)).toBe(0);
		expect(arrivalOffset(0.4)).toBe(0);
		expect(arrivalOffset(1)).toBe(0);
		expect(arrivalOffset(1.0000001)).toBe(0);
		expect(arrivalOffset(1.1)).toBe(1);
		expect(arrivalOffset(2)).toBe(1);
		expect(arrivalOffset(2.375)).toBe(2);
		expect(arrivalOffset(Number.NaN)).toBe(0);
	});

	it("says the same day for a day or less", () => {
		expect(arrivalText(0, "1 Thawmoot 1042")).toBe("the same day");
		expect(arrivalText(2, "3 Thawmoot 1042")).toBe("3 Thawmoot 1042");
	});
});

describe("the calendar arrivals are in", () => {
	it("is the scene's, whatever its case, or the default", () => {
		expect(arrivalCalendar(undefined, ["Reach", "Harptos"], "Reach")).toEqual({ calendar: "Reach", note: "" });
		expect(arrivalCalendar("harptos", ["Reach", "Harptos"], "Reach")).toEqual({ calendar: "Harptos", note: "" });
	});

	it("says so when the scene's isn't one the vault has", () => {
		expect(arrivalCalendar("Elder", ["Reach"], "Reach")).toEqual({
			calendar: "Reach",
			note: "Anvil-Chronicles has no calendar named Elder, so dates are in Reach.",
		});
		expect(arrivalCalendar("Elder", [], null).calendar).toBeNull();
	});
});

describe("arrivals", () => {
	const modes = [
		{ name: "On foot", days: 2.375 },
		{ name: "Horse", days: 0.8 },
	];

	it("dates each mode's arrival from the day of leaving", () => {
		expect(arrivals("29 Thawmoot 1042", "Reach", modes, reader)).toEqual({
			leaving: "29 Thawmoot 1042",
			arrivals: [
				{ name: "On foot", text: "1 Seedtide 1042" },
				{ name: "Horse", text: "the same day" },
			],
		});
	});

	it("has nothing to say with no day typed", () => {
		expect(arrivals("  ", "Reach", modes, reader)).toBeNull();
	});

	it("says, quietly, what's wrong with the day typed", () => {
		expect(arrivals("someday", "Reach", modes, reader)).toEqual({ problem: "Couldn't read someday as a date in Reach." });
		expect(arrivals("1042", "Reach", modes, reader)).toEqual({ problem: "1042 is a whole year: give a day to count from." });
	});

	it("never throws, whatever the calendar does", () => {
		const broken: DateReader = {
			parseDate: () => {
				throw new Error("boom");
			},
			formatDay: () => null,
		};
		expect(arrivals("1 Thawmoot 1042", "Reach", modes, broken)).toEqual({ problem: "Anvil-Chronicles couldn't read that date." });
		const mute: DateReader = { parseDate: reader.parseDate, formatDay: () => null };
		expect(arrivals("1 Thawmoot 1042", "Reach", modes, mute)).toEqual({ problem: "Couldn't write the arrival as a date in Reach." });
	});

	it("copies as one line", () => {
		expect(arrivalsCopyText("1 Thawmoot 1042", [{ name: "On foot", text: "3 Thawmoot 1042" }])).toBe("Leaving 1 Thawmoot 1042 · Arriving 3 Thawmoot 1042");
		expect(
			arrivalsCopyText("1 Thawmoot 1042", [
				{ name: "On foot", text: "3 Thawmoot 1042" },
				{ name: "Horse", text: "the same day" },
			])
		).toBe("Leaving 1 Thawmoot 1042 · Arriving: On foot 3 Thawmoot 1042; Horse the same day");
		expect(arrivalsCopyText("1 Thawmoot 1042", [])).toBe("");
	});
});
