# Anvil-Landmarks — Design

Status: first draft, 2026-12-15. Nothing is built yet.

Decided so far:
- "Scene" for the whole thing, "picture" for its base image.
- Pixel coordinates.
- Fixed property names, settled as we build.
- Study mode built in from the start, as one feature among equals.
- Calibrated measuring, custom units and travel time are musts.
- Units and travel modes live in settings and export as files.
- Scenes export and import complete.
- A scene editor in the layout editor's style: changes wait for Save, and closing
  with unsaved changes always asks.
- Desktop first: editing on desktop, viewing (and study mode) on mobile too.

Everything else here is open to change until the first release.

## Positioning

Any picture, made explorable: zoom and pan it, layer other pictures and drawings over
it, and mark places on it that link to notes. Those marks are called **landmarks**.

Maps are the obvious use, but they're one use among many. The same engine serves a
floor plan, an anatomy diagram, a family photo, a circuit board, a design mockup and a
comic page. The README, the sample vault and the presets give these equal weight.

What sets it apart: **a landmark can be a note.** Its position lives in the note's
properties, so Bases can list, filter and count landmarks, Anvil-Layouts can draw them,
and Canvas can lay them out, all without a database of its own.

Designed from scratch. Other image-and-pin plugins exist (see Prior art). This one
isn't based on them.

## The unifying insight

Very different jobs reduce to the same three parts:

| Use | The picture | Layers | Landmarks |
|---|---|---|---|
| World and dungeon maps | The map | Player / GM versions, routes | Places, encounters |
| Floor plans and homes | The plan | Wiring, plumbing, furniture | Rooms, where things are kept |
| Gardens and land | Plot plan or aerial photo | One per season | Each plant, linked to its care note |
| Study | Anatomy, geography, circuits | Labels on / off | Parts to learn, hidden in study mode |
| Photos and family history | The photo | Before / after a restoration | Faces, linked to person notes |
| Design review | Screenshot or mockup | Version 1 / version 2 | Comments, open or resolved |
| Making and repair | Schematic, sewing pattern, PCB | Annotations per step | Components, steps, measurements |
| Science | Micrograph, gel, star field | Channels, stains | Features, at pixel positions |
| Stories and comics | Page or character art | Inks / colors / notes | Panels, items, lore |
| Tours and teaching | A painting, a building, a slide | Highlights per stop | Stops, visited in order |

So the core abstraction is **a scene: a picture, a stack of layers, and landmarks that
point to notes.** No feature is "for maps": a grid helps a floor plan and a sewing pattern as
much as a dungeon.

## Words

The interface avoids map words, so no use feels secondary.

- **Scene**: the whole thing one code block shows: a picture, its layers and its
  landmarks. Commands and settings speak of scenes ("New scene…").
- **Picture**: the base image of a scene. "Picture" is the suite's word for an image
  (see Anvil-Layouts' "Pictures in exports").
- **Layer**: one thing stacked on the picture: another image, a drawing, or a group of
  landmarks. Layers can be shown, hidden, locked and faded.
- **Landmark**: a marked place on the picture. It has a **shape**:
  - **point**: a pin, shown with an icon
  - **area**: a rectangle or traced outline, such as a room, a face or a country
  - **path**: a line through points, such as a route, a wire or an arrow
- **Block landmark**: stored in the code block. Quick to add, private to the scene.
- **Note landmark**: a note whose properties place it in a scene.
- **View**: a named set of visible layers ("Player", "GM", "Before", "After").

## Where a scene lives

A code block in a note, language `anvil-landmarks`, written in YAML like an
`anvil-layouts` block:

````markdown
```anvil-landmarks
picture: Saltmarsh.webp
size: 4096 x 3072
scale: 70 px = 5 ft
units: mi
travel: [On foot, Horse, Riverboat]
layers:
  - name: Grid
    grid: square 5 ft
    opacity: 0.4
  - name: GM notes
    image: Saltmarsh GM.webp
    opacity: 0.6
    hidden: true
  - name: Patrols
    drawing: Saltmarsh patrols.svg
landmarks:
  - at: 1240, 860
    label: The Drowned Bell
    link: "[[Drowned Bell]]"
    icon: lucide:anchor
  - area: 300,200 900,200 900,640 300,640
    label: Old Town
    layer: GM notes
views:
  Player: [Grid, Patrols]
  GM: [Grid, GM notes, Patrols]
```
````

- **Files resolve like links**: by name, or by path when names repeat. A file can be
  anywhere in the vault. A scene's own pictures (its picture, picture layers, frames
  and overlays) are the user's content, kept wherever they organize them; pickers for
  them search the whole vault. The Anvil folder holds only what's part of the plugin:
  drawings, icon sets, and picture and vector icons (see Working with the suite).
- **People never have to type the block.** Every change (dragging a landmark, adding a
  layer, drawing) rewrites it through the editor with anvil-kit's `processNote`, so
  unsaved typing survives and Obsidian's undo works. The block stays readable and
  fixable by hand.
- **The note around it is the scene's home.** It can hold a description, and other
  notes link to it or embed it like any note.
- **A window onto another scene**: a block that names another note's scene shows
  it, focused, without copying it:

  ````markdown
  ```anvil-landmarks
  show: "[[Saltmarsh]]"
  focus: The Drowned Bell
  zoom: 2
  view: Player
  ```
  ````

  This is how a location note shows "you are here" on the main map, a recipe shows
  where the jar is in the pantry, or a lesson shows one part of a diagram.

## Coordinates

**Pixels of the picture**, from its top-left corner: x to the right, y down. People can
reason about pixels, and they match what image editors show.

- The block records the picture's `size`. If the file changes size (a higher-resolution
  copy, a re-crop), Landmarks notices and offers to scale every landmark to match,
  rather than leaving them in the wrong places.
- The pointer's position is shown in the corner. A command copies it.
- **Scale and grid** are optional, and set by calibrating (see Measuring and travel).
- **Image layers** have their own position and size in picture pixels, so a small inset
  (a building's interior, a zoomed photo) can sit exactly where it belongs.

## Measuring and travel

A must for the plugin, and useful well beyond maps: cable runs on a floor plan, plant
spacing in a garden, seam lengths on a pattern, cells on a micrograph, a commute on a
city plan.

### Calibrating

A scene's scale says how many picture pixels make one unit: `70 px = 5 ft`.

- **Calibrate from something you know**: draw a line along it (a bridge, a wall, the
  map's own scale bar, a ruler in the photo) and type its real length: `200 m`. The
  scale is worked out from that. This is the main way, and nobody has to count pixels.
- **Or type the scale** directly, or set it from a grid: "each square is 5 ft".
- The block keeps the line it was calibrated from (`calibrated: 120,40 820,40 = 200 m`),
  so it can be shown and checked again, and redone if the picture is replaced.
- **Image layers can have their own scale**, for an inset drawn at a different scale
  (a building plan inside a city map). Measuring over a layer uses that layer's scale.
- The scale is the same everywhere on the picture. Very large real-world maps distort
  distance (a world map in Mercator, say), and Landmarks doesn't correct for that. The
  documentation should say so plainly.

### Units

- **Built in**: mm, cm, m, km, in, ft, yd, mi and nautical miles, all converting to one
  another. Pixels are always available. Settings list them, and each can be written
  your way (metre for meter) or left out of the units offered; their symbols and
  sizes are fixed, as scenes are written with them, and the built-in names still
  read. The built-in units of time can be renamed the same way.
- **Custom units**, defined in settings: a name, a plural, a symbol, and what it equals:
  `league = 3 mi`, `hex = 6 mi`, `square = 5 ft`, `chain = 66 ft`, `µm = 0.001 mm`.
- **Units of their own**: a made-up unit for an invented world (`span`, `stride`)
  doesn't have to equal anything real. A scene calibrated in it converts only to units
  defined from it.
- Each scene picks the unit it shows (`units: mi`). Any measurement can be shown in
  another unit on the spot.
- Rounding and decimal places are a setting, so a floor plan can show `3.25 m` and a
  continent `1,200 km`.

### Measuring tools

- **Ruler**: a straight line, with its length shown on it.
- **Path**: click point after point, with each leg and the running total shown. A
  path landmark always shows its length, so a saved route is measured too.
- **Area**: a traced outline, with its area and perimeter (`42.6 m²`).
- **Radius**: a circle from a point, for a range, a reach or a coverage zone. Several
  rings at once are possible.
- **Grid rules**: on a grid, distance can be measured straight, in steps counting
  diagonals as one, alternating diagonals (1, 2, 1, 2), or hex steps, as different
  games and plans count it.
- Measurements are temporary unless kept: **Keep** turns one into a path or area
  landmark, or a drawing. **Copy** puts the figures on the clipboard.

### Travel time

How long a path takes, for each way of traveling the user defines.

- **Travel modes**, defined in settings: a name, an icon, and a speed in any units:
  `On foot: 3 mph`, `Horse: 30 mi per day`, `Riverboat: 5 knots`, `Cart: 2 hexes per
  watch`. Optional hours of travel per day, so `3 mph` with `8 h a day` gives days of
  travel, not days of nonstop walking.
- **Custom time units**, as with distance: `watch = 4 h`, `turn = 10 min`, `tenday =
  10 days`.
- A scene chooses which modes it offers (`travel: [On foot, Horse, Riverboat]`). Modes
  are defined once in settings and shared across scenes, and a scene can override a
  speed (horses on rough terrain).
- **Shown wherever there's a length**: measuring a path, and a path landmark's popup,
  list the time for each of the scene's modes: "On foot: 2 days 3 h · Horse: 1 day".
- Times are written in the largest sensible units ("2 days 3 h", not "51 h"), and
  respect custom time units when a mode's speed uses them.
- **Arrival dates, with Anvil-Chronicles.** When it's installed, the measure panel
  takes a day to leave on, read by its `parseDate` (today in the calendar, to begin
  with), and gives the day each mode arrives with its `formatDay`. A day is the
  mode's day of travel; the day of leaving is the first, and part of a day counts as
  a whole one, so a day or less arrives "the same day". Dates are in its default
  calendar, or the scene's own (`calendar: Harptos`). A date it can't read is a quiet
  line in the panel; without Anvil-Chronicles, nothing shows. See src/measure/arrival.ts.
- **Terrain costs.** See below.

### Terrain costs

Parts of a scene slow travel down or speed it up, and a route's time counts each
stretch at its own pace.

- **Terrains are defined in settings**, beside travel modes: a name, a cost and a
  color. A cost is a **multiplier** on open ground's time (Forest ×2, Road ×0.5), as
  game rules say it, or **impassable**. A travel mode can have its own cost for a
  terrain (a horse in forest ×3, a riverboat on water ×1 where water is impassable
  to the rest). They share, export and import with units and modes, and scene
  exports carry the terrains their landmarks name.
- **Areas name a terrain** (`terrain: Swamp`), in the block, as a note's
  `anv-landmark-terrain`, or in the editor's Terrain menu. Where areas overlap, the
  **smallest wins**, so a clearing in a forest is a clearing.
- **Roads are paths with a terrain**, counted by **width** (`width: 30`, picture
  pixels, 24 when unset): the ground within half the width of the line, rounded at
  the ends and bends. A road wins over the areas it runs through, so a road through
  a forest is road, and a bridge over impassable water can be crossed.
- **Impassable blocks.** A route that crosses impassable terrain for a mode says so:
  "Horse can't cross Swamp", in place of its time. Ground no terrain covers, and a
  terrain a scene names that settings don't have, count as open ground: ×1, unless
  the travel mode has a cost of its own there ("On open ground": impassable for a
  riverboat that keeps to water, ×2 for a cart off the roads).
- **Where it shows**: measuring a line or a path adds a "Through" row ("Forest 3 mi ·
  open ground 1 mi") and the times count the costs; a path landmark's popup and the
  editor do the same for the path. On a grid with a rule, each step costs the
  terrain it lands in, as tabletop games charge difficult terrain.
- An area or road without a color of its own takes its terrain's color, and a road
  shows the ground it covers as a faint band its width.

### Units and travel modes live in settings

Custom units, custom time units, travel modes, terrains and grid presets are defined
in settings, once, and every scene uses them. Each list can be shared on its own, as
every list in the suite is (SUITE.md, Data):

- **Export**, in the list's "Export and import" row, writes the list to a file in the
  Anvil folder's `Exports`, tagged with its kind (`anvil-landmarks/units`,
  `…/travel-modes`, `…/terrains`, `…/grid-presets`; anvil-kit's exchange).
- **Import…** adds what a file holds, the suite's way: one with the same name and the
  same definition is skipped, and one whose name is taken comes in as "Name
  (imported)", so nothing the user has changes. A renamed unit gives up its plural and
  symbol, which are another unit's. Files from before 1.8.0, one `<name>.units.json`
  holding any of the lists (`anvil-landmarks-units`), still import: each list takes
  its own part.
- **Renaming keeps the old name working.** Scenes and notes name units, modes and
  terrains as text, and rewriting every note in the vault on a rename would be
  invasive and easy to get wrong. So each keeps the names it had (`formerNames`, with
  a unit's old plural and symbol), and lookups try the names in use first, then the
  old ones (`src/measure/renames.ts`). A new one can take an old name; the name in use
  wins. Within settings a rename follows at once: terrains' costs for a renamed mode,
  and units defined from a renamed unit.
- A scene that names a unit or mode the vault doesn't have still opens. It measures in
  pixels and says which definitions are missing, so they can be imported.
- Scene exports carry the definitions their scene uses (see Exporting and importing
  scenes), so a scene arrives working.

## Landmarks: in the block, or notes

Both look and work the same on screen.

**Block landmarks** are for quick marks: a label, an icon, maybe a link. They're stored
in the block's `landmarks:` list.

**Note landmarks** are notes that place themselves in a scene through properties:

```yaml
anv-landmark-on: "[[Saltmarsh]]"
anv-landmark-at: [1240, 860]
anv-landmark-icon: lucide:anchor
```

**Property names are fixed**, not chosen in settings: everyone's notes then work the
same way, and Bases filters and samples can be shared. The names above are working
names, settled as the build goes; once released, they don't change.

- An area uses `anv-landmark-area` with its points, and a path uses `anv-landmark-path`, each
  written as text the way the block writes them: `"950,650 1210,650 1210,1030"`. Not a
  list of lists: Obsidian reads `[[950, 650], …]` as a link, and Properties can't show
  nested lists.
- Dragging a note landmark updates its properties with `processFrontMatter`.
- **Make it a note**: a command turns a block landmark into a new note landmark, moving
  its label, icon and link across.
- Because they're properties, the rest of Obsidian sees them: Bases tables, search,
  the graph, and other plugins.
- **Shown at some zooms only**: `zoom: 150% to 400%` in the block, or
  `anv-landmark-zoom` in a note, shows a landmark only from one zoom to another (`from
  150%`, `up to 80%`). Street names that come in as you zoom in, regions that go
  away. Layers take `zoom:` too, and a landmark hides with its layer. The editor
  shows what's out of range faded, so it can still be worked on.

Block landmarks keep small scenes self-contained. Note landmarks are what make the
plugin more than a viewer.

## Presets: start from what it's for

**New scene…** asks what the scene is for, and sets sensible defaults. The choice
isn't stored as a "type" and nothing is locked: everything stays adjustable.

| Preset | Starts with |
|---|---|
| Map | Grid off, a calibration prompt, travel modes, point landmarks, Player / GM views |
| Floor plan | Calibration prompt (ft or m), area landmarks for rooms, area and ruler tools |
| Diagram | Area and point landmarks, a Labels layer, study mode offered |
| Photo | Area landmarks for faces, each offered as a person note |
| Review | Numbered point landmarks with an open / resolved status |
| Blank | Nothing set |

Each preset has a sample in the sample vault, so the README can show a gallery of
uses rather than one map.

## Features that serve the uses

These grow out of the same model; none needs a separate engine.

- **Study mode**: labels are hidden and you test yourself on them (details below).
- **Review**: landmarks carry a status (open / resolved) and a number. As note
  landmarks, Bases gives a list of open comments for free.
- **Before / after**: drag a divider across two layers (a restoration, a renovation, a
  map's history, design version 1 against version 2).
- **Tour**: step through landmarks in order with Next and Back, zooming to each, with
  its note or label alongside. For a museum walk, a building's safety points, a
  story's journey, or teaching a diagram.
- **Measure and travel time**: see Measuring and travel.
- **Fog** (planned as Reveal; named Fog, since study mode has a Reveal): hide parts of a
  scene and uncover them as you go, for exploration in games or step-by-step teaching.

Each of these is one feature among equals. None leads the README or the settings.

### Study mode

Any scene with labeled landmarks can be studied, with no extra setup:

- Point landmarks hide their labels. Area landmarks become covers over that part of the
  picture, which handles diagrams with labels printed into the image: draw a rectangle
  over each printed label and name it.
- The answer is the landmark's label. For a note landmark it's the note's title, and its
  aliases count too.
- A session covers the whole scene, or one layer or view.

Ways to study:
- **Reveal**: tap a cover or pin to check yourself.
- **Where is it?**: tap the place named. Inside the area, or near the pin, is right.
- **What is it?**: one landmark is highlighted. Type its name, ignoring case and accents,
  or pick from four choices drawn from the scene's other labels.
- **Hide all or hide one**: everything stays covered, or only the landmark being asked,
  leaving the rest as context.

A session ends with a score and "Go again on the ones I missed". A window block can open
straight into study mode (`study: where`), so a lesson note can end with a self-test.

Built in from the start: the landmark model carries labels and aliases, and areas can
act as covers, from the first version. Sessions are session-only. Spaced repetition
(remembering when each item is due) is not planned for now (see Open questions).

## Layers

- **Image layers**: another picture placed over the base, with opacity, such as
  another floor or a historic overlay.
- **Drawing layers**: lines, shapes, arrows and text, saved as an SVG file.
- **Landmark groups**: landmarks can belong to a layer, so they hide with it.
- **Grid layers**: square, hex or dot grids drawn as vector lines over the picture, worked
  out rather than read from a file. A scene can have several (squares for a room,
  hexes for the region). Each has a cell size in picture pixels or in a length that
  follows the scale (`grid: square 5 ft`, `grid: hex 6 mi pointy offset 10,5`), flat
  or pointy hexes, a color (mid gray until one is picked, as it must show on light
  and dark pictures alike), a line width that stays the same on screen at any zoom,
  heavier lines (or bigger dots) every N squares, and coordinates (A1 in squares, 0101 in hexes). A
  scene's top-level `grid:`, as the first versions wrote it, is read as a grid layer
  named Grid, on top and in every view.
- **Lining a grid up** with one printed in the picture: two handles in the editor,
  one on a cell's corner (a hex's center), one on the next cell along. A grid in
  pixels takes its size from them; a grid in a length sets the scene's scale instead,
  so measurements match the printed grid.
- **Snapping** to the top visible grid's corners and centers while placing and
  tracing in the editor, switched on with the magnet.
- **Grid presets**: built in (squares of 5 ft and 70 px, 1 cm graph paper, hexes of
  1 and 6 miles and 70 px, 5 mm dot paper, 5 mm isometric dot paper) and your own, kept in settings and shared in the same
  export files as units and travel modes. A grid is added from a preset, and saved as
  one from the editor.
- **Views**: named sets of visible layers, switched from a menu. A window block can
  pick a view, so a player's note never shows the GM layer. A view can choose its
  overlays too, in the long form: `GM: { layers: [Roads, GM notes], overlays: [Compass] }`.
- **The default view**: `default:` keeps a copy of the layers as they were set (shown
  or hidden, opacity, grids), to go back to after trying things out. Going back keeps
  layers added since, hidden.

## Drawing

Tools: freehand, line and path, rectangle, ellipse, polygon, arrow, text, and erase.

- **Saved as SVG files**, not in the block: notes stay small, drawings open in other
  apps, and one drawing can be reused in several scenes. New drawings go in a new
  Anvil subfolder, `Drawings`.
- Shapes Landmarks draws carry `data-lm-*` attributes, so it can edit them again. A
  drawing changed in another app still shows. Landmarks edits what it recognizes and
  leaves the rest alone.
- Colors and strokes are the user's content, so they're stored in the file, not taken
  from the theme (see SUITE.md: tokens style the interface, never the user's content).

## Viewing

- Zoom with the wheel, trackpad or pinch. Pan by dragging; panning stops at the
  picture's edges, and a picture smaller than the view stays wholly inside it. The
  toolbar sits over the picture or in a strip above or below it (a setting, applied
  to every scene on screen at once). Its buttons are the kit's `toolButton`, each kept
  under the id its order was saved by (its icon's name; `more` for the More menu,
  which holds the sidebar and exporting, so the bar stays short), with short verb
  tooltips. Fit, 100% and zoom-to-
  landmark commands. Settings choose whether the wheel zooms a scene in a note
  always or only with Ctrl or ⌘ (so the note still scrolls), and what the middle and
  right buttons do: pan from anywhere, even over a landmark, fit the picture, or
  nothing. Keyboard: arrows pan, `+` and `-` zoom, Tab moves between landmarks.
- **In a note**, the scene takes the picture's shape: as wide as the note, as tall as
  the picture needs, and no taller than the pane (less a margin), narrowing and
  centering to keep the shape. It follows the note as it's resized, and the picture
  refits unless it's been zoomed or panned (`src/view/fit-size.ts`). A block's
  `view-size:` sets the box instead: `800 x 500` keeps that shape, shrinking
  for a narrower note; `100% x 500` (a share of the note's width) keeps the height.
  `align:`
  (left, center by default, right) places a box narrower than the note. Windows take
  both, and so does the suite contract (version 2, anvil-kit 1.6.0: `viewSize` and
  `align`, written as in a block). **In its own tab**, view type
  `anvil-landmarks-scene`, it fills the pane for editing.
- **One stage, one transform.** The picture and image layers are `<img>` elements in a
  stage moved by a CSS transform. Drawings and landmark shapes sit in an SVG over it, so
  they stay sharp at any zoom. Point icons are drawn at a constant screen size.
- **Large pictures**: decoded once and shared between views. Tiling very large images
  is later work, and shouldn't shape the first version.
- **Landmark popups** show the label and link. For a note landmark, they show the note,
  drawn with its Anvil-Layouts layout when it has one.

## Working with the suite

All through the registry and published contracts, as SUITE.md requires.

- **Icons from the glyph picker.** Anvil-Tools' glyph picker (font glyphs, icon sets,
  picture folders, emoji with skin tones) becomes landmark icons. Under SUITE.md's rule
  that "shared interface lives in anvil-kit", the picker moves into `anvil-kit/src/ui/`
  and both plugins use it, as the font picker did. Icon values: `lucide:<id>`,
  `glyph:<family>:<character>`, `image:<path>`, `emoji:<character>`. An image is any
  picture file: SVG from `Vectors`, or a raster one (PNG, JPEG, GIF, WebP, AVIF, BMP:
  the kit's `PICTURE_EXTENSIONS`) from `Raster`. `svg:<path>`, from the first designs,
  is read the same way and written back as `image:`. JPEG XL and video aren't
  pictures here: Obsidian can't show them. Fonts come from
  `AnvilToolsApi.fonts()`.
- **The Anvil folder.** Landmarks follows Anvil-Tools' folder setting, with the
  standard checkbox (Settings → Files; built). When the folder changes, Landmarks
  moves its own folders: `Drawings`, and its samples, which install into a folder of
  their own in `Samples` (`Samples/Anvil-Landmarks Examples`). Icon art is read from
  `Vectors` and `Raster`, drawings go in the new `Drawings`, and Canvas exports go in
  `Exports`. A scene's own pictures never go in the Anvil folder: they're the user's
  content, kept wherever the user puts them.
- **Anvil-Layouts.** Popups draw a note landmark's note with its layout
  (`AnvilLayoutsApi.render`). The other way round is the larger prize (notes.md 99):
  - **A scene block in Layouts**, showing a window onto a scene inside a layout: a
    place's card with its own spot on the map, centered on its landmark; a character
    sheet with where they live; a lair's floor plan in a statblock. Note landmarks
    already keep `anv-landmark-on` and `anv-landmark-at` as properties, which Layouts already
    reads, so "this note's place" needs no new data, only `render` below. So windows
    (step 10) are built as that call from the start: Landmarks' own window blocks
    and Layouts' scene block draw through the same `render(el, spec, …)`.
  - **Shared parts, moving into anvil-kit**: the color picker and the suite's
    palette (below); one importer for "keep mine, take theirs, keep both", which both
    plugins have built; the picture picker; and the sidebar section contract, so the
    scene sidebar can become one Anvil panel with a section for the focused note's
    layout.
  - **Ideas for Layouts to borrow**: blocks that show only at some sizes, as
    landmarks show only at some zooms; frames on picture blocks; choosing a picture's
    crop by panning and zooming it; lengths in a layout's fields shown in the vault's
    units, through `units()` below (built: Anvil-Layouts' "Show lengths in").
- **The palette.** Colors in the look, on landmarks and on grids come from the
  suite's palette, shared with Anvil-Layouts and kept by anvil-kit (SUITE.md, Data),
  picked with the kit's color picker. A block writes a palette color as
  `var(--anvil-color-<id>, <color>)`, as every Anvil plugin does, so a scene shared
  with another vault keeps its colors. *Built (0.6.0):*
  - `src/color-field.ts`: the swatch every color field uses, painted by CSS so
    palette and theme colors show as they are, opening `ColorPickerModal` with the
    plugin's `PaletteStore`; `colorName` says a palette color by its name.
  - `src/palette-colors.ts` (plain code): the palette as last seen. Writing a scene,
    its look or a note landmark's `anv-landmark-color` brings references up to date
    (`currentReferences`: today's name, today's value), never in a sweep.
  - `isColor` accepts variables, `var(--name)` or `var(--name, <color>)`.
  - A color deleted anywhere is baked into the vault's look and grid presets
    (data.json); scenes keep their references, which draw their fallbacks. A
    missing file (Sync not done, the folder moving) bakes nothing.
  - Settings has the same Colors list as Anvil-Layouts (`drawPaletteRow`); it
    redraws when a color is added, renamed or deleted, not while one is picked.
  - Moving the Anvil folder moves the palette (`PaletteStore.moveFolder`).
- **Contract** (`anvil-kit/src/contracts/landmarks.ts`), version 1, kept small.
  *Published since 0.7.0 with `render` (anvil-kit 1.5.0; contract version 2 with
  `viewSize` and `align` in kit 1.6.0, and `tour` and `compare` in kit 1.7.0); the rest are added as
  callers need them, which keeps the version:*
  - `render(el, spec, sourcePath, owner)`, which draws a window: `SceneWindowSpec`
    is a window block's fields (`show`, and optionally `focus`, `zoom`, `view`,
    `study`, `height`). *Built: `src/window.ts`, the same code window blocks use.*
  - `scenes()`: every note holding a scene
  - `landmarksOn(note)`
  - `reveal(landmark)`, which opens the scene zoomed to a landmark
  - `onLandmarksChanged(callback, owner)`
  - `units()`, to read and convert lengths as the vault defines them, and
    `onUnitsChanged`. *Built (1.3.0, kit 1.10.0): optional members, so the version
    stays 2. `src/units-api.ts` reads "12 mi" (a length and nothing else), converts
    within a family, and writes lengths with the Decimals setting. Anvil-Layouts'
    "Show lengths in" uses it.*
- **Names**: plugin id `anvil-landmarks`, root class `.anvil-landmarks`, class prefix
  `lm-` (to be claimed in SUITE.md), private variables `--lm-*`, code block
  `anvil-landmarks`.

## Obsidian Bases

Bases (Obsidian 1.10+) lets a plugin add its own views (`registerBasesView`), with
options for picking a note and properties.

- **A Landmarks view for any base**: the base's results, shown as landmarks in a
  scene. The options are the scene's note, the position property (default
  `anv-landmark-at`), and optionally icon and label properties. The base's filters decide
  what shows: unvisited places, plants due for water, open review comments, every
  photo Grandma is in.
- **Click to add**: clicking an empty spot creates a note through `createFileForView`,
  with `anv-landmark-on` and `anv-landmark-at` already filled in.
- **Dragging** a landmark in the view updates the note's properties.
- **The other way round needs nothing new**: note landmarks are ordinary properties, so
  a table or cards view of them works in Bases already.

## Obsidian Canvas

Canvas positions are pixels too, so scenes line up with it one to one.

- **Export scene to Canvas**: the picture at its full size, each point landmark a text node
  (block landmarks) or a file node (note landmarks) at its position, and each area a
  group. Good for planning around a scene: connecting landmarks, adding notes in the
  margins. The file goes in `Exports`. *Built (step 18).* Canvas draws every group
  under every other node, the largest lowest, and edges under nodes, so a picture as
  an image node would hide the areas and the arrows: the picture and its layers are
  groups with the image as their background (`backgroundStyle: cover`) instead.
- **Scenes in canvases**: a canvas note node holding a Landmarks block should show the
  live scene. To be tested early: embeds in canvases behave a little differently.
- **Import from Canvas**: **Import scene from Canvas** (a command, and on a
  canvas's file menu) writes a note beside the canvas, named after it, with a scene:
  the biggest picture on the canvas (a group with a picture behind it, or a picture
  card) is the scene's picture, and everything is measured from its corner, scaled
  to the picture's own pixels if it was drawn bigger or smaller. Other pictures
  become image layers; groups without a picture, areas; text cards, points (the first
  line the name, a `[[link]]` or web address the link, "3 · Open" a review); note
  cards, points linking to the note; arrows of a color, a tour, named by an arrow's
  label. A card named as a group gives that area its link and review instead of a
  point of its own, so a scene exported to Canvas comes back as it was, apart from
  areas, which come back as the box round them. Web page cards are left out, and
  the notice says so. *Built: `src/exchange/canvas-import.ts`, tested on its own,
  with a round trip through the export.*

## The scene editor

A visual editor for scenes, in the same style as Anvil-Layouts' layout editor, so
the suite feels like one tool. It opens on the scene in the current note, as a
dialog over Obsidian by default, or in a separate window or a tab (a setting).

| Pane | What it is for |
|---|---|
| **Header** (top left) | The scene's note, **New scene…** (the presets gallery), Duplicate, Save •, Revert, and the view switcher |
| **Tree** (top right) | Scene settings, then layers top layer first (the order they're drawn in, and the scene sidebar's), each with show / hide and lock, then the landmarks on each, in the same order. Note landmarks are marked as notes |
| **Selected** (bottom left) | Every setting for what's selected, in the order they're needed. A landmark: label, aliases and link; then where it is (layer, place, terrain, zooms); then how it looks (icon through the shared glyph picker, color, pin size, label style); then More (review, link to it, make it a note). A layer: file, position, opacity. The scene: picture (with the kit's picture picker) and size, view size and align, name for links; then measuring, travel, style and box |
| **Picture** (bottom right) | The live scene, with tools: select, point, area, path, draw, ruler, calibrate. Clicking a landmark on it selects it in the tree. Called the canvas in the code; "Picture" in the interface, so it isn't taken for Obsidian's Canvas |

Unlike Layouts' preview, the canvas is where most of the work happens: placing and
dragging landmarks, tracing areas, drawing. The panes are for exact settings.

- **Changes wait for Save.** Save carries a dot (`Save •`) while there are unsaved
  changes. Revert throws them away. Saving rewrites the block through anvil-kit's
  `processNote`, and writes note landmarks' properties.
- **Never closed by accident.** With unsaved changes, closing the editor in any way
  (Esc, a click outside the dialog, closing its window or tab) asks: Save, Discard, or
  Keep editing. A dialog asks before it closes. A tab or window can't be stopped from
  closing (Obsidian gives plugins no way to), so it asks straight after: Keep editing
  opens the editor again exactly as it was, and Save writes the changes to the note.
  Only Discard lets them go.
- **Saving checks the note first.** If the block changed in the note since the editor
  read it (typed by hand, synced from another device), Save asks before overwriting.
  With no unsaved changes, the editor simply follows the note. A block read with
  skipped parts says so in the header, and the first Save asks, since rewriting the
  block leaves them out.
- **Undo and Redo** (⌘Z, ⇧⌘Z), as in Anvil-Layouts: quick edits merge into one step.
- The block is written back as a person would write it (`src/scene/write.ts`): the
  samples' blocks come back out of the writer character for character.
- **Desktop first.** The editor is built for a mouse and a big screen.

## Mobile, windows and access

- **Desktop first, with viewing on phones and tablets.** On mobile, scenes show in
  notes with full touch: pinch to zoom, drag to pan, tap a landmark for its popup,
  switch views, step through tours and use study mode. Editing (the scene editor,
  placing and dragging landmarks, drawing, calibrating) is on desktop. Settings mark
  editing features "Desktop only". `isDesktopOnly` stays false.
- Nothing is revealed only on hover.
- Pop-out windows work: `el.doc`, `el.win`, `activeDocument`, never the globals.
- Landmarks are focusable and named for screen readers, and Tab moves between them.

## Exporting and importing scenes

A scene can be exported as one file and imported into another vault, complete. It
follows Anvil-Layouts' exports, so the suite works one way.

**An export, `<name>.scene.json`, carries:**
- the code block that defines the scene, and optionally the rest of its note;
- the picture, and every image layer;
- every drawing (the SVG files);
- custom icon art the landmarks use (pictures from `Vectors` and `Raster`);
- the custom units, time units and travel modes the scene uses;
- note landmarks, if chosen: "Include 12 landmark notes". Without them, they're left
  out and the scene shows its block landmarks only.

Files travel inside the export, base64-encoded, one entry per file however many places
name it. Each entry keeps every reference to it exactly as the block writes it, so on
import each can be pointed at wherever the file lands. The format carries a
`formatVersion`, written as the lowest number that holds what it carries, so an older
version of the plugin can still import what it understands, and refuses what it
doesn't rather than dropping parts.

Fonts aren't carried, as in Anvil-Layouts: glyph icons name their font family, and a
missing font is drawn in a fallback. The import says which fonts the scene uses that
the vault doesn't have.

**Importing:**
- Everything is decoded and checked before anything is written, so a damaged file
  changes nothing.
- The scene's note is created in a folder the user picks, and the scene's own
  pictures (its picture, picture layers, frames and overlays) go beside it, as they're
  the user's content. Only what's part of the plugin goes into the Anvil folder:
  drawings to `Drawings`, icon art to `Vectors` (SVG) or `Raster` (the rest).
- **Nothing is overwritten.** A file already in the vault with identical bytes is
  reused. One with the same name but different bytes is saved under a new name, and
  the block's references are rewritten to match.
- Note landmarks are created beside the scene's note, with `anv-landmark-on` pointing at
  the new scene, never at a same-named note already in the vault.
- Units and travel modes are added as a units import would add them.
- A summary at the end says what was added, what was reused, and what was renamed.

**Also:** "Export scene" and "Import scene" are commands, and the scene's menu offers
export. An exported file can be shared on its own: everything the scene needs is inside.

## Data

- The block is versioned only if its format ever has to break: an absent `format:`
  means 1.
- Settings carry `dataVersion` with `migrateData`, and follow other devices
  (`onExternalSettingsChange`), as across the suite.
- Pictures, drawings and notes are ordinary vault files, so Sync, Vault backup and Git
  carry everything.

## Build order

1. **Block format, parser and validator**, with tests. This document, made executable.
   *Done: `src/scene/`.*
2. **Viewer**: zoom, pan, fit, the coordinate readout, in a note and in its own tab;
   touch viewing on mobile. *Built: `src/view/`; tried in Obsidian 1.16.1 alongside Tools and Layouts.
   `viewer.ts` holds the stage, camera, layers and marks; each other job is a part with
   its own state in `viewer-*.ts` (toolbar, overlays, compare, fog, measure, sketch,
   popup, input).*
3. **Scene editor shell**: the four panes, Save and Revert, the close confirmation.
   Every step after this adds its part to the editor and to the view in a note.
   *Built: `src/editor/` (`editor.ts` the panes, draft, undo and saving; `editor-tree.ts`
   the tree; `editor-*-fields.ts` the Selected pane; `editor-drawing.ts` drawing). Opens from the scene's toolbar (pencil) or **Edit scene**,
   as a dialog, a window or a tab (a setting). The tree lists the picture, layers
   (show / hide, lock, move, delete) and landmarks by layer (delete); Selected edits the
   scene's picture, size and height, a layer's name, file, opacity, hidden and locked,
   and a landmark's label, aliases, link, icon (typed, or chosen in the glyph picker since step 13) and layer. The
   canvas shows the picture; landmarks and tools arrive with step 4.*
4. **Block landmarks**: points with label, link and Lucide icon; add, drag, delete;
   popups. *Built: `src/view/marks.ts` and `landmarks.ts`. Points are drawn as pins
   at a constant screen size, with Lucide, emoji and picture icons (font glyphs show
   their character, chosen in the glyph picker since step 13); a missing icon is a faded
   pin. Landmarks on hidden layers aren't drawn. Viewing, a click, tap or Enter opens
   the popup (label, other names, link). In the editor: Select and Add a point tools,
   drag to move (not on a locked layer), arrows nudge, Delete deletes, all undoable.*
5. **Note landmarks**: properties, dragging writes them, Make it a note. *Built:
   `src/scene/note-landmark.ts` reads and writes the properties, `src/view/note-index.ts`
   keeps which notes are on which scene from the metadata cache: every note once, then
   only the note that changed, was renamed or deleted, and the notes naming a scene note
   that came, went or moved (`src/view/note-table.ts` holds them note by note). A note is on the first
   scene in the note `anv-landmark-on` names. Its label is the note's name unless
   `anv-landmark-label` says otherwise; its other names are its `aliases`. Its popup shows
   the note (the Anvil-Layouts card comes later). In the editor, notes are listed with
   the block landmarks; moving one, or changing its icon, layer, label or aliases,
   writes its properties on Save; **Take it off the scene** removes its landmark-
   properties and leaves the note; **Make it a note** creates the note beside the
   scene's note on Save. Notes that name a scene but can't be placed are listed in the
   tree, with why. Undo covers notes too.*
6. **Areas and paths.** *Built: drawn in an SVG the picture's size under the marks
   (`src/view/shapes.ts` for the geometry), lines the same width at any zoom. An area
   is any outline of three or more points, not only a rectangle; a path, two or more.
   The label (and the icon, if it has one) sits in an area's middle, kept inside an
   outline bent round like an L or a C, or halfway along a path. Smaller areas are
   drawn over bigger ones, so an area inside another can still be clicked. Pointing at
   one, focusing it, or its popup being open lights up its outline and label together.
   In the editor: **Add an area** and **Add a path** trace point by point (click the
   first corner, double-click or Enter to finish; Backspace takes back a point, Esc
   stops). A selected area or path shows handles: drag a point, drag a side's middle to
   add one, Alt-click a point to take it out, and drag the shape itself to move it
   (before it's selected, a press on it pans, so big areas don't get in the way).
   Arrow keys nudge the whole shape. Note landmarks' areas and paths edit the same way.
   Colors per landmark came with the look settings in step 10.*
7. **Calibrating, units and measuring**: ruler, path, area and radius; custom units.
   *Built: `src/measure/units.ts` (built-in units through the meter, the user's own
   from settings, families that convert within themselves) and `measure.ts` (a scene's
   ruler, figures, number formatting). The scene toolbar's **Measure** button measures
   a straight line, a path (each leg and the total while tracing), an area (area and
   perimeter) or a radius (and the circle's area), in viewing and in the editor; a
   panel shows the figures, switches the unit on the spot, copies them, and clears.
   Esc clears, then stops. Path and area landmarks show their figures in their popup
   and the editor's Place. In the editor, the scene's **Scale** is typed or
   **Calibrated** from a line drawn along something known, kept as `calibrated:` and
   shown dotted while the scene is selected; **Show in** picks the unit. Settings has
   decimal places and the user's own units. A scale in a unit the vault doesn't know
   still measures, in that unit as written, and says it can't convert. Not yet: Keep
   (a measurement into a landmark), several rings, grid rules (step 16) and layers'
   own scales (step 10).*
8. **Travel time**: travel modes, custom time units, times on paths; exporting and
   importing units and modes. *Built: `src/measure/travel.ts` reads speeds as people
   write them (3 mph, 30 mi per day, 10 km/h, 5 knots, 2 hexes per watch) and writes
   times in at most two units, the largest first (2 days 3 h), in the user's own
   unit when a speed is per one (3 watches 1 h). A mode's hours a day make a day of
   travel that long. Settings start with On foot, Horse and Riverboat, so the map
   sample works at once, and add and change modes and units of time. A scene's
   `travel:` lists its modes, each with a speed of its own if it needs one
   (`"Horse: 20 mi per day"`), chosen in the editor's scene settings. Times show
   under a measured line or path, in a path landmark's popup and in the editor's
   Place; a mode that can't be worked out says why. `src/measure/exchange.ts` exports
   chosen sections to `<name>.units.json` in Exports and imports one: new is added,
   the same skipped, and each that differs under the same name is the user's choice
   (keep mine, take the file's, keep both).*
9. **Study mode**: reveal, where is it, what is it. *Built: `src/study/study.ts` picks
   what's asked (labeled landmarks shown, in the whole scene, a view or a layer),
   checks answers (case, accents and punctuation ignored; other names count), offers
   four choices and runs a session; `src/study/study-panel.ts` is the panel over the
   picture, opened from the toolbar's Study button or the scene sidebar. Labels hide
   and areas become covers; "Leave the others showing" hides only the one asked. Each
   answer shows right or wrong, then a score and "Go again on the missed". Reveal asks
   "did you know it?" after each check, and can finish early. Not yet: window blocks
   opening into study mode (`study: where`), waiting on windows in step 10.*
10. **Layers and views**: image layers, show and hide, opacity, named views; windows
    onto another scene. *Windows built (0.7.0): `src/window.ts` finds the note
    `show:` names (`linkPath`, by link from the window's note) and its first scene,
    with its note landmarks when that's the note's first scene block; shows it
    through the window's view (`windowScene`, a copy); starts at its `zoom`, centered
    on its `focus` (`findFocus`: id, then label or another name, the scene's before
    its notes'), which is ringed (`is-focus`) and stays ringed; and opens study mode
    for `study:`. The view stops at the picture's edges, so a focus near one sits off
    center. It redraws, keeping where it looked, when the scene's note changes,
    moves or goes, or its note landmarks change; what it can't do (no note, no scene,
    no such view or landmark) it says. Toolbar buttons open and edit the scene
    shown. The same code is `render` in the API, for Anvil-Layouts' scene block.* A **frame** layer: a picture with see-through parts (an old
    map's border, a photo mount) drawn over everything, sized to the picture.
    *Frames built, then folded into picture layers (0.20.0): a frame was no different
    from a picture layer, so an image layer now takes `on-top: true` (drawn over
    areas, paths and other layers but under the pins, so landmarks stay clickable)
    and `size: picture` (stretched over the whole picture). Views choose it like any
    layer. A block's old `frame:` is still read, as an image layer on top and
    stretched that every view shows (it's added to the views, in layer order), and
    written back the new way. The box around the scene took the frame's other job:
    see **The box** under Style (the `look:` key).*
    **The box** (0.20.0): the viewer's box styled like an Anvil-Layouts block, as
    part of the look (vault's in Settings → Box, a scene's under Box in the editor):
    `border` (pixels, 0 or none for no line), `border-style`, `border-color`,
    `corner-radius`, `shadow` (none, soft, strong), `matte` (padding in the
    background), `background`, and a picture border (`border-picture`,
    `border-slice`, `border-repeat`) drawn with CSS border-image by anvil-kit's
    `pictureFrameCss`, the same code Anvil-Layouts' blocks use. Without a border
    width the picture gets an invisible 24-pixel border to be drawn in. The look
    sets `--lm-box-*` properties on `.lm-viewer`; a tab of its own keeps no corners
    or shadow. The box fits the note measuring what it adds around the picture's
    area (border, matte, toolbar strip), refit whenever the look changes.
    Then, before step 11:
    - **Grid layers**: see Layers. *Built: `src/view/grid.ts` works the lines,
      coordinates, snapping and line-up handles out; `src/view/layers.ts` draws image,
      drawing and grid layers between the picture and the shapes; presets in
      `src/grid-presets.ts`, their fields shared by the editor, the sidebar and the
      preset dialog in `src/grid-fields.ts`.* Its grid rules for measuring stay in
      step 16.
    - **The scene sidebar**: a panel in Obsidian's right sidebar that follows the
      scene in the focused note, as Outline follows its note: layers (order, show and
      hide, opacity, lock) and the view switcher, the grid, the measuring tools and
      unit, and a searchable list of landmarks that centers the scene on one and opens
      its popup. It works on mobile as a drawer, where there's no editor. Built as
      sections in a panel, with the section contract in anvil-kit, so
      it can become a sidebar for the whole suite later: one Anvil panel whose
      sections come from the plugins installed (a Layouts card's controls, a scene's,
      Anvil-Tools' hidden properties), changing with the focused note. *Built:
      `src/sidebar/`, opened with the "Show scene in sidebar" command. Sections: Landmarks
      first (the search, then the list, then a review's count), View (views, the
      default view), Layers (show and hide, order, top layer first as in the editor,
      grid and opacity settings, add a grid), Measure, Study and Tours (each with its
      stops, and how many aren't found; a row takes the tour). Undo sits in the
      panel's header, with Open in its own tab and Edit scene. Its changes are written to the
      note (see Open questions). Since kit 1.9.0 it's the Scene section of the Anvil
      sidebar, the panel the suite shares (anvil-kit's docs/SIDEBAR.md): a
      `ScenePanel` component per panel, which follows the scene in front itself and
      says whether it has one; the old `anvil-landmarks-sidebar` view stays
      registered for a release, turning itself into the Anvil sidebar.*
    - **Overlays**: small pictures of the user's own (raster or vector: a compass
      rose, a legend, a logo, anything), fixed to the view rather than the picture,
      dragged into place, and shown or hidden. Plus one built in: a scale bar from
      the scene's scale or calibration (step 7), shown or hidden. *Built:
      `overlays:` in the block, each a picture (`image:`) or the scale bar
      (`scale-bar: true`), kept from a corner (`at: top right`, or `bottom left 12,
      40` for how far in), with a `width` on screen and `hidden`. `src/overlays.ts`
      reads places, works out the corner a dropped overlay keeps its place from,
      and picks the scale bar's round length (1, 2 or 5 of a power of ten) for the
      zoom. In the editor they're listed under Overlays, set in their own fields,
      and dragged on the canvas; elsewhere clicks go through them to the picture.
      The scene sidebar shows and hides them. Views choose overlays (0.7.0): a view
      written the long way, `GM: { layers: [...], overlays: [...] }`, shows the
      overlays it names and hides the rest (`showView`); one written the short way
      leaves overlays as they are. Renaming or deleting an overlay in the editor
      follows into the views (`renameOverlay`, `deleteOverlay`).*
    - **Editing views** (0.8.0): `src/scene/views.ts` saves what's shown as a view
      (with its overlays when the scene has any), renames in place, deletes, switches
      a view's layers and overlays, and tells which view is shown. The editor lists
      views under Views, each with its own pane (its layers, and whether and which
      overlays it chooses); the sidebar lists them to show, set again from what's
      shown, or delete, and saves what's shown under a name.
    - **A view's own settings** (1.4.0): a view can give any setting of its layers
      (opacity, zoom range, a grid's cells and look, fog's color and soft edges) and
      overlays (place, width, turn) values of its own, written under it as
      `layer-settings:` and `overlay-settings:`, keeping only what differs from the
      scene's. `shown-view:` says which view was shown last, since two views can show
      the same layers with different settings. `src/scene/view-settings.ts` lays a
      view's settings over the scene's (`applyView`, `viewed`, used wherever a scene is
      drawn) and, after a change made while a view is shown, keeps what now differs as
      the view's own and puts the scene's back (`foldView`); `changeScene` does this for
      every change from the sidebar and the map, unless the sidebar's **Change every
      view** is on. The editor edits a view by holding the scene as the view shows it,
      with the scene's own settings beside it (`editView`, never written), and folds
      them back as it saves (`settled`). Showing, hiding, locking, adding and removing
      are always every view's.
    - **Locks** (0.8.0): a locked layer stays in place. Its picture, opacity and
      grid can't change (`lockedFields`: dimmed and inert) and it can't be deleted;
      its landmarks can't be moved, reshaped, taken off or moved to another layer;
      new landmarks don't go on it. It can still be shown, hidden, renamed and
      moved in the stack. Overlays lock too (`locked: true`): not dragged, moved,
      changed or deleted. Locked from the editor's tree and panes, and the sidebar.
    - **Style settings** (the `look:` key), as in Anvil-Layouts' editor: pin size and color, when
      labels show (always, when pointed at or selected, when clicked, never), where
      they sit around their pins (eight ways), and the hover lift
      on or off. Labels' color, background, font and size, with the fonts imported
      by Anvil-Tools offered. *Built: `src/look.ts` reads and writes a look and
      turns it into `--lm-look-*` properties and classes on each viewer;
      `src/look-fields.ts` draws its fields for Settings (the vault's look, a Style
      card) and the editor (a scene's, under Style in its settings). A scene's
      `look:` sets any of `pin` (small, medium, large), `pin-shape` (round, teardrop,
      square, diamond, triangle, triangle-down; a landmark's own `pin-shape:`, or
      `anv-landmark-pin-shape` on a note, wins), `color`, `pin-background` (a landmark's own `pin-background:`, or
      `anv-landmark-pin-background` on a note, wins), `icon-color` (drawn
      icons only, not emoji or pictures; a landmark's own `icon-color:`, or
      `anv-landmark-icon-color` on a note, wins), `labels` (always,
      pointed, clicked, never), `label-position` (top, bottom, left, right or a
      corner: `--lm-look-label-x` and `-y`, -1, 0 or 1), `lift`, `label-color`, `label-background` (a color or none),
      `label-shadow` (false for no shadow or halo), `label-font` and `label-size`; what it leaves out follows the vault's, and
      what that leaves out, the theme. A landmark's own `color:` (`anv-landmark-color`
      on a note) colors its pin and outline, and its own `size:` (small, medium,
      large; `anv-landmark-size` on a note) sizes its pin and icon, set on the mark as
      `--lm-mark-pin` and `--lm-mark-icon` over the look's. Its label's own settings
      (`label-shown`, `label-position`, `label-color`, `label-background`,
      `label-font`, `label-size`; `anv-landmark-label-…` on a note) are a `LabelLook`,
      the look's label fields, set on the mark as `--lm-mark-label-*` properties and
      `is-label-*` classes over the viewer's; the editor draws them under Label with
      the same rows, over the scene's look. An area's or path's label with no icon
      stays on its middle unless the landmark sets a position. Study mode's answers
      show their labels whatever the look says.*
    - **Shown at some zooms only**: see Landmarks. *Built: `zoom:` on landmarks and
      layers, `anv-landmark-zoom` on note landmarks, read by `readZoomRange` in
      `src/scene/values.ts`; set in the editor, and for layers in the sidebar.*
    - **More grids**: dot grids. *Built: `dots 5 mm`, a dot at each corner, bigger
      every N, snapping to the dots. Triangle grids (`triangle 1 in`: rows and two
      slants, snapping to corners and centers, no coordinates) and turned grids
      (`angle 12`, also read as `turned` or `rotated`): worked out unturned in the
      grid's own frame about its offset and drawn turned as a whole; snapping and the
      line-up handles work in that frame. The editor and sidebar have a Turned field.*
    - **Mouse buttons**: see Viewing. *Built: three settings under Viewing.*
11. **Presets and the sample vault**, one sample per use. *Samples started early:
    `examples/Anvil-Landmarks Examples/` holds five scenes (map, floor plan, garden,
    study, design review), installed from Settings like Anvil-Layouts' samples. Their
    notes describe each scene as the first release will show it; keep them in step as
    features land, since each version installs the samples tagged with it.*
12. **Bases view.** *Built: `src/bases/scene-base-view.ts`, registered as
    "Landmarks scene" when Bases is on. Options: the scene (left empty, the one most
    results are on), a label property, and whether the scene's own landmarks show too.
    Only results that are note landmarks on that scene show; a line under the view
    counts the rest. The toolbar's map-pin-plus button makes a note at the next click
    through `createFileForView`. Dragging a note's landmark rewrites its
    `anv-landmark-at` (areas and paths move whole), and an icon property can stand in for
    `anv-landmark-icon`. What to show is worked out in `src/bases/base-plan.ts`, tested on
    its own. A position
    property other than `anv-landmark-at` isn't planned: one name keeps notes readable
    everywhere.*
13. **Every icon kind**, through the glyph picker, which moved to anvil-kit in 1.2.0.
    *Built: `src/icon-pick.ts` maps an icon to the picker's tabs and back (lucide ↔
    Icon, emoji ↔ Emoji, glyph ↔ Font character, image ↔ Picture), tested on its own.
    `main.pickIcon` opens the picker on the icon's tab with it highlighted, and
    remembers the last font. A font's characters come from Anvil-Tools' `glyphsOf`;
    without it, the tab says why. The picker opens from a button beside the editor's
    Icon field (block and note landmarks alike), beside a travel mode's Icon, and from
    the command "Choose landmark icon", which writes `anv-landmark-icon`.*
14. **Drawing layers**, saved as SVG. Colors from a simple picker with the
    user's recent ones, line weight, fill and stroke; straight lines, freehand, and
    paths that close by snapping to their first point; circles, ellipses, squares,
    rectangles, triangles and hexagons, rotatable; snapping to the grid.
    *Built: `src/drawing/model.ts` (shapes, SVG in and out, hitting and moving,
    tested on its own) and `src/editor/drawing-pane.ts`. In the editor, Layers' add
    button makes a drawing, saved on Save to the Anvil folder's `Drawings` as
    "<note> - <layer>.svg". With a drawing layer selected, drawing tools join the
    canvas toolbar: pick (drag to move, Delete), lines (click points, the first again
    closes), freehand, and rectangles, ellipses, triangles and hexagons dragged out
    (Shift for even sides). The pane sets line color, width and fill for new shapes or
    the picked one, and turns a picked box shape. Undo covers drawings; the canvas
    shows the unsaved drawing as a data URL. Each shape is a `<path>` with
    `data-lm-shape`; anything else in the file is kept, under the shapes. Palette
    colors are written as their values. Box shapes snap their corners to the grid;
    lines snap each point. Recent colors: the last 8 used in drawings, kept in
    settings, show as small swatches before each drawing color (`withRecentColor`).
    Text: a click with the text tool asks for the words; it's a `<text>` with a
    `<tspan>` a line, its color the fill and an outline the stroke (`paint-order`),
    turned about its top left corner, `data-lm-shape` carrying its words, size and
    font. Its font is one of the generic families: a drawing shows as a picture, which
    can't use fonts the app loaded, and other apps open it too. A viewer draws its
    layers again when one of their files is made or changed, so a saved drawing shows
    at once.*
15. **Exporting and importing scenes.** *Built: `src/exchange/scene-package.ts`
    (the format, what a scene carries, where imports land; tested on its own) and
    `src/exchange/scene-exchange.ts` (commands **Export scene** and **Import scene**
    and their dialogs). Format 1 as planned under "Exporting and importing scenes";
    units and modes import as a units import does, keeping yours where they differ.
    A scene tab's ⋯ menu offers Export scene, beside Edit scene and Scene sidebar.*
16. **Grid rules** for measuring on the grid layer (drawn from step 10): straight,
    diagonal steps, alternating diagonals, hex steps.
    *Built: `rule:` on a grid layer (`straight`, `steps`, `alternate`; also read as
    "diagonal steps", "hex steps", "5-10-5"), set as "Measuring on it" in the grid's
    fields and carried by presets. `src/measure/grid-rules.ts` counts cells along a
    line or path, alternating diagonals over the whole path; the measure panel adds
    "On the grid: 4 squares · 20 ft" and travel times go by it. The top shown grid
    with a rule is the one measured on. Triangles measure straight.*
17. **Review status, before / after, tours.** *Tours built: `src/tour/tour.ts`
    (finding stops, editing them; tested on its own) and `src/tour/tour-panel.ts`.
    A block's `tours:` is a list of tours, each a name, an optional `zoom` (200% or
    2) and stops: a landmark's name, or `stop:` with `text:` and `zoom:` of its own.
    Stops are found as they're taken, as a window's focus is, so note landmarks
    count; one not found is passed by and named. The viewer's route button (shown
    when the scene has tours) opens the panel over the picture; each stop glides into
    view (at once with reduced motion, or with the window in the background) and is
    ringed as a focus is. Left and right arrows step, Esc ends. A window's `tour:`
    opens on one (in the contract too, since kit 1.7.0). The editor's tree has
    a Tours heading; a tour's fields set its name, zoom and stops (add from the
    scene's named landmarks, reorder, words and zoom for each). Before / after built:
    `src/compare/compare.ts` (sides, the layers each shows, the divider; tested on
    its own). A side is a view, a layer or the picture alone; a view's side has its
    own settings (applied to the scene as written, which `unviewed` in
    view-settings.ts keeps for each copy `applyView` makes); two layers compare on
    the same ground (each on, the other off, the rest as shown). The usual layers are
    the left side and a second set the right, each in a box that hides what's past
    the divider (clip-path is only partly supported, so overflow does it), kept in
    step with the camera. The toolbar's compare button (shown when there's a layer or
    a view) puts up the divider, with a handle to drag or move by keys, and a bar to
    choose and swap the sides. `compare: A | B` opens it, in a scene or a window (the
    window's own over the scene's; in the contract since kit 1.7.0, written as in a block). Review status built:
    `src/review.ts` (counts, badges, toggling; tested on its own). A landmark's
    `status:` (open or resolved; todo, done, fixed and the like read as one of them)
    and `number:`, or `anv-landmark-status` and `anv-landmark-number` on a note. Pins show
    the number in a badge (a check when resolved without one); resolved ones fade.
    The popup's Resolve / Reopen writes back: a note's property through
    processFrontMatter, a block's landmark through the vault, found by its place in
    the list while its shape and label still match. The sidebar counts them, hides
    the resolved ones (per scene, in every viewer of it) and searches number and
    status. The editor sets both in the landmark's Review row.*
18. **Canvas export.** *Built: `src/exchange/canvas.ts` (the canvas made from a
    scene, plain and tested on its own) and `src/exchange/canvas-export.ts` (finding
    and measuring the files, and the dialog). The picture and the image, frame and
    drawing layers shown are groups with their image behind, at their size on the
    picture (a layer without one is measured, at its own scale). Areas are groups
    round their outlines, colored by their color or review status; a card goes in
    one only when it has more to say (a link, a review, a note). Points get a card
    at their place, paths halfway along: text for block landmarks (name, review
    line, link) and the note for note landmarks. Tours are arrows between the stops
    found, in a color for each, the first named for the tour. Landmarks on hidden
    layers are left out. "Export scene to Canvas" and the scene tab's ⋯ menu open
    it; the canvas can open when it's written.*
19. Later: fog, terrain costs for travel, tiling for huge pictures, import from
    Canvas. *Terrain costs built: `src/measure/terrain.ts` (tested on its own: costs,
    regions from area and path landmarks, a route split exactly where it crosses an
    area's edge or a road's sides and ends, the smallest area or any road winning,
    and a mode's cost or what blocks it), `src/terrain-modal.ts` (Settings), the
    editor's Terrain and Road width fields, and travel times taking the split. The
    Ashen Reach has a forest, a swamp and a road. Fog built: `src/fog/fog.ts` (the model, tested on its own: cleared
    areas by name, strokes, what's under fog, the strokes file), `fog-draw.ts` (a
    sheet of its color with a mask: white everywhere, the cleared areas and clear
    strokes black, cover strokes white again, in order), `fog-panel.ts` and
    `fog-files.ts` (writing the block and the file). A fog layer is `fog: true`, then
    the strokes file's path once something's brushed (made in Drawings, named after
    the note), with `cleared:` and an optional `color:`. Areas clear first, then
    strokes in order, so a cover stroke puts fog back over a cleared room. Landmarks
    whose pin (an area's middle, a path's halfway point) is under a shown fog layer
    are hidden; while the panel is open the fog and they show at half strength. Fog
    is cleared in the scene's own tab, which keeps its camera when the note is
    written; the panel's state and Undo are kept by scene, so it opens again on the
    redrawn tab. In a note, the fog button opens the tab with the panel open. Strokes
    are drawn into the mask as they're brushed, and the file is written when each
    ends, one write after another. The editor shows fog at half strength and never
    hides landmarks; it sets the color and the cleared list. Scene exports carry the
    strokes file as a drawing. The Ashen Reach sample has fog in its Player view.
    Soft edges (`soft: 24`, picture pixels; `true` for 24) blur the masked sheet
    with an SVG filter; the sheet and mask reach three blurs past the picture so
    its own edges don't fade.*
    *Performance, checked before listing with 2,100 landmarks and a hex grid on a
    12000 x 8000 JPEG: the zoom-range pass looked up each landmark's elements with a
    search of its own (1.3 s per zoom and per redraw), now one pass (4 ms); and the
    pan position, inherited by every pin, made each pan step restyle all of them
    (430 ms), now registered with `@property` as not inherited (2 ms). A zoom step
    restyles every pin (each is scaled back to its own size): 100 ms at that count,
    about 10 ms at a couple of hundred. Tiling can wait until a picture is too big
    to decode at all, which is likelier on phones.*

Steps 1–5 make a useful plugin. Steps 6–12 are what make it Landmarks.

## Open questions

- *Answered (1.2.0):* a note in several scenes takes lists in `anv-landmark-on` and
  `anv-landmark-at` (or `anv-landmark-area`, `anv-landmark-path`) matched by order; a single
  value works as before. Its other anv-landmark- properties are shared by all its scenes.
  Taking it off one scene removes that scene's entries, and back to one scene the
  lists become single values again.
- *Answered (1.2.0):* a scene block can have an `id`, named after a # in links:
  `show: "[[Saltmarsh#harbor]]"`, `anv-landmark-on: "[[Saltmarsh#harbor]]"`. A link
  without a # means the note's first scene. The id is set in the scene editor's "Name
  for links".
- *Answered (1.2.0):* a link to a landmark is `obsidian://anvil-landmarks?…`, copied
  from its popup or the scene editor. It opens the scene in its own tab, zoomed in on
  the landmark and ringed, from any note or outside Obsidian. Block landmarks are named
  by their `id`, written from their label the first time a link is copied; note
  landmarks by their note's path; a scene past its note's first by its id, likewise
  written (`scene-2`) when it has none.
- *Answered:* changes from the scene sidebar are written to the note, each read fresh
  and written back as a small edit, with a default view to go back to and undo for
  the last few. A block with parts that can't be read is left alone. Grids: flat or
  pointy hexes are a choice; lining up with a printed grid by dragging two handles;
  snapping is a toggle in the editor.
- *Answered:* the default grid rule is straight; a preset carries its own rule.
- *Answered:* no spaced repetition for study mode for now. If it comes, results would
  be recorded on note landmarks (last right, next due) so Bases can list what's due.

## Prior art

Named so the README can say how Landmarks differs. They weren't studied for this
design.

- **Zoom Map**: images with zoom and markers.
- **Obsidian Leaflet**: interactive maps in code blocks.
- **Map View**: real-world maps from note locations.

The difference to aim for: landmarks that are notes (and so work with Bases, search and
Layouts), uses well beyond maps, and the Anvil suite's look and shared parts.
