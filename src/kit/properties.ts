// Generated from anvil-kit 1.17.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Frontmatter properties the suite owns: each starts with a prefix, anv- unless the
 * person changes it, and each name can be changed (SUITE.md, Note properties). Plain
 * code, so the tests can run it. Each plugin used to carry its own copy.
 */

/** The prefix the suite starts every property it owns with, so they never meet a vault's ordinary ones. */
export const SUITE_PREFIX = "anv-";

/** Why text can't start every property's name, or null when it can. Blank is allowed. */
export function prefixProblem(prefix: string): string | null {
	return /[:#[\]{},"'\s]/.test(prefix) || prefix.startsWith("-") ? `"${prefix}" can't start a property name.` : null;
}

/** Why text can't be a property's name, or null when it can. Blank is allowed: it means the default. */
export function propertyNameProblem(name: string): string | null {
	const clean = name.trim();
	if (!clean) return null;
	return /[:#[\]{},"']/.test(clean) || clean.startsWith("-") ? `"${clean}" can't be a property name.` : null;
}

/** Names typed with commas between, cleaned: blanks dropped, the first of each kept. */
export function parsePropertyNames(text: string): string[] {
	const seen = new Set<string>();
	const names: string[] = [];
	for (const part of text.split(",")) {
		const name = part.trim();
		if (!name || seen.has(name.toLowerCase())) continue;
		seen.add(name.toLowerCase());
		names.push(name);
	}
	return names;
}
