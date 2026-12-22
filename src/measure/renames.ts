/**
 * Renaming a unit, a travel mode or a terrain in settings. Scenes and notes name them
 * as text ("Horse", "3 leagues", terrain: Forest), so a rename would leave every scene
 * using the old name with a mode, unit or terrain it can't find. Rather than rewrite
 * notes across the vault, each keeps the names it had, and those still find it. The
 * name in use always wins over a former one, so a new thing can take an old name.
 * Plain code, no Obsidian, so it's tested on its own.
 */

/** Anything named in settings that scenes refer to by its name. */
export interface Renamable {
	name: string;
	/** Names it had before, still read, so scenes written with them keep working. */
	formerNames?: string[];
}

const lower = (text: string): string => text.trim().toLowerCase();

/** One found by its name, whatever its case: by a name in use first, else by one it had. */
export function findByName<T extends Renamable>(items: readonly T[], name: string): T | undefined {
	const key = lower(name);
	if (!key) return undefined;
	return items.find((item) => lower(item.name) === key) ?? items.find((item) => item.formerNames?.some((n) => lower(n) === key));
}

/**
 * The names a thing keeps after a change: those it had, plus its name and any `extra`
 * spellings before (a unit's plural and symbol), less the names it has now. Undefined
 * when there are none, so nothing is written for a thing never renamed.
 */
export function formerNamesAfter(before: Renamable, now: string[], extra: string[] = []): string[] | undefined {
	const current = new Set(now.map(lower).filter(Boolean));
	const kept: string[] = [];
	for (const name of [...(before.formerNames ?? []), before.name, ...extra]) {
		const key = lower(name);
		if (!key || current.has(key) || kept.some((k) => lower(k) === key)) continue;
		kept.push(name.trim());
	}
	return kept.length ? kept : undefined;
}

/** Saved former names: trimmed strings, repeats and the name itself left out. Undefined for none. */
export function readFormerNames(saved: unknown, name: string): string[] | undefined {
	if (!Array.isArray(saved)) return undefined;
	return formerNamesAfter({ name: "", formerNames: saved.filter((n): n is string => typeof n === "string") }, [name]);
}

/** A copy without its former names: for comparing two, or showing one elsewhere. */
export function withoutFormerNames<T extends Renamable>(item: T): Omit<T, "formerNames"> {
	const copy = { ...item };
	delete copy.formerNames;
	return copy;
}
