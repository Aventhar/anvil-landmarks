/**
 * The sample scenes: one finished scene per use, the notes around them and their
 * pictures, kept in the repository under examples/ and installed from Settings, as
 * Anvil-Layouts installs its sample layouts. Each file is downloaded from the tag of
 * the version installing it, and checked against the fingerprint the build took of it.
 *
 * Nothing here touches Obsidian, so the planning and the path rewriting can be
 * tested on their own; the plugin does the downloading and the writing.
 */

/** The one folder the samples sit in, and the folder every path inside them names. */
export const SAMPLES_ROOT = "Anvil-Landmarks Examples";

/** The folder the samples are offered to go in, inside the Anvil folder's Samples: one per plugin. */
export const SAMPLES_FOLDER = "Landmarks";

/** A sample file: its path from examples/, such as "Anvil-Landmarks Examples/Seas of the Moon.md", and its bytes. */
export interface SampleFile {
	path: string;
	data: Uint8Array;
}

/**
 * Where a sample file is downloaded from: the repository as tagged for this very
 * version, so the samples always match the plugin reading them.
 */
export function sampleFileUrl(version: string, path: string): string {
	const encoded = path.split("/").map(encodeURIComponent).join("/");
	return `https://raw.githubusercontent.com/Aventhar/anvil-landmarks/${encodeURIComponent(version)}/examples/${encoded}`;
}

/** SHA-256 in hex, as the build writes a sample's fingerprint. */
export async function sha256Hex(data: ArrayBuffer): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", data);
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface SamplePlan {
	/** Pictures and layers, written first so the scenes find them. */
	files: SampleFile[];
	/** Notes, written last, with their picture paths pointed at the chosen folder. */
	notes: SampleFile[];
}

/**
 * The folder as a vault path: trimmed, forward slashes, no slash at either end.
 * Returns "" for a name that cannot be a folder.
 */
export function cleanFolder(folder: string): string {
	const parts = folder
		.trim()
		.replace(/\\/g, "/")
		.split("/")
		.map((part) => part.trim())
		.filter((part) => part !== "");
	if (parts.some((part) => part === "." || part === "..")) return "";
	return parts.join("/");
}

/**
 * Where each sample goes in the vault. Every path the notes write as
 * "Anvil-Landmarks Examples/…" is rewritten to the chosen folder, so the scenes find
 * their pictures wherever they are put.
 */
export function planSamples(entries: SampleFile[], folder: string): SamplePlan {
	const target = cleanFolder(folder);
	if (!target) throw new Error("Choose a folder for the samples.");

	const prefix = `${SAMPLES_ROOT}/`;
	const encoder = new TextEncoder();
	const decoder = new TextDecoder("utf-8");

	const plan: SamplePlan = { files: [], notes: [] };
	for (const entry of entries) {
		if (!entry.path.startsWith(prefix)) continue;
		// Backslashes count as separators too: the vault reads "a\\..\\b" as a path.
		const rel = entry.path.slice(prefix.length).replace(/\\/g, "/");
		const parts = rel.split("/");
		// No sample may reach outside the chosen folder.
		if (parts.some((part) => part === "" || part === "." || part === "..")) continue;

		if (rel.toLowerCase().endsWith(".md")) {
			const text = decoder.decode(entry.data).split(prefix).join(`${target}/`);
			plan.notes.push({ path: `${target}/${rel}`, data: encoder.encode(text) });
		} else {
			plan.files.push({ path: `${target}/${rel}`, data: entry.data });
		}
	}

	if (plan.notes.length === 0) throw new Error("The samples hold no scenes.");
	return plan;
}
