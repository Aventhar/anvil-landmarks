// Generated from anvil-kit 1.15.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Paths and names in the vault, as plain code so it's tested on its own: where a file
 * goes when its folder moves, a path nothing is at yet, a name a file can have. Every
 * Anvil plugin used to carry its own copy (src/anvil-folder.ts and others).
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

/** A name made safe for a file: characters no file name can hold are dropped. */
export function safeFileName(name: string, fallback: string): string {
	return name.replace(/[\\/:*?"<>|#^[\]]/g, "").replace(/\s+/g, " ").trim() || fallback;
}
