/**
 * The vault's units of length, as the suite's contract offers them (anvil-kit's
 * LandmarksUnits): read "12 mi", convert, and write lengths as scenes write them. Plain
 * code, no Obsidian, so it's tested on its own.
 */

import type { LandmarksLength, LandmarksUnit, LandmarksUnits } from "./kit";
import { Decimals, formatNumber } from "./measure/measure";
import { Unit, Units, convert, pluralOf } from "./measure/units";

/** An amount and the rest: "1,200 ft", "12mi", "-3.5 leagues". Grouped thousands with commas. */
const LENGTH = /^\s*([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|[+-]?\.\d+)\s*([^\d\s].*?)\s*$/;

function described(unit: Unit): LandmarksUnit {
	return { name: unit.def.name, plural: pluralOf(unit.def), symbol: unit.def.symbol, family: unit.root };
}

/** The units, read afresh from `current` each call, so a change in settings is seen at once. */
export function unitsApi(current: () => { units: Units; decimals: Decimals }): LandmarksUnits {
	return {
		list: () => current().units.listed().map(described),
		find: (text) => {
			const unit = current().units.find(text);
			return unit ? described(unit) : null;
		},
		read: (text): LandmarksLength | null => {
			const match = LENGTH.exec(text);
			if (!match) return null;
			const unit = current().units.find(match[2]);
			const amount = Number(match[1].replace(/,/g, ""));
			return unit && Number.isFinite(amount) ? { amount, unit: unit.def.name } : null;
		},
		convert: (amount, from, to) => {
			const { units } = current();
			const a = units.find(from);
			const b = units.find(to);
			return a && b ? convert(amount, a, b) : null;
		},
		format: (amount, unitText) => {
			const { units, decimals } = current();
			const unit = units.find(unitText);
			if (!unit) return null;
			const shown = formatNumber(amount, decimals);
			if (unit.def.symbol) return `${shown} ${unit.def.symbol}`;
			return `${shown} ${Number(shown.replace(/,/g, "")) === 1 ? unit.def.name : pluralOf(unit.def)}`;
		},
	};
}
