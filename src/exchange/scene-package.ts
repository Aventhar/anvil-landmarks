/**
 * Exporting and importing scenes: one `<name>.scene.json` file carries a scene's block,
 * optionally the rest of its note and its landmark notes, every file it shows (its
 * picture, picture layers, frames, overlays, drawings and icon pictures, base64), and
 * the units, travel modes and terrains it uses. See DESIGN.md, "Exporting and importing scenes".
 * Plain code, no Obsidian, so it's tested on its own; scene-exchange.ts does the reading
 * and writing.
 *
 * Importing never overwrites: a file already there with the same bytes is reused, one
 * with the same name and other bytes is written under a new name, and the block's
 * references follow wherever each file lands.
 */

import { freePath } from "../kit/paths";
import { TravelModeDef, findMode, readTravelItem } from "../measure/travel";
import { TerrainDef, findTerrain } from "../measure/terrain";
import { UnitDef } from "../measure/units";
import { readTerrain } from "../settings";
import { Layer, Scene } from "../scene/types";
import { namesOf } from "../scene/note-landmark";

/** What the file says it is, so another file isn't mistaken for one. */
export const SCENE_KIND = "anvil-landmarks-scene";
/** The newest format this version writes and reads. Written as the lowest that holds what a file carries. */
export const SCENE_FORMAT = 1;

/**
 * Where a carried file goes on import: the scene's own pictures beside its note; what's
 * part of the plugin in the Anvil folder, drawings to Drawings and icon pictures to
 * Vectors or Raster.
 */
export type FileRole = "picture" | "drawing" | "icon";

export interface PackedFile {
	role: FileRole;
	/** Its file name, which it's imported under when it can be. */
	name: string;
	/** Every way the block (or a note) names it, as written, so each can be pointed at where it lands. */
	refs: string[];
	/** Its bytes, base64. */
	data: string;
}

export interface PackedNote {
	/** Its file name, "Tomatoes.md". */
	name: string;
	text: string;
	/** For a note on several scenes, which of them (from 0) the exported scene is. */
	place?: number;
}

export interface PackedDefinitions {
	units: UnitDef[];
	timeUnits: UnitDef[];
	travel: TravelModeDef[];
	/** Missing from packages before 0.18.0. */
	terrains: TerrainDef[];
}

export interface ScenePackage {
	kind: typeof SCENE_KIND;
	formatVersion: number;
	/** The scene's note's name, without .md. */
	name: string;
	/** The scene's block, as its note has it. */
	block: string;
	/** The whole note, when it's carried, and which scene block in it this is. */
	note: string | null;
	blockIndex: number;
	files: PackedFile[];
	notes: PackedNote[];
	definitions: PackedDefinitions;
}

// ------------------------------------------------------------------ base64

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function toBase64(bytes: Uint8Array): string {
	let out = "";
	for (let i = 0; i < bytes.length; i += 3) {
		const [a, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]];
		const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
		out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
		out += b === undefined ? "=" : ALPHABET[(n >> 6) & 63];
		out += c === undefined ? "=" : ALPHABET[n & 63];
	}
	return out;
}

/** Bytes from base64, or null when it isn't base64. */
export function fromBase64(text: string): Uint8Array | null {
	const clean = text.replace(/\s+/g, "");
	if (clean.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(clean) || /=[^=]/.test(clean)) return null;
	const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
	const bytes = new Uint8Array((clean.length / 4) * 3 - pad);
	let at = 0;
	for (let i = 0; i < clean.length; i += 4) {
		const n = [0, 1, 2, 3].reduce((acc, k) => (acc << 6) | Math.max(0, ALPHABET.indexOf(clean[i + k])), 0);
		for (const shift of [16, 8, 0]) if (at < bytes.length) bytes[at++] = (n >> shift) & 255;
	}
	return bytes;
}

export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

// ------------------------------------------------------------------ exporting

/** Every file a scene names, by how it names it, and what kind of file it is. */
export function sceneRefs(scene: Scene): Array<{ role: FileRole; ref: string }> {
	const refs: Array<{ role: FileRole; ref: string }> = [];
	const add = (role: FileRole, ref: string): void => {
		if (ref && !refs.some((r) => r.ref === ref)) refs.push({ role, ref });
	};
	add("picture", scene.picture);
	const layerRefs = (layers: Layer[]): void => {
		for (const layer of layers) {
			const content = layer.content;
			if (content.kind === "image") add("picture", content.file);
			else if (content.kind === "drawing" || (content.kind === "fog" && content.file)) add("drawing", content.file);
		}
	};
	layerRefs(scene.layers);
	layerRefs(scene.defaultLayers ?? []);
	for (const overlay of scene.overlays) if (overlay.content.kind === "image") add("picture", overlay.content.file);
	for (const landmark of scene.landmarks) if (landmark.icon?.kind === "image") add("icon", landmark.icon.path);
	return refs;
}

/** The icon property's names, the one in use and the old ones, for a pattern. */
function iconNames(): string {
	return namesOf("icon").map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
}

/** `image:<path>` icons in a note's icon property (under the name in use or an old one), as written. */
export function noteIconRefs(text: string): string[] {
	const refs: string[] = [];
	for (const match of text.matchAll(new RegExp(`^(?:${iconNames()}):\\s*["']?image:([^"'\\n]+?)["']?\\s*$`, "gm"))) refs.push(match[1].trim());
	return refs;
}

/**
 * Gathers references into one entry per file: references that name the same file
 * (resolved to its path) travel together. What names no file is listed apart.
 */
export function groupRefs(
	refs: Array<{ role: FileRole; ref: string }>,
	resolve: (ref: string) => string | null
): { files: Array<{ role: FileRole; path: string; refs: string[] }>; missing: string[] } {
	const files: Array<{ role: FileRole; path: string; refs: string[] }> = [];
	const missing: string[] = [];
	for (const { role, ref } of refs) {
		const path = resolve(ref);
		if (!path) {
			missing.push(ref);
			continue;
		}
		const same = files.find((f) => f.path === path);
		if (same) {
			if (!same.refs.includes(ref)) same.refs.push(ref);
		} else files.push({ role, path, refs: [ref] });
	}
	return { files, missing };
}

/** A whole word in text, ignoring case: "league" in "30 leagues per day" doesn't count, "league" in "3 league" does. */
const hasWord = (text: string, word: string): boolean =>
	!!word && new RegExp(String.raw`(^|[^\p{L}\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\p{L}\p{N}])`, "iu").test(text);

/**
 * The units, units of time, travel modes and terrains a scene uses, of the vault's
 * own: its travel modes by name, the units its scale, grids, measuring and modes are
 * in, and the terrains its landmarks (and the landmark notes going with it) name.
 */
export function usedDefinitions(scene: Scene, defs: PackedDefinitions, noteTerrains: string[] = []): PackedDefinitions {
	// Found as travel times find them: by name, or a name a mode had, a scene's own speed after a colon.
	const travel = defs.travel.filter((m) => scene.travel.some((item) => findMode([m], readTravelItem(item).name)));
	const texts = [scene.scale?.unit ?? "", scene.units, scene.calibrated?.unit ?? "", ...travel.map((m) => m.speed)];
	for (const layer of [...scene.layers, ...(scene.defaultLayers ?? [])]) if (layer.content.kind === "grid") texts.push(layer.content.grid.unit);
	const uses = (u: UnitDef, extra: string[] = []): boolean =>
		[...texts, ...extra].some((t) => [u.name, u.plural, u.symbol, ...(u.formerNames ?? [])].some((w) => hasWord(t, w)));
	const units = defs.units.filter((u) => uses(u));
	// A unit can be defined in another of yours: a league of 3 mi, a day's march of 8 leagues.
	for (let grew = true; grew; ) {
		grew = false;
		for (const u of defs.units) {
			if (units.includes(u)) continue;
			if (units.some((used) => [u.name, u.plural, u.symbol, ...(u.formerNames ?? [])].some((w) => hasWord(used.equals?.unit ?? "", w)))) {
				units.push(u);
				grew = true;
			}
		}
	}
	const named = [...scene.landmarks.map((l) => l.terrain), ...noteTerrains].filter(Boolean);
	const terrains = defs.terrains.filter((t) => named.some((n) => findTerrain([t], n)));
	return { units, timeUnits: defs.timeUnits.filter((u) => uses(u)), travel, terrains };
}

export function packageText(pkg: ScenePackage): string {
	return `${JSON.stringify(pkg, null, "\t")}\n`;
}

// ------------------------------------------------------------------ importing

/** A package checked and decoded: nothing is written until all of it reads. */
export interface ReadPackage {
	pkg: ScenePackage;
	bytes: Uint8Array[];
}

export function readPackage(text: string): ReadPackage | { problem: string } {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return { problem: "isn't JSON, so it can't be read." };
	}
	const r = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
	if (!r || r.kind !== SCENE_KIND) return { problem: "isn't an Anvil-Landmarks scene export." };
	const version = typeof r.formatVersion === "number" ? r.formatVersion : NaN;
	if (!(version >= 1)) return { problem: "has no format version, so it can't be read." };
	if (version > SCENE_FORMAT) return { problem: `was written by a newer Anvil-Landmarks (format ${version}). Update the plugin to import it.` };
	if (typeof r.block !== "string" || typeof r.name !== "string") return { problem: "has no scene in it." };
	const files = Array.isArray(r.files) ? r.files : [];
	const notes = Array.isArray(r.notes) ? r.notes : [];
	const bytes: Uint8Array[] = [];
	const packed: PackedFile[] = [];
	for (const f of files) {
		const file = (f ?? {}) as Record<string, unknown>;
		const role = file.role;
		if ((role !== "picture" && role !== "drawing" && role !== "icon") || typeof file.name !== "string" || typeof file.data !== "string") {
			return { problem: "has a file in it that can't be read. Nothing was imported." };
		}
		const decoded = fromBase64(file.data);
		if (!decoded) return { problem: `has ${file.name} in it damaged. Nothing was imported.` };
		const refs = Array.isArray(file.refs) ? file.refs.filter((x): x is string => typeof x === "string") : [];
		packed.push({ role, name: safeName(file.name), refs, data: file.data });
		bytes.push(decoded);
	}
	const packedNotes: PackedNote[] = [];
	for (const n of notes) {
		const note = (n ?? {}) as Record<string, unknown>;
		if (typeof note.name !== "string" || typeof note.text !== "string") return { problem: "has a landmark note in it that can't be read. Nothing was imported." };
		packedNotes.push({ name: safeName(note.name), text: note.text });
	}
	const defs = (r.definitions ?? {}) as Record<string, unknown>;
	const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
	return {
		pkg: {
			kind: SCENE_KIND,
			formatVersion: version,
			name: safeName(r.name) || "Scene",
			block: r.block,
			note: typeof r.note === "string" ? r.note : null,
			blockIndex: typeof r.blockIndex === "number" && r.blockIndex >= 0 ? Math.floor(r.blockIndex) : 0,
			files: packed,
			notes: packedNotes,
			definitions: { units: list(defs.units), timeUnits: list(defs.timeUnits), travel: list(defs.travel), terrains: list<unknown>(defs.terrains).map(readTerrain).filter((t): t is TerrainDef => t !== null) },
		},
		bytes,
	};
}

/** A file name with nothing a path or a link can't have. */
export function safeName(name: string): string {
	return name.replace(/^.*[\\/]/, "").replace(/[:*?"<>|#^[\]]+/g, "-").trim();
}

/** Where things go on import. */
export interface ImportPlaces {
	/** The folder the scene's note, its pictures and its landmark notes go in. */
	folder: string;
	drawings: string;
	vectors: string;
	raster: string;
}

export interface PlannedFile {
	path: string;
	/** Already in the vault with the same bytes: nothing to write. */
	reused: boolean;
	/** Not under its own name, which another file has. */
	renamed: boolean;
}

/**
 * Where each carried file lands: its own name in its place if that's free or holds the
 * same bytes, else a free name beside it. `existing` gives a path's bytes, or null when
 * nothing's there.
 */
export function planFiles(read: ReadPackage, places: ImportPlaces, existing: (path: string) => Uint8Array | null | "taken"): PlannedFile[] {
	const planned: PlannedFile[] = [];
	const join = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name);
	read.pkg.files.forEach((file, index) => {
		const folder = file.role === "picture" ? places.folder : file.role === "drawing" ? places.drawings : /\.svg$/i.test(file.name) ? places.vectors : places.raster;
		const want = join(folder, file.name);
		const there = existing(want);
		const mine = planned.find((p) => p.path === want);
		if (!mine && there !== "taken" && there !== null && sameBytes(there, read.bytes[index])) {
			planned.push({ path: want, reused: true, renamed: false });
			return;
		}
		if (!mine && there === null) {
			planned.push({ path: want, reused: false, renamed: false });
			return;
		}
		const path = freePath(want, (p) => existing(p) !== null || planned.some((q) => q.path === p));
		planned.push({ path, reused: false, renamed: true });
	});
	return planned;
}

/** Each reference, as written, to the path its file landed at. */
export function refMap(read: ReadPackage, planned: PlannedFile[]): Map<string, string> {
	const map = new Map<string, string>();
	read.pkg.files.forEach((file, index) => {
		for (const ref of file.refs) map.set(ref, planned[index].path);
	});
	return map;
}

/** The scene with every file it names pointed at where it landed. */
export function repointScene(scene: Scene, map: Map<string, string>): Scene {
	const to = (ref: string): string => map.get(ref) ?? ref;
	const layers = (list: Layer[]): Layer[] =>
		list.map((layer) => {
			const c = layer.content;
			return c.kind === "image" || c.kind === "drawing" || (c.kind === "fog" && c.file) ? { ...layer, content: { ...c, file: to(c.file) } } : layer;
		});
	return {
		...scene,
		picture: to(scene.picture),
		layers: layers(scene.layers),
		defaultLayers: scene.defaultLayers ? layers(scene.defaultLayers) : null,
		overlays: scene.overlays.map((o) => (o.content.kind === "image" ? { ...o, content: { ...o.content, file: to(o.content.file) } } : o)),
		landmarks: scene.landmarks.map((l) => (l.icon?.kind === "image" ? { ...l, icon: { ...l.icon, path: to(l.icon.path) } } : l)),
	};
}

/** A landmark note's text with its icon pictures pointed at where they landed. */
export function repointNote(text: string, map: Map<string, string>): string {
	return text.replace(new RegExp(`^((?:${iconNames()}):\\s*["']?image:)([^"'\\n]+?)(["']?\\s*)$`, "gm"), (all, head: string, ref: string, tail: string) =>
		map.has(ref.trim()) ? `${head}${map.get(ref.trim())}${tail}` : all
	);
}
