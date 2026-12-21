// Generated from anvil-kit 1.12.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Orders the person chose by dragging: the Anvil sidebar's sections, a toolbar's
 * buttons. Plain code, no Obsidian.
 */

/**
 * Items in the order the person put them in. `ids` is every item shown, in its own
 * order; `saved` the order kept from before, which may name items not shown now and
 * miss ones added since. Those it names take the places of those it names, in its
 * order; the rest stay where their own order puts them.
 */
export function arrangeOrder(ids: string[], saved: string[]): string[] {
	const known = new Set(ids);
	const queue = saved.filter((id, i) => known.has(id) && saved.indexOf(id) === i);
	const placed = new Set(queue);
	return ids.map((id) => (placed.has(id) ? (queue.shift() ?? id) : id));
}

/**
 * The order kept after moving one item before or after another. Items the saved order
 * named that aren't shown now keep their place in it, after those shown.
 */
export function movedOrder(shown: string[], saved: string[], moving: string, target: string, after: boolean): string[] {
	const order = shown.filter((id) => id !== moving);
	const at = order.indexOf(target);
	if (at < 0 || !shown.includes(moving)) return [...shown, ...saved.filter((id) => !shown.includes(id))];
	order.splice(after ? at + 1 : at, 0, moving);
	return [...order, ...saved.filter((id) => !shown.includes(id))];
}
