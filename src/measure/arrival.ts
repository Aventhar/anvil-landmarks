/**
 * Arrival dates: the day a measured journey ends, from the day it leaves and its
 * travel time, in one of the vault's calendars from Anvil-Chronicles. See DESIGN.md,
 * "Travel time". Plain code, no Obsidian, so it's tested on its own: the calendar is
 * whatever reads and writes its dates.
 */

import type { AnvilChroniclesApi } from "../kit/contracts/chronicles";
import type { Units } from "./units";

/** What arrival dates need from Anvil-Chronicles. */
export type DateReader = Pick<AnvilChroniclesApi, "parseDate" | "formatDay">;

/**
 * A time in a travel mode's own days: for a mode that travels 8 hours a day, 8 hours is
 * one day.
 */
export function travelDays(seconds: number, times: Units): number {
	const day = times.find("day");
	return seconds / (day && day.factor > 0 ? day.factor : 86400);
}

/**
 * How many days after leaving a journey arrives. The day it leaves is its first day of
 * travel, and a part of a day counts as a whole one: 2 days 3 h arrives on the third
 * day, two after leaving. A day or less arrives the same day.
 */
export function arrivalOffset(days: number): number {
	if (!(days > 1) || !Number.isFinite(days)) return 0;
	// A hair over a whole day is rounding in the sums, not an hour more of travel.
	return Math.ceil(days - 1e-6) - 1;
}

/** One travel mode's arrival: its name, and the day in the calendar's words or "the same day". */
export interface Arrival {
	name: string;
	text: string;
}

/** "the same day", or the day it arrives. */
export function arrivalText(offset: number, date: string): string {
	return offset === 0 ? "the same day" : date;
}

/**
 * The calendar arrivals are dated in: the scene's, when it names one the vault has
 * (whatever its case), or else the default. A note says when the scene's isn't found.
 */
export function arrivalCalendar(named: string | undefined, calendars: string[], fallback: string | null): { calendar: string | null; note: string } {
	const wanted = named?.trim() ?? "";
	if (!wanted) return { calendar: fallback, note: "" };
	const found = calendars.find((c) => c.toLowerCase() === wanted.toLowerCase());
	if (found) return { calendar: found, note: "" };
	return {
		calendar: fallback,
		note: `Anvil-Chronicles has no calendar named ${wanted}${fallback ? `, so dates are in ${fallback}` : ""}.`,
	};
}

/**
 * When each mode arrives, leaving on the day typed: the day as the calendar writes it,
 * and each mode's arrival. Nothing when no day is typed; a problem, in a few words, when
 * the calendar can't read it as a day.
 */
export function arrivals(
	leavingText: string,
	calendar: string,
	modes: Array<{ name: string; days: number }>,
	reader: DateReader
): { leaving: string; arrivals: Arrival[] } | { problem: string } | null {
	const typed = leavingText.trim();
	if (!typed) return null;
	try {
		const leaving = reader.parseDate(typed, calendar);
		if (!leaving) return { problem: `Couldn't read ${typed} as a date in ${calendar}.` };
		if (leaving.precision !== "day") return { problem: `${leaving.text} is a whole ${leaving.precision}: give a day to count from.` };
		const list: Arrival[] = [];
		for (const mode of modes) {
			const offset = arrivalOffset(mode.days);
			const date = offset === 0 ? leaving.text : reader.formatDay(leaving.day + offset, leaving.calendar);
			if (date === null) return { problem: `Couldn't write the arrival as a date in ${leaving.calendar}.` };
			list.push({ name: mode.name, text: arrivalText(offset, date) });
		}
		return { leaving: leaving.text, arrivals: list };
	} catch {
		// Another plugin's code: whatever goes wrong there is a quiet line here, never an error.
		return { problem: "Anvil-Chronicles couldn't read that date." };
	}
}

/**
 * The arrivals for copying: "Leaving 1 Thawmoot · Arriving 3 Thawmoot", or with
 * several modes, "Leaving 1 Thawmoot · Arriving: On foot 3 Thawmoot; Horse the same day".
 */
export function arrivalsCopyText(leaving: string, list: Arrival[]): string {
	if (!list.length) return "";
	if (list.length === 1) return `Leaving ${leaving} · Arriving ${list[0].text}`;
	return `Leaving ${leaving} · Arriving: ${list.map((a) => `${a.name} ${a.text}`).join("; ")}`;
}
