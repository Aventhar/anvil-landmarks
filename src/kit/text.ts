// Generated from anvil-kit 1.15.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Words for the interface, as the suite's voice wants them (SUITE.md, Voice).
 */

/** A count with a real plural: "1 layout", "3 layouts", "2 boxes" (given "boxes"). */
export function plural(count: number, one: string, many = `${one}s`): string {
	return `${count} ${count === 1 ? one : many}`;
}

/** Names in a sentence: "A", "A and B", "A, B and C". */
export function nameList(names: readonly string[]): string {
	if (names.length <= 1) return names[0] ?? "";
	return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** A file's size in words: "512 bytes", "3.4 KB", "12 MB". */
export function fileSize(bytes: number): string {
	if (bytes < 1024) return plural(Math.round(bytes), "byte");
	const units = ["KB", "MB", "GB"];
	let size = bytes / 1024;
	let unit = 0;
	while (size >= 1024 && unit < units.length - 1) {
		size /= 1024;
		unit++;
	}
	return `${size < 10 ? size.toFixed(1).replace(/\.0$/, "") : Math.round(size)} ${units[unit]}`;
}
