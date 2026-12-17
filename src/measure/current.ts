/**
 * The units, decimal places and travel modes every scene measures with, from
 * settings. Kept here, as the toolbar's place is, so a change of settings reaches the
 * scenes already showing.
 */

import { Decimals, Measuring } from "./measure";
import { TravelModeDef, TravelSettings } from "./travel";
import { UnitDef, UnitTweaks, Units, setUnitTweaks } from "./units";

let current: Measuring & TravelSettings = { units: new Units(), decimals: "auto", timeUnits: [], modes: [] };
const listeners = new Set<() => void>();

export function measuring(): Measuring & TravelSettings {
	return current;
}

/** What measuring takes from settings. */
export interface MeasuringSettings {
	units: UnitDef[];
	decimals: Decimals;
	timeUnits: UnitDef[];
	travel: TravelModeDef[];
	builtInUnits: UnitTweaks;
}

/** Sets the units, decimals and travel modes from settings, and tells the scenes showing. */
export function setMeasuring(settings: MeasuringSettings): void {
	setUnitTweaks(settings.builtInUnits);
	current = { units: new Units(settings.units), decimals: settings.decimals, timeUnits: settings.timeUnits, modes: settings.travel };
	for (const listener of listeners) listener();
}

/** Calls back when measuring changes; returns the way to stop. */
export function onMeasuringChange(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}
