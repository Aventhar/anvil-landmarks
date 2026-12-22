// Generated from anvil-kit 1.16.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * What Anvil-Chronicles offers the rest of the suite: dates in the vault's own
 * calendars, read and written in each calendar's words ("15 Thawmoot 1042 AF").
 *
 * Kept here, not in the plugin, so another plugin can type against it without
 * depending on the Anvil-Chronicles repo. The plugin implements this interface; the
 * compiler holds the two together.
 *
 * Version 1 (kit 1.15.0). Adding a method keeps the version; removing or changing one
 * raises it.
 */

import type { Component } from "obsidian";
import type { AnvilApi } from "../registry";

export const CHRONICLES_PLUGIN_ID = "anvil-chronicles";
export const CHRONICLES_API_VERSION = 1;

/** A date read in a calendar: the day it starts on, and how much of it was given. */
export interface ChroniclesDate {
	/** The calendar it's in, by name. */
	calendar: string;
	/** Days from the calendar's first day: comparable, and days can be added to it. */
	day: number;
	/** A year alone, a month, or a day. */
	precision: "year" | "month" | "day";
	/** Minutes after midnight, in the calendar's own hours, when a time was given. */
	minutes?: number;
	/** The date in the calendar's own words, as its format writes it. */
	text: string;
}

export interface AnvilChroniclesApi extends AnvilApi {
	/** The vault's calendars, by name, the default first. */
	calendars(): string[];
	/** The calendar for notes and blocks that don't name one, or null with none. */
	defaultCalendar(): string | null;
	/**
	 * A date from text, in a calendar by name (the default when left out), or null
	 * when it isn't one there, or there's no such calendar.
	 */
	parseDate(text: string, calendar?: string): ChroniclesDate | null;
	/** A day of a calendar in its own words, or null for a calendar the vault lacks. */
	formatDay(day: number, calendar?: string): string | null;
	/** Today in a calendar that has one (a calendar may follow the real date, or set its own "today"). */
	today(calendar?: string): ChroniclesDate | null;
	/** Calls back when a calendar is added, changed or removed, or the default changes. */
	onCalendarsChanged(callback: () => void, owner: Component): void;
}
