// Generated from anvil-kit 1.15.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Whether two plain values (what a window's draft and what it started from are) hold
 * the same thing: key order, and keys set to undefined, don't count. Plain code, no
 * Obsidian.
 */
export function sameValue(a: unknown, b: unknown): boolean {
	return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function canonical(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(canonical);
	if (value === null || typeof value !== "object") return value;
	const record = value as Record<string, unknown>;
	const out: Record<string, unknown> = {};
	for (const key of Object.keys(record).sort()) {
		if (record[key] !== undefined) out[key] = canonical(record[key]);
	}
	return out;
}
