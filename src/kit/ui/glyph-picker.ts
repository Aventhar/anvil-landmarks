// Generated from anvil-kit 1.10.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * The glyph picker: a grid to choose what a glyph shows, like a word processor's
 * Insert Symbol. Four tabs: the characters of a font, emoji, Obsidian's icons, and
 * picture files: by default the SVG files in the Vectors folder and the raster ones
 * (PNG, JPEG, GIF…) in the Raster folder, one set per subfolder.
 *
 * Shared by the Anvil plugins, so a glyph is chosen the same way everywhere. Its
 * styles come with the kit's tokens: classes start with anvil-glyph-. A font's
 * characters come from the host, which asks Anvil-Tools (it owns fonts).
 */

import {
	App,
	ButtonComponent,
	DropdownComponent,
	FuzzySuggestModal,
	Menu,
	Modal,
	SearchComponent,
	SliderComponent,
	TFolder,
	debounce,
	getIconIds,
	setIcon,
} from "obsidian";
import { FontPickerModal, fontLabel } from "./font-picker";
import { FontGlyph, GLYPH_RANGES, GlyphListResult, GlyphRange, codeLabel, fontFamilyCss, glyphRange, searchGlyphs } from "../glyphs";
import { Emoji, SKIN_TONES, emojiGroups, emojiList, searchEmoji, skinToneOf, withSkinTone } from "../emoji";
import { isPicture } from "../pictures";

/** "lucide-sword" → "sword": the name without the set's prefix. */
export function iconName(id: string): string {
	return id.replace(/^lucide-/, "");
}

/**
 * The picker's tabs. "svg" is the picture tab, for any picture file, vector or raster:
 * it kept its first name so glyphs saved with it go on working.
 */
export type PickerTab = "character" | "emoji" | "icon" | "svg";

const TABS: Record<PickerTab, string> = {
	character: "Font character",
	emoji: "Emoji",
	icon: "Icon",
	svg: "Picture",
};

/** What was picked: the glyph's source and what it shows, with the font for a character. */
export interface GlyphPick {
	source: PickerTab;
	show: string;
	font: string;
}

export interface GlyphPickerHost {
	app: App;
	/** The Import fonts tool's families, for the font picker. */
	anvilFamilies(): string[];
	/** Where SVG files are kept: the Vectors folder under the Anvil folder. */
	vectorsFolder(): string;
	/** Where raster pictures (PNG, JPEG, GIF…) are kept: the Raster folder under the Anvil folder. */
	rasterFolder(): string;
	/**
	 * Every character a font has, or why it can't be listed. Anvil-Tools reads fonts;
	 * another plugin asks it through AnvilToolsApi.glyphsOf, and says why not when it
	 * can't.
	 */
	glyphsOf(font: string, doc: Document): Promise<GlyphListResult>;
}

// ------------------------------------------------------- picture files, testable --

/** The folder's path with a slash after it, or "" for the whole vault. */
const prefixOf = (folder: string): string => (folder && folder !== "/" ? `${folder}/` : "");

/** The SVG files under a folder, by path, sorted. "" or "/" is the whole vault. */
export function svgFilesUnder(paths: string[], folder: string): string[] {
	const prefix = prefixOf(folder);
	return paths.filter((p) => p.startsWith(prefix) && p.toLowerCase().endsWith(".svg")).sort((a, b) => a.localeCompare(b));
}

/** The picture files under a folder, vector and raster, by path, sorted. "" or "/" is the whole vault. */
export function pictureFilesUnder(paths: string[], folder: string): string[] {
	const prefix = prefixOf(folder);
	return paths.filter((p) => p.startsWith(prefix) && isPicture(p)).sort((a, b) => a.localeCompare(b));
}

/** A picture in the picker: its path, the folder it was found under, and its path from there. */
export interface PictureFile {
	path: string;
	folder: string;
	/** The path inside the folder, such as "game-icons/sword.svg": shown and searched. */
	name: string;
}

/**
 * The pictures under several folders, such as Vectors and Raster, each listed once,
 * under the first folder it is in. Sorted by name, so a set kept in both folders reads
 * as one.
 */
export function picturesUnder(paths: string[], folders: string[]): PictureFile[] {
	const seen = new Set<string>();
	const found: PictureFile[] = [];
	for (const folder of folders) {
		const prefix = prefixOf(folder);
		for (const path of pictureFilesUnder(paths, folder)) {
			if (seen.has(path)) continue;
			seen.add(path);
			found.push({ path, folder, name: path.slice(prefix.length) });
		}
	}
	return found.sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
}

/** The sets the pictures are in: the first subfolder of the folder each was found under. */
export function pictureSets(pictures: PictureFile[]): string[] {
	const sets = new Set<string>();
	for (const { name } of pictures) {
		const slash = name.indexOf("/");
		if (slash > 0) sets.add(name.slice(0, slash));
	}
	return [...sets].sort((a, b) => a.localeCompare(b));
}

/** Whether a picture is in a set: "" is every set, and "/" the folders' own files, in no set. */
export function inPictureSet(picture: PictureFile, set: string): boolean {
	if (set === "") return true;
	if (set === "/") return !picture.name.includes("/");
	return picture.name.startsWith(`${set}/`);
}

/** The sets under a folder: each subfolder of it holding SVG files, such as an imported icon library. */
export function svgSets(files: string[], folder: string): string[] {
	const prefix = prefixOf(folder);
	const sets = new Set<string>();
	for (const path of files) {
		const rest = path.slice(prefix.length);
		const slash = rest.indexOf("/");
		if (slash > 0) sets.add(rest.slice(0, slash));
	}
	return [...sets].sort((a, b) => a.localeCompare(b));
}

/** Whether a file is in a set: "" is every set, and "/" the folder's own files, in no set. */
export function inSet(path: string, folder: string, set: string): boolean {
	const rest = path.slice(prefixOf(folder).length);
	if (set === "") return true;
	if (set === "/") return !rest.includes("/");
	return rest.startsWith(`${set}/`);
}

/** Search by name: every word typed must appear. */
export function matchesWords(text: string, query: string): boolean {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	const haystack = text.toLowerCase();
	return words.every((w) => haystack.includes(w));
}

// ---------------------------------------------------------------------- the modal --

/** One square in the grid. */
interface Cell {
	key: string;
	/** Shown under the grid while the cell is pointed at or focused. */
	detail: string;
	/** A character's name in its font, or "". */
	name: string;
	draw(el: HTMLElement): void;
	pick(): GlyphPick;
}

/** Remembered between pickers, on this device. */
interface PickerMemory {
	size: number;
	/** The folder the picture tab shows, or null for the Anvil folder's Vectors and Raster. */
	folder: string | null;
	set: string;
	range: GlyphRange | "";
	/** The emoji group shown, or "" for all. */
	emojiGroup: string;
	/** The skin tone emoji are shown in: 0 for the default, 1 (light) to 5 (dark). */
	skinTone: number;
}

const MEMORY_KEY = "anvil-kit:glyph-picker";
/** Where Anvil-Tools kept it before the picker moved to the kit. */
const OLD_MEMORY_KEY = "anvil-tools:glyph-picker";
const CHUNK = 240;
const MIN_CELL = 32;
const MAX_CELL = 96;

export class GlyphPickerModal extends Modal {
	private tab: PickerTab;
	private font: string;
	private memory: PickerMemory;
	private query = "";
	private cells: Cell[] = [];
	private drawn = 0;
	/** Raised with each load, so a slow font read can't overwrite a newer tab. */
	private loading = 0;

	private tabsEl!: HTMLElement;
	private toolbarEl!: HTMLElement;
	private statusEl!: HTMLElement;
	private gridEl!: HTMLElement;
	private detailEl!: HTMLElement;

	constructor(
		private host: GlyphPickerHost,
		/** What the glyph shows now: opens on its tab, with it highlighted. */
		private current: GlyphPick,
		/** With the name the font gives a character, or "". */
		private onPick: (pick: GlyphPick, name: string) => void
	) {
		super(host.app);
		this.tab = current.source;
		this.font = current.font;
		this.memory = this.loadMemory();
		// A toned emoji opens the picker in its own tone, so it's found highlighted.
		const tone = current.source === "emoji" ? skinToneOf(current.show) : 0;
		if (tone) this.memory.skinTone = tone;
	}

	onOpen(): void {
		this.titleEl.setText("Choose a glyph");
		this.modalEl.addClass("anvil-glyph-picker");
		const { contentEl } = this;
		this.tabsEl = contentEl.createDiv({ cls: "anvil-glyph-tabs" });
		this.toolbarEl = contentEl.createDiv({ cls: "anvil-glyph-toolbar" });
		this.statusEl = contentEl.createDiv({ cls: "anvil-glyph-status" });
		this.gridEl = contentEl.createDiv({ cls: "anvil-glyph-grid" });
		this.gridEl.setCssProps({ "--anvil-glyph-cell": `${this.memory.size}px` });
		this.detailEl = contentEl.createDiv({ cls: "anvil-glyph-detail" });

		this.gridEl.addEventListener("scroll", () => {
			const grid = this.gridEl;
			if (grid.scrollTop + grid.clientHeight > grid.scrollHeight - 200) this.drawMore();
		});
		const describe = (event: Event): void => {
			const target = event.target as Node | null;
			// Checked by kind, not class: the picker may be in a popout window.
			if (target?.nodeType !== Node.ELEMENT_NODE) return;
			const cell = (target as Element).closest<HTMLElement>(".anvil-glyph-cell");
			const index = cell ? Number(cell.dataset.index) : NaN;
			if (Number.isFinite(index)) this.detailEl.setText(this.cells[index]?.detail ?? "");
		};
		this.gridEl.addEventListener("mouseover", describe);
		this.gridEl.addEventListener("focusin", describe);

		this.drawTabs();
		this.showTab();
	}

	onClose(): void {
		this.loading++;
		this.contentEl.empty();
	}

	private loadMemory(): PickerMemory {
		const saved = (this.app.loadLocalStorage(MEMORY_KEY) ?? this.app.loadLocalStorage(OLD_MEMORY_KEY)) as Partial<PickerMemory> | null;
		const size = Number(saved?.size);
		const range = saved?.range;
		return {
			size: Number.isFinite(size) && size > 0 ? Math.min(Math.max(size, MIN_CELL), MAX_CELL) : 48,
			folder: typeof saved?.folder === "string" ? saved.folder : null,
			set: typeof saved?.set === "string" ? saved.set : "",
			range: typeof range === "string" && range in GLYPH_RANGES ? range : "",
			emojiGroup: typeof saved?.emojiGroup === "string" && emojiGroups().includes(saved.emojiGroup) ? saved.emojiGroup : "",
			skinTone: Number.isInteger(saved?.skinTone) && Number(saved?.skinTone) >= 0 && Number(saved?.skinTone) <= 5 ? Number(saved?.skinTone) : 0,
		};
	}

	private remember(change: Partial<PickerMemory>): void {
		Object.assign(this.memory, change);
		this.app.saveLocalStorage(MEMORY_KEY, this.memory);
	}

	private drawTabs(): void {
		this.tabsEl.empty();
		for (const [tab, label] of Object.entries(TABS) as Array<[PickerTab, string]>) {
			const button = this.tabsEl.createEl("button", { cls: "anvil-glyph-tab", text: label });
			button.toggleClass("is-active", tab === this.tab);
			button.setAttribute("aria-pressed", String(tab === this.tab));
			button.addEventListener("click", () => {
				if (tab === this.tab) return;
				this.tab = tab;
				this.query = "";
				this.drawTabs();
				this.showTab();
			});
		}
	}

	/** Builds the tab's toolbar, then its cells. */
	private showTab(): void {
		this.toolbarEl.empty();
		this.detailEl.setText("");
		if (this.tab === "character") this.characterToolbar();
		if (this.tab === "emoji") this.emojiToolbar();
		if (this.tab === "icon") this.searchBox("Find an icon by name");
		if (this.tab === "svg") this.pictureToolbar();
		this.sizeSlider();
		void this.fill();
	}

	private searchBox(placeholder: string): void {
		const search = new SearchComponent(this.toolbarEl.createDiv({ cls: "anvil-glyph-search" }));
		search.setPlaceholder(placeholder).setValue(this.query);
		search.onChange(
			debounce(
				(value: string) => {
					this.query = value;
					void this.fill();
				},
				150,
				true
			)
		);
		this.modalEl.win.setTimeout(() => search.inputEl.focus(), 0);
	}

	private sizeSlider(): void {
		const wrap = this.toolbarEl.createDiv({ cls: "anvil-glyph-size", attr: { "aria-label": "Size" } });
		setIcon(wrap.createSpan({ cls: "anvil-glyph-size-icon" }), "zoom-in");
		new SliderComponent(wrap)
			.setLimits(MIN_CELL, MAX_CELL, 8)
			.setValue(this.memory.size)
			.onChange((size) => {
				this.gridEl.setCssProps({ "--anvil-glyph-cell": `${size}px` });
				this.remember({ size });
			});
	}

	private characterToolbar(): void {
		const row = this.toolbarEl.createDiv({ cls: "anvil-glyph-source" });
		row.createSpan({ cls: "anvil-glyph-source-label", text: "Font" });
		row.createSpan({ cls: "anvil-glyph-source-value", text: this.font ? fontLabel(this.font) : "The note's own font" });
		new ButtonComponent(row).setButtonText("Change…").onClick(() =>
			new FontPickerModal(this.app, () => this.host.anvilFamilies(), (value) => {
				this.font = value;
				this.query = "";
				this.showTab();
			}).open()
		);

		const range = new DropdownComponent(this.toolbarEl.createDiv({ cls: "anvil-glyph-filter" }));
		range.addOption("", "All characters");
		for (const [key, label] of Object.entries(GLYPH_RANGES)) range.addOption(key, label);
		range.setValue(this.memory.range).onChange((value) => {
			this.remember({ range: value as GlyphRange | "" });
			void this.fill();
		});
		this.searchBox("Find by name or code, such as E902");
	}

	private emojiToolbar(): void {
		const group = new DropdownComponent(this.toolbarEl.createDiv({ cls: "anvil-glyph-filter" }));
		group.addOption("", "All emoji");
		for (const name of emojiGroups()) group.addOption(name, name);
		group.setValue(this.memory.emojiGroup).onChange((value) => {
			this.remember({ emojiGroup: value });
			void this.fill();
		});
		this.skinToneButton();
		this.searchBox("Find an emoji by name, such as fire or thumbs up");
	}

	/**
	 * The skin tone every emoji that takes one is shown in, and picked in: a swatch,
	 * named in its tooltip, which opens a menu of swatches and their names.
	 */
	private skinToneButton(): void {
		const button = this.toolbarEl.createEl("button", { cls: "anvil-glyph-tone" });
		const draw = (): void => {
			const tone = SKIN_TONES[this.memory.skinTone];
			button.empty();
			button.createSpan({ cls: "anvil-glyph-swatch" }).setCssProps({ "--anvil-swatch": tone.swatch });
			button.setAttribute("aria-label", `Skin tone: ${tone.name.toLowerCase()}`);
		};
		draw();
		button.addEventListener("click", (event) => {
			const menu = new Menu();
			SKIN_TONES.forEach((tone, index) => {
				menu.addItem((item) => {
					const title = createFragment();
					title.createSpan({ cls: "anvil-glyph-swatch", attr: { "aria-hidden": "true" } }).setCssProps({ "--anvil-swatch": tone.swatch });
					title.createSpan({ cls: "anvil-glyph-swatch-name", text: tone.name });
					item.setTitle(title)
						.setChecked(index === this.memory.skinTone)
						.onClick(() => {
							this.remember({ skinTone: index });
							draw();
							void this.fill();
						});
				});
			});
			menu.showAtMouseEvent(event);
		});
	}

	/** The folders the picture tab shows: the one chosen, or Vectors and Raster. */
	private pictureFolders(): string[] {
		const saved = this.memory.folder;
		if (saved !== null && (saved === "/" || this.app.vault.getFolderByPath(saved))) return [saved];
		return [this.host.vectorsFolder(), this.host.rasterFolder()];
	}

	private pictureToolbar(): void {
		const folders = this.pictureFolders();
		const row = this.toolbarEl.createDiv({ cls: "anvil-glyph-source" });
		row.createSpan({ cls: "anvil-glyph-source-label", text: folders.length === 1 ? "Folder" : "Folders" });
		row.createSpan({ cls: "anvil-glyph-source-value", text: foldersLabel(folders) });
		new ButtonComponent(row).setButtonText("Change…").onClick(() =>
			new FolderPickerModal(this.app, [this.host.vectorsFolder(), this.host.rasterFolder()], (chosen) => {
				this.remember({ folder: chosen, set: "" });
				this.query = "";
				this.showTab();
			}).open()
		);

		const pictures = picturesUnder(this.allPaths(), folders);
		const sets = pictureSets(pictures);
		if (sets.length > 0) {
			const dropdown = new DropdownComponent(this.toolbarEl.createDiv({ cls: "anvil-glyph-filter" }));
			dropdown.addOption("", "All sets");
			for (const set of sets) dropdown.addOption(set, set);
			if (pictures.some((p) => inPictureSet(p, "/"))) dropdown.addOption("/", "Not in a set");
			dropdown.setValue(this.pictureSet(sets)).onChange((value) => {
				this.remember({ set: value });
				void this.fill();
			});
		}
		this.searchBox("Find a picture by name");
	}

	private allPaths(): string[] {
		return this.app.vault.getFiles().map((f) => f.path);
	}

	/** The set the picker shows: the remembered one, if the folders still have it. */
	private pictureSet(sets: string[]): string {
		const set = this.memory.set;
		return set === "" || set === "/" || sets.includes(set) ? set : "";
	}

	/** The tab's cells for the search as it stands, drawn from the top. */
	private async fill(): Promise<void> {
		const load = ++this.loading;

		if (this.tab === "character") {
			this.show([], `Reading ${this.font ? fontLabel(this.font) : "the note's font"}…`);
			const result = await this.host.glyphsOf(this.font, this.modalEl.doc);
			if (load !== this.loading) return;
			if ("problem" in result) {
				this.show([], `${result.problem} You can still type a character's code in the glyph's form.`);
				return;
			}
			const range = this.memory.range;
			const inRange = range ? result.glyphs.filter((g) => glyphRange(g.code) === range) : result.glyphs;
			const found = searchGlyphs(inRange, this.query);
			this.show(
				found.map((g) => this.characterCell(g)),
				counted(found.length, result.glyphs.length, "character", `in ${result.family}`)
			);
			return;
		}

		if (this.tab === "emoji") {
			const all = emojiList();
			const group = this.memory.emojiGroup;
			const found = searchEmoji(group ? all.filter((e) => e.group === group) : all, this.query);
			this.show(
				found.map((e) => this.emojiCell(e)),
				counted(found.length, all.length, "emoji", "", "emoji")
			);
			return;
		}

		if (this.tab === "icon") {
			const ids = getIconIds().sort((a, b) => iconName(a).localeCompare(iconName(b)));
			const found = ids.filter((id) => matchesWords(id, this.query));
			this.show(
				found.map((id) => this.iconCell(id)),
				counted(found.length, ids.length, "icon", "in Obsidian's set")
			);
			return;
		}

		const folders = this.pictureFolders();
		const pictures = picturesUnder(this.allPaths(), folders);
		const set = this.pictureSet(pictureSets(pictures));
		const shown = pictures.filter((p) => inPictureSet(p, set) && matchesWords(p.name, this.query));
		this.show(
			shown.map((picture) => this.pictureCell(picture)),
			pictures.length === 0
				? `No pictures in ${foldersLabel(folders, "the vault")} yet. Import an icon library, put pictures there, or choose another folder.`
				: counted(shown.length, pictures.length, "picture", "")
		);
	}

	private characterCell(glyph: FontGlyph): Cell {
		const char = String.fromCodePoint(glyph.code);
		const family = fontFamilyCss(this.font);
		return {
			key: char,
			detail: glyph.name ? `${codeLabel(glyph.code)} · ${glyph.name}` : codeLabel(glyph.code),
			name: glyph.name,
			draw: (el) => {
				el.addClass("anvil-glyph-char");
				if (family) el.setCssProps({ "--anvil-glyph-font": family });
				el.setText(char);
			},
			pick: () => ({ source: "character", show: char, font: this.font }),
		};
	}

	private emojiCell(emoji: Emoji): Cell {
		const tone = emoji.tones ? this.memory.skinTone : 0;
		const char = withSkinTone(emoji, tone);
		const name = tone ? `${emoji.name}: ${SKIN_TONES[tone].name.toLowerCase()}` : emoji.name;
		return {
			key: char,
			detail: name,
			name,
			draw: (el) => {
				el.addClass("anvil-glyph-emoji");
				el.setText(char);
			},
			pick: () => ({ source: "emoji", show: char, font: this.font }),
		};
	}

	private iconCell(id: string): Cell {
		return {
			key: id,
			detail: iconName(id),
			name: "",
			draw: (el) => setIcon(el, id),
			pick: () => ({ source: "icon", show: id, font: this.font }),
		};
	}

	private pictureCell({ path, name }: PictureFile): Cell {
		return {
			key: path,
			detail: name,
			name: "",
			draw: (el) => {
				const file = this.app.vault.getFileByPath(path);
				if (!file) return;
				el.createEl("img", { attr: { src: this.app.vault.getResourcePath(file), alt: "", loading: "lazy" } });
			},
			pick: () => ({ source: "svg", show: path, font: this.font }),
		};
	}

	/** Starts the grid again with these cells, drawing enough to reach the current glyph. */
	private show(cells: Cell[], status: string): void {
		this.cells = cells;
		this.drawn = 0;
		this.gridEl.empty();
		this.gridEl.scrollTop = 0;
		this.statusEl.setText(status);
		const selected = this.current.source === this.tab ? cells.findIndex((c) => c.key === this.current.show) : -1;
		this.drawMore(Math.max(CHUNK, selected + 1));
		if (selected >= 0) this.gridEl.querySelector(".is-selected")?.scrollIntoView({ block: "center" });
	}

	private drawMore(count = CHUNK): void {
		const end = Math.min(this.cells.length, this.drawn + count);
		for (let i = this.drawn; i < end; i++) {
			const cell = this.cells[i];
			const el = this.gridEl.createEl("button", { cls: "anvil-glyph-cell", attr: { "aria-label": cell.detail } });
			el.dataset.index = String(i);
			if (this.current.source === this.tab && cell.key === this.current.show) el.addClass("is-selected");
			cell.draw(el);
			el.addEventListener("click", () => {
				this.onPick(cell.pick(), cell.name);
				this.close();
			});
		}
		this.drawn = end;
	}
}

/** "117 characters in Pathfinder-Icons", or "5 of 117 characters…" while searching. */
export function counted(shown: number, total: number, noun: string, where: string, nouns = `${noun}s`): string {
	const plural = (n: number): string => `${n} ${n === 1 ? noun : nouns}`;
	const text = shown === total ? plural(total) : `${shown} of ${plural(total)}`;
	return where ? `${text} ${where}` : text;
}

/** "Anvil/Vectors and Anvil/Raster", or "The whole vault" for "/". */
export function foldersLabel(folders: string[], vault = "The whole vault"): string {
	const names = folders.map((f) => (f === "/" || f === "" ? vault : f));
	return names.length <= 1 ? (names[0] ?? vault) : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** A folder to choose, or null for the Anvil folder's own: Vectors and Raster. */
type FolderChoice = TFolder | null;

/** Choosing the folder whose pictures the picker shows. */
class FolderPickerModal extends FuzzySuggestModal<FolderChoice> {
	constructor(
		app: App,
		private anvilFolders: string[],
		private onChoose: (folder: string | null) => void
	) {
		super(app);
		this.setPlaceholder("Choose a folder of pictures");
	}

	getItems(): FolderChoice[] {
		return [null, ...this.app.vault.getAllFolders(true).sort((a, b) => a.path.localeCompare(b.path))];
	}

	getItemText(folder: FolderChoice): string {
		if (folder === null) return `The Anvil folder's pictures: ${foldersLabel(this.anvilFolders)}`;
		return folder.isRoot() ? "The whole vault" : folder.path;
	}

	onChooseItem(folder: FolderChoice): void {
		this.onChoose(folder === null ? null : folder.isRoot() ? "/" : folder.path);
	}
}
