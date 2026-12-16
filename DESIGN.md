# Anvil-Landmarks — Design

Status: first draft, 2026-12-15. Nothing is built yet. Everything here is open to
change until the first release.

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
| Stories and comics | Page or character art | Inks / colours / notes | Panels, items, lore |
| Tours and teaching | A painting, a building, a slide | Highlights per stop | Stops, visited in order |

So the core abstraction is **a picture, a stack of layers, and landmarks that point to
notes.** No feature is "for maps": a grid helps a floor plan and a sewing pattern as
much as a dungeon.

## Words

The interface avoids map words, so no use feels secondary.

- **Picture**: the base image a code block shows. "Picture" is the suite's word (see
  Anvil-Layouts' "Pictures in exports").
- **Layer**: one thing stacked on the picture: another image, a drawing, or a group of
  landmarks. Layers can be shown, hidden, locked and faded.
- **Landmark**: a marked place on the picture. It has a **shape**:
  - **point**: a pin, shown with an icon
  - **area**: a rectangle or traced outline, such as a room, a face or a country
  - **path**: a line through points, such as a route, a wire or an arrow
- **Block landmark**: stored in the code block. Quick to add, private to the picture.
- **Note landmark**: a note whose properties place it on a picture.
- **View**: a named set of visible layers ("Player", "GM", "Before", "After").

## Where a picture lives

A code block in a note, language `anvil-landmarks`, written in YAML like an
`anvil-layouts` block:

````markdown
```anvil-landmarks
picture: Saltmarsh.webp
size: 4096 x 3072
scale: 70 px = 5 ft
grid: square 70
layers:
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
  Player: [Patrols]
  GM: [GM notes, Patrols]
```
````

- **Files resolve like links**: by name, or by path when names repeat. A file can be
  anywhere in the vault. The Anvil folder is where new files go and where pickers open
  (see Working with the suite).
- **People never have to type the block.** Every change (dragging a landmark, adding a
  layer, drawing) rewrites it through the editor with anvil-kit's `processNote`, so
  unsaved typing survives and Obsidian's undo works. The block stays readable and
  fixable by hand.
- **The note around it is the picture's home.** It can hold a description, and other
  notes link to it or embed it like any note.
- **A window onto another picture**: a block that names another note's picture shows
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
- **Scale** is optional: `70 px = 5 ft`, `100 px = 1 mile`, `412 px = 10 µm`. With a
  scale, a measure tool gives real distances and areas. This matters as much to a floor
  plan or a micrograph as to a map.
- **Grid** is optional: square or hex, with a size and an offset.
- **Image layers** have their own position and size in picture pixels, so a small inset
  (a building's interior, a zoomed photo) can sit exactly where it belongs.

## Landmarks: in the block, or notes

Both look and work the same on screen.

**Block landmarks** are for quick marks: a label, an icon, maybe a link. They're stored
in the block's `landmarks:` list.

**Note landmarks** are notes that place themselves on a picture through properties:

```yaml
landmark-on: "[[Saltmarsh]]"
landmark-at: [1240, 860]
landmark-icon: lucide:anchor
```

- An area uses `landmark-area` with its points, and a path uses `landmark-path`.
- Dragging a note landmark updates its properties with `processFrontMatter`.
- **Make it a note**: a command turns a block landmark into a new note landmark, moving
  its label, icon and link across.
- Because they're properties, the rest of Obsidian sees them: Bases tables, search,
  the graph, and other plugins.

Block landmarks keep small pictures self-contained. Note landmarks are what make the
plugin more than a viewer.

## Presets: start from what it's for

**New picture…** asks what the picture is for, and sets sensible defaults. The choice
isn't stored as a "type" and nothing is locked: everything stays adjustable.

| Preset | Starts with |
|---|---|
| Map | Grid off, a scale prompt, point landmarks, Player / GM views |
| Floor plan | Scale prompt (px = ft or m), area landmarks for rooms, measure tool |
| Diagram | Area and point landmarks, a Labels layer, study mode offered |
| Photo | Area landmarks for faces, each offered as a person note |
| Review | Numbered point landmarks with an open / resolved status |
| Blank | Nothing set |

Each preset has a sample in the sample vault, so the README can show a gallery of
uses rather than one map.

## Features that serve the uses

These grow out of the same model; none needs a separate engine.

- **Study mode**: landmark labels are hidden. Tap one to reveal it, or let it quiz you
  ("Where is the mitral valve?"). Works on anatomy, geography, circuits and languages.
- **Review**: landmarks carry a status (open / resolved) and a number. As note
  landmarks, Bases gives a list of open comments for free.
- **Before / after**: drag a divider across two layers (a restoration, a renovation, a
  map's history, design version 1 against version 2).
- **Tour**: step through landmarks in order with Next and Back, zooming to each, with
  its note or label alongside. For a museum walk, a building's safety points, a
  story's journey, or teaching a diagram.
- **Measure**: distances, path lengths and areas, in the picture's scale.
- **Reveal**, possibly named Frontier: hide parts of a picture and uncover them as you
  go, for exploration in games or step-by-step teaching. Later, not first.

## Layers

- **Image layers**: another picture placed over the base, with opacity, such as
  another floor or a historic overlay.
- **Drawing layers**: lines, shapes, arrows and text, saved as an SVG file.
- **Landmark groups**: landmarks can belong to a layer, so they hide with it.
- **Views**: named sets of visible layers, switched from a menu. A window block can
  pick a view, so a player's note never shows the GM layer.

## Drawing

Tools: freehand, line and path, rectangle, ellipse, polygon, arrow, text, and erase.

- **Saved as SVG files**, not in the block: notes stay small, drawings open in other
  apps, and one drawing can be reused on several pictures. New drawings go in a new
  Anvil subfolder, `Drawings`.
- Shapes Landmarks draws carry `data-lm-*` attributes, so it can edit them again. A
  drawing changed in another app still shows. Landmarks edits what it recognises and
  leaves the rest alone.
- Colours and strokes are the user's content, so they're stored in the file, not taken
  from the theme (see SUITE.md: tokens style the interface, never the user's content).

## Viewing

- Zoom with the wheel, trackpad or pinch. Pan by dragging. Fit, 100% and zoom-to-
  landmark commands. Keyboard: arrows pan, `+` and `-` zoom, Tab moves between landmarks.
- **In a note**, the picture shows at a set height, which can be changed. **In its own
  tab**, view type `anvil-landmarks-picture`, it fills the pane for editing.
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
  SVG folders, emoji with skin tones) becomes landmark icons. Under SUITE.md's rule
  that "shared interface lives in anvil-kit", the picker moves into `anvil-kit/src/ui/`
  and both plugins use it, as the font picker did. Icon values: `lucide:<id>`,
  `glyph:<family>:<character>`, `svg:<path>`, `emoji:<character>`. Fonts come from
  `AnvilToolsApi.fonts()`.
- **The Anvil folder.** Landmarks follows Anvil-Tools' folder setting, with the
  standard checkbox. Pictures it imports go in `Images`, icon art is read from
  `Vectors`, drawings go in the new `Drawings`, and Canvas exports go in `Exports`.
- **Anvil-Layouts.** Popups draw a note landmark's note with its layout
  (`AnvilLayoutsApi.render`). Later, Layouts could gain a block that shows a Landmarks
  window, through Landmarks' own contract.
- **Contract** (`anvil-kit/src/contracts/landmarks.ts`), version 1, kept small:
  - `pictures()`: every note holding a picture
  - `landmarksOn(note)`
  - `render(el, spec, sourcePath, owner)`, which draws a window
  - `reveal(landmark)`, which opens the picture zoomed to a landmark
  - `onLandmarksChanged(callback, owner)`
- **Names**: plugin id `anvil-landmarks`, root class `.anvil-landmarks`, class prefix
  `lm-` (to be claimed in SUITE.md), private variables `--lm-*`, code block
  `anvil-landmarks`.

## Obsidian Bases

Bases (Obsidian 1.10+) lets a plugin add its own views (`registerBasesView`), with
options for picking a note and properties.

- **A Landmarks view for any base**: the base's results, shown as landmarks on a
  picture. The options are the picture's note, the position property (default
  `landmark-at`), and optionally icon and label properties. The base's filters decide
  what shows: unvisited places, plants due for water, open review comments, every
  photo Grandma is in.
- **Click to add**: clicking an empty spot creates a note through `createFileForView`,
  with `landmark-on` and `landmark-at` already filled in.
- **Dragging** a landmark in the view updates the note's properties.
- **The other way round needs nothing new**: note landmarks are ordinary properties, so
  a table or cards view of them works in Bases already.

## Obsidian Canvas

Canvas positions are pixels too, so pictures line up with it one to one.

- **Export to Canvas**: the picture becomes an image node at its full size. Each point
  landmark becomes a text node (block landmarks) or a file node (note landmarks) at its
  position, and each area becomes a group. Good for planning around a picture:
  connecting landmarks, adding notes in the margins. The file goes in `Exports`.
- **Pictures in canvases**: a canvas note node holding a Landmarks block should show the
  live picture. To be tested early: embeds in canvases behave a little differently.
- **Import from Canvas**, later: a canvas laid out over an image becomes a landmark
  layer.

## Mobile, windows and access

- Touch first-class: pinch, pan, tap a landmark, long-press to add one. Nothing is
  revealed only on hover. `isDesktopOnly` is false. Anything that can't work on
  mobile says "Desktop only" in settings.
- Pop-out windows work: `el.doc`, `el.win`, `activeDocument`, never the globals.
- Landmarks are focusable and named for screen readers, and Tab moves between them.

## Data

- The block is versioned only if its format ever has to break: an absent `format:`
  means 1.
- Settings carry `dataVersion` with `migrateData`, and follow other devices
  (`onExternalSettingsChange`), as across the suite.
- Pictures, drawings and notes are ordinary vault files, so Sync, Vault backup and Git
  carry everything.

## Build order

1. **Block format, parser and validator**, with tests. This document, made executable.
2. **Viewer**: zoom, pan, fit, the coordinate readout, in a note and in its own tab.
3. **Block landmarks**: points with label, link and Lucide icon; add, drag, delete;
   popups.
4. **Note landmarks**: properties, dragging writes them, Make it a note.
5. **Areas and paths.**
6. **Layers and views**: image layers, show and hide, opacity, named views; windows
   onto another picture.
7. **Presets and the sample vault**, one sample per use.
8. **Bases view.**
9. **Glyph picker in anvil-kit**: every icon kind.
10. **Drawing layers**, saved as SVG.
11. **Scale, grid and measure.**
12. **Study mode, review status, before / after, tours.**
13. **Canvas export.**
14. Later: reveal, tiling for huge pictures, import from Canvas.

Steps 1–4 make a useful plugin. Steps 5–8 are what make it Landmarks.

## Open questions

- **Property names**: fixed `landmark-*` names, or chosen in settings? Fixed is
  simpler and lets Bases filters be shared. Settings would avoid clashes.
- **A note on several pictures** (a person in many photos): a list in `landmark-on`
  with matching positions, or one property per picture?
- **Several pictures in one note**: give blocks an `id` so `[[Note#id]]` can name one?
- **Stable ids for block landmarks**, so a link can point to one?
- **Study mode**: part of Landmarks, or its own small plugin that uses Landmarks'
  contract?
- **Word for the whole thing in the interface**: "picture" is plain. Would "board" or
  "scene" read better in commands ("New picture…")?

## Prior art

Named so the README can say how Landmarks differs. They weren't studied for this
design.

- **Zoom Map**: images with zoom and markers.
- **Obsidian Leaflet**: interactive maps in code blocks.
- **Map View**: real-world maps from note locations.

The difference to aim for: landmarks that are notes (and so work with Bases, search and
Layouts), uses well beyond maps, and the Anvil suite's look and shared parts.
