/**
 * Travel time: how long a length takes for each way of traveling the user defines.
 * Speeds are written as people say them (3 mph, 30 mi per day, 5 knots, 2 hexes per
 * watch), and times in the largest sensible units (2 days 3 h). See DESIGN.md,
 * "Travel time". Plain code, no Obsidian, so it's tested on its own.
 */

import { Scene } from "../scene/types";
import { sceneRuler } from "./measure";
import { Cost, TerrainDef, TerrainPart, routeCost } from "./terrain";
import { Unit, UnitDef, Units, pluralOf, timeBase } from "./units";
import { findByName } from "./renames";
import { travelDays } from "./arrival";

/** A travel mode as settings keep it. */
export interface TravelModeDef {
	name: string;
	/** As a landmark's icon is written: "lucide:footprints", or an emoji. "" for none. */
	icon: string;
	/** As written: "3 mph", "30 mi per day". */
	speed: string;
	/** Hours of travel in a day, or null for traveling round the clock. */
	hoursPerDay: number | null;
	/**
	 * Its cost on ground no terrain covers, when it isn't ×1: impassable for a riverboat
	 * that keeps to water. Left out when ×1.
	 */
	ground?: Cost;
	/** Names it had before a rename: scenes that list one of them still find it. */
	formerNames?: string[];
}

/** The travel mode of that name, whatever its case, or of a name it had before a rename. */
export function findMode(modes: TravelModeDef[], name: string): TravelModeDef | undefined {
	return findByName(modes, name);
}

/** The modes a vault starts with, for the samples to work out of the box. */
export function defaultTravelModes(): TravelModeDef[] {
	return [
		{ name: "On foot", icon: "🚶", speed: "3 mph", hoursPerDay: 8 },
		{ name: "Horse", icon: "🐎", speed: "30 mi per day", hoursPerDay: 8 },
		{ name: "Riverboat", icon: "⛵", speed: "5 knots", hoursPerDay: 10 },
	];
}

export interface Speed {
	amount: number;
	distance: Unit;
	per: Unit;
}

/** Speeds written as one word. */
const SHORT_SPEEDS: Record<string, [string, string]> = {
	mph: ["mi", "h"],
	kph: ["km", "h"],
	kmh: ["km", "h"],
	knot: ["nmi", "h"],
	knots: ["nmi", "h"],
	kn: ["nmi", "h"],
	kt: ["nmi", "h"],
};

const NUMBER = String.raw`(\d+(?:\.\d+)?|\.\d+)`;

/**
 * "3 mph", "30 mi per day", "10 km/h", "2 hexes a watch", "5 knots". A problem when
 * it can't be read, or names a unit the vault doesn't have.
 */
export function readSpeed(text: string, lengths: Units, times: Units): { speed: Speed } | { problem: string } {
	const written = text.trim();
	const short = new RegExp(`^${NUMBER}\\s*([a-z]+)$`, "i").exec(written);
	const pair = SHORT_SPEEDS[short?.[2]?.toLowerCase() ?? ""];
	let amount: number;
	let distanceText: string;
	let perText: string;
	if (short && pair) {
		amount = Number(short[1]);
		[distanceText, perText] = pair;
	} else {
		const long = new RegExp(`^${NUMBER}\\s*(.+?)\\s*(?:/|\\s+per\\s+|\\s+an?\\s+)\\s*(.+)$`, "i").exec(written);
		if (!long) return { problem: "should be a number, a unit and a time, such as 3 mph or 30 mi per day." };
		amount = Number(long[1]);
		distanceText = long[2];
		perText = long[3];
	}
	if (!(amount > 0)) return { problem: "should be more than nothing." };
	const distance = lengths.find(distanceText);
	if (!distance) return { problem: `goes in ${distanceText}, which isn't a unit this vault knows.` };
	const per = times.find(perText);
	if (!per) return { problem: `is per ${perText}, which isn't a unit of time this vault knows.` };
	return { speed: { amount, distance, per } };
}

/** The time units for a mode: the built-in ones, a day being its hours of travel, and the user's own. */
export function timeUnitsFor(custom: UnitDef[], hoursPerDay: number | null): Units {
	return new Units(custom, timeBase(hoursPerDay));
}

/** "2 days", "1 h", "3 watches". */
function amountOf(count: number, unit: Unit): string {
	if (unit.def.symbol) return `${count} ${unit.def.symbol}`;
	return `${count} ${count === 1 ? unit.def.name : pluralOf(unit.def)}`;
}

/**
 * A time in the largest sensible units, at most two of them: "2 days 3 h", "3 h 20
 * min", "45 min". A speed per one of the user's own units of time is answered in it:
 * "3 watches 1 h".
 */
export function durationText(seconds: number, times: Units, per: Unit | null = null): string {
	const find = (text: string): Unit => times.find(text) as Unit;
	const standard = [find("day"), find("h"), find("min")];
	const scale = per && !per.builtIn ? [per, ...standard.filter((u) => u.factor < per.factor)] : standard;
	if (seconds < 30) return "under a minute";
	const i = Math.max(0, scale.findIndex((u) => seconds >= u.factor));
	const big = seconds >= scale[i].factor ? scale[i] : scale[scale.length - 1];
	const next = scale[scale.indexOf(big) + 1];
	if (!next) return amountOf(Math.round(seconds / big.factor), big);
	const inNext = Math.round(seconds / next.factor);
	const perBig = big.factor / next.factor;
	const whole = Math.floor((inNext + 1e-9) / perBig);
	const rest = Math.round(inNext - whole * perBig);
	return rest ? `${amountOf(whole, big)} ${amountOf(rest, next)}` : amountOf(whole, big);
}

/** One of a scene's travel modes: as written in the block, "Horse" or "Horse: 20 mi per day". */
export function readTravelItem(text: string): { name: string; speed: string } {
	const colon = text.indexOf(":");
	if (colon < 0) return { name: text.trim(), speed: "" };
	return { name: text.slice(0, colon).trim(), speed: text.slice(colon + 1).trim() };
}

/**
 * A mode's time, or the terrain it can't cross, or why it can't be worked out. A time
 * also comes in the mode's own days of travel, for dating an arrival.
 */
export type TravelTime =
	| { name: string; icon: string; time: string; days: number }
	| { name: string; icon: string; blocked: string }
	| { name: string; icon: string; problem: string };

/** What travel times need from settings. */
export interface TravelSettings {
	units: Units;
	timeUnits: UnitDef[];
	modes: TravelModeDef[];
	terrains: TerrainDef[];
}

/**
 * How long a length on the scene takes for each of its travel modes. None without a
 * scale. A mode that can't be worked out says why, rather than vanishing. With the
 * terrain the route goes through, each stretch counts at its terrain's cost for the
 * mode, in proportion to the length (a length counted on a grid included), and a mode
 * that meets impassable terrain says which.
 */
export function travelTimes(
	pixels: number,
	scene: Pick<Scene, "scale" | "units" | "travel">,
	settings: TravelSettings,
	terrain: TerrainPart[] = []
): TravelTime[] {
	if (!scene.scale || !scene.travel.length) return [];
	const ruler = sceneRuler(scene, settings.units);
	const unit = ruler.unit;
	return scene.travel.map((item): TravelTime => {
		const { name, speed: override } = readTravelItem(item);
		const mode = findMode(settings.modes, name);
		const icon = mode?.icon ?? "";
		if (!mode) return { name, icon, problem: "isn't a travel mode in Settings." };
		if (!unit) return { name: mode.name, icon, problem: `can't be worked out: ${scene.scale?.unit} isn't a unit this vault knows.` };
		const times = timeUnitsFor(settings.timeUnits, mode.hoursPerDay);
		const read = readSpeed(override || mode.speed, settings.units, times);
		if ("problem" in read) return { name: mode.name, icon, problem: `Its speed ${read.problem}` };
		const { speed } = read;
		if (speed.distance.root !== unit.root) {
			return { name: mode.name, icon, problem: `goes in ${speed.distance.def.name}s, which don't convert from ${unit.def.name}s.` };
		}
		const cost = routeCost(terrain, settings.terrains, mode);
		if ("blocked" in cost) return { name: mode.name, icon, blocked: cost.blocked };
		const distance = pixels * cost.factor * ruler.perPixel * unit.factor;
		const perSecond = (speed.amount * speed.distance.factor) / speed.per.factor;
		const seconds = distance / perSecond;
		return { name: mode.name, icon, time: durationText(seconds, times, speed.per), days: travelDays(seconds, times) };
	});
}

/** "can't cross Swamp". */
export const blockedText = (terrain: string): string => `can't cross ${terrain}`;

/**
 * "On foot 2 days 3 h · Horse can't cross Swamp", for popups and copying. Modes that
 * can't be worked out are left out.
 */
export function travelText(list: TravelTime[]): string {
	return list
		.map((t) => ("time" in t ? `${t.name} ${t.time}` : "blocked" in t ? `${t.name} ${blockedText(t.blocked)}` : ""))
		.filter(Boolean)
		.join(" · ");
}
