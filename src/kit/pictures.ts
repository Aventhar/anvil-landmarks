// Generated from anvil-kit 1.12.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Picture files: the kinds of image the suite uses as glyphs and icons. Vector
 * pictures (SVG) are kept in the Vectors folder, raster pictures (PNG, JPEG, GIF and
 * the rest) in the Raster folder. Plain code, no Obsidian.
 *
 * The raster kinds are the image types Obsidian itself opens, so a picture that works
 * as a glyph also shows when the file is opened or embedded. JPEG XL isn't one yet:
 * Obsidian's browser can't draw it. Video, such as WebM, isn't a picture here.
 */

/** Vector pictures, by extension, lower case. */
export const VECTOR_EXTENSIONS = ["svg"] as const;

/** Raster pictures, by extension, lower case. A new kind is added here only. */
export const RASTER_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp"] as const;

/** Every picture kind. */
export const PICTURE_EXTENSIONS: readonly string[] = [...VECTOR_EXTENSIONS, ...RASTER_EXTENSIONS];

/** "Icons/Tower.PNG" → "png": the extension, lower case, or "". */
export function extensionOf(path: string): string {
	const name = path.slice(path.lastIndexOf("/") + 1);
	const dot = name.lastIndexOf(".");
	return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Whether a file is a picture the suite can show: vector or raster. */
export function isPicture(path: string): boolean {
	return PICTURE_EXTENSIONS.includes(extensionOf(path));
}

/** Whether a file is an SVG picture. */
export function isVector(path: string): boolean {
	return (VECTOR_EXTENSIONS as readonly string[]).includes(extensionOf(path));
}

/** Whether a file is a raster picture: PNG, JPEG, GIF, WebP, AVIF or BMP. */
export function isRaster(path: string): boolean {
	return (RASTER_EXTENSIONS as readonly string[]).includes(extensionOf(path));
}

/**
 * Whether a picture kind may have see-through parts, which a glyph painted in one
 * color needs: its shape is where it isn't see-through. JPEG and BMP are always
 * solid, so painted they show as a block.
 */
export function mayBeTransparent(path: string): boolean {
	return isPicture(path) && !["jpg", "jpeg", "bmp"].includes(extensionOf(path));
}
