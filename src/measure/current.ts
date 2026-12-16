/**
 * The units and decimal places every scene measures with, from settings. Kept here, as
 * the toolbar's place is, so a change of settings reaches the scenes already showing.
 */

import { Decimals, Measuring } from "./measure";
import { UnitDef, Units } from "./units";

let current: Measuring = { units: new Units(), decimals: "auto" };
const listeners = new Set<() => void>();

export function measuring(): Measuring {
	return current;
}

/** Sets the units and decimals from settings, and tells the scenes showing. */
export function setMeasuring(defs: UnitDef[], decimals: Decimals): void {
	current = { units: new Units(defs), decimals };
	for (const listener of listeners) listener();
}

/** Calls back when measuring changes; returns the way to stop. */
export function onMeasuringChange(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}
