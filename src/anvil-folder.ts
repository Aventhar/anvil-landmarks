/**
 * Following the Anvil folder: where Anvil-Landmarks' own files go when it moves.
 * Plain code, so the tests can run it. The same as Anvil-Layouts' src/anvil-folder.ts:
 * a candidate for anvil-kit.
 */

/**
 * Where a path inside `fromDir` goes in `toDir`, or null if it isn't inside it.
 * The folder itself counts: `fromDir` gives `toDir`.
 */
export function movedPath(path: string, fromDir: string, toDir: string): string | null {
	if (path === fromDir) return toDir;
	return path.startsWith(`${fromDir}/`) ? toDir + path.slice(fromDir.length) : null;
}

/** A path nothing is at yet: "Images/a.png", else "Images/a 2.png", "Images/a 3.png"… */
export function freePath(path: string, taken: (path: string) => boolean): string {
	if (!taken(path)) return path;
	const slash = path.lastIndexOf("/");
	const dot = path.lastIndexOf(".");
	const stem = dot > slash + 1 ? path.slice(0, dot) : path;
	const ext = dot > slash + 1 ? path.slice(dot) : "";
	for (let n = 2; ; n++) {
		const next = `${stem} ${n}${ext}`;
		if (!taken(next)) return next;
	}
}

/**
 * Whether moving one folder to the other would put it inside itself, as moving
 * "Anvil/Images" to "Anvil/Images/Anvil/Images" would. Such a move is skipped.
 */
export function nested(a: string, b: string): boolean {
	return a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}
