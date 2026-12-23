# Anvil-Landmarks reference

This is the detailed reference: block syntax, every key, and developer notes. The user
manual is the [README](../README.md).

Turn any picture into a scene you can explore: zoom and pan it, layer pictures and
drawings over it, and mark places on it, called landmarks, that link to notes. For
maps, floor plans, diagrams, photos, design reviews, study and more. Part of the
Anvil suite for Obsidian.

**Install:** from Obsidian's Community plugins (search for "Anvil-Landmarks"). To try
a version before it reaches the list, add `Aventhar/anvil-landmarks` with
[BRAT](https://github.com/TfTHacker/obsidian42-brat).

![The Ashen Reach in its gilded frame: a route measured from Port Halloway along the coast road to Ashbury, through the Thornwood and Greyford into Cinder Marsh, with its length, the terrain it crosses, the time for each way of traveling (the horse can't cross the swamp) and the arrival dates in the Reach's own calendar](measuring-travel.jpg)

*A map from the samples, measured. The panel gives the route's length, the terrain it
crosses, how long each way of traveling takes and the day each arrives; the horse can't
cross the marsh.*

<table>
<tr>
<td width="33%"><img src="note-popup.jpg" alt="The plan of Hollow Keep on a dot grid, with the Granary's popup open: its area and perimeter in feet, and its note"></td>
<td width="33%"><img src="scene-editor.jpg" alt="The scene editor: scene settings on the left, the map on its canvas on the right"></td>
<td width="33%"><img src="before-after.jpg" alt="Port Halloway before and after the Ashen Fire, either side of a divider: the timber town on the left, the brick town rebuilt on straight streets on the right, with the Harbor Hall's numbered orders pinned over both, the resolved ones faded"></td>
</tr>
<tr>
<td>A castle plan. A room that has a note of its own shows that note when clicked,
with its area measured in feet.</td>
<td>The scene editor. Settings on the left; place, draw and drag landmarks on the
canvas.</td>
<td>Before and after. Two plans of a town either side of a divider, with numbered
orders pinned where they apply.</td>
</tr>
</table>

## Getting started

1. **See it working.** Settings → Anvil-Landmarks → **Sample scenes** installs five
   finished scenes, with their notes: a campaign map and a sea chart, a castle plan, a
   town before and after, and a star chart to study (see [Samples](#samples)).
2. **Make a scene.** Put a picture in your vault, then write a block in any note:

   ````markdown
   ```anvil-landmarks
   picture: My map.png
   ```
   ````

   (Or run **Insert scene** and choose the picture: it writes the block at the cursor.)
   That's a scene: zoom with the toolbar (or Ctrl or ⌘ and the wheel) and drag to
   pan. **Open scene in its own tab** gives it the whole pane.
3. **Mark it up.** On desktop, the toolbar's pencil (or the command **Edit scene**)
   opens the scene editor: add landmarks (points, areas and paths), layers, grids,
   views and tours there, and **Save** writes them into the block. Or write them in
   the block yourself: everything the editor makes is plain text you can read.
4. **Use it.** The toolbar measures, quizzes you on the landmarks, takes tours,
   compares two views and clears fog; **Show scene in sidebar** puts the scene's views,
   layers and landmarks beside it.

On phones and tablets, scenes are for viewing and using: zoom, pan, popups, views,
measuring, study mode, tours, before / after and fog all work by touch. The scene
editor and drawing are desktop only.

## Features

### Seeing a scene

- **Viewing**: a scene in a note, or in a tab of its own, with zoom, pan and the
  pointer's position in picture pixels. In a note, a scene takes its picture's
  shape, as large as the note allows, and follows the note as it's resized. Or set
  its box: `view-size: 800 x 500` keeps that shape, shrinking for a narrower
  note; `100% x 500` is the note's width, 500 tall. `align: left` (or `right`,
  `center` the default) places a box narrower than the note. Touch zoom and pan on
  mobile. Panning stops
  at the picture's edges. The toolbar sits over the picture, or in a strip above or
  below it, outside the scene's box (Settings → **Toolbar**). Settings also choose whether the wheel zooms a
  scene in a note without Ctrl or ⌘, and what the middle and right buttons do (pan,
  fit the picture, or nothing).
- **Landmarks** marked on the picture with an icon and a label, the same size at any
  zoom. Icons can be one of Obsidian's (`lucide:anchor`), an emoji, a character from
  a font you've imported with Anvil-Tools, or your own picture
  (`image:Icons/tower.png`: SVG, PNG, JPEG, GIF, WebP, AVIF or BMP). Type one, or
  choose it in the glyph picker: the smiley button beside the editor's Icon field, a
  travel mode's Icon, or the command **Choose landmark icon** on a note
  landmark. Click or
  tap one, or press Enter on it, for its popup: its name, other names, and its link
  to a note or a web page.
- **Areas and paths**: an area is any outline (a room, a country, a face), a path a
  line through points (a route, a wire). Pointing at one lights it up, and its label
  sits in its middle or halfway along.
- **Look**: pin size, shape (round, a map pin's teardrop with its tip on the spot,
  square, diamond, or a triangle pointing up or down: `pin-shape:`), color and
  background, icon color, when labels show (always,
  when pointed at, when clicked, or never), where labels sit (below the pin, or any
  side or corner), the lift when pointed at, and labels' color, background, shadow
  (`label-shadow: false` for none), font and size, with the fonts
  from Anvil-Tools' Import fonts tool offered. Set for every scene in Settings,
  changed for one scene in the editor (`look:` in its block, such as
  `label-position: top-right`), and any landmark can have its own: a color and pin
  size (`color:` and `size:` small, medium or large), a pin shape (`pin-shape:`), a pin background and icon color (`pin-background:`, `icon-color:`), and its label's own settings
  under Label in the editor (`label-shown`, `label-position`, `label-color`,
  `label-background`, `label-font`, `label-size`). On a note, each is the same name
  with `anv-landmark-` in front: `anv-landmark-color`, `anv-landmark-label-position` and so on.
- **The box**: the box a scene shows in, styled like a block in Anvil-Layouts: its
  border (width, style and color), corner radius, a shadow, a matte between the border
  and the picture, and the background. The border can be a picture of your own (an
  ornate frame, a photo mount, a torn edge) cut into corners and edges, the corners
  kept as they are and the edges stretched or repeated. Set for every scene in
  Settings → Box, changed for one scene under Box in the editor (`border:`,
  `matte:`, `border-picture:` and the rest in its `look:`). Windows show it too.

  ![The campaign map in a note, hung in a gilt picture frame with a parchment matte and a shadow](framed-box.jpg)
- **Your colors**: every color field (the look, a landmark's, a grid's) offers the
  named colors you keep, the same palette every Anvil plugin shares, kept in
  `Palettes/palette.json` in the Anvil folder. Picking one links the field to it:
  change the color in Settings → Colors, here or in Anvil-Layouts, and every scene
  using it follows. A scene writes it as `var(--anvil-color-ink, #2a2118)`, the
  color itself to fall back on, so a scene copied to another vault keeps its colors.
  Deleting a color keeps every look: scenes fall back to the color as it was.
- **Shown at some zooms only**: a landmark or a layer can show only from one zoom to
  another (`zoom: 150% to 400%`, `from 150%`, `up to 80%`), so street names come in
  as you zoom in and region names go away.

### Making and changing scenes

- **The scene editor** (desktop): the scene's picture, layers and landmarks, their
  settings, Save and Revert, Undo and Redo. As a dialog, a window or a tab. On its
  canvas, click a landmark to select it, drag it to move it (arrow keys nudge it),
  Delete removes it, and **Add a point** places a new one where you click. **Add an
  area** and **Add a path** trace new ones point by point; a selected area or path has
  handles to drag its points, add more, or Alt-click one away. Note
  landmarks move and change the same way, written to their properties on Save, and
  **Create note** turns a block landmark into a note of its own.
- **Drawing layers** (desktop, in the editor): add a drawing from the Layers heading,
  then draw on it with lines (click point by point; click the first again to close),
  freehand, rectangles, ellipses, triangles and hexagons (Shift for even sides), and
  text (click where it starts, then type; it can have an outline so it reads on a busy
  picture). Set the line color, width and fill, with the colors you used last a click
  away; pick a shape to move it, turn it or delete it. Text uses the kinds of font
  every device has (sans-serif, serif, monospace, handwriting), because a drawing is a
  picture file other apps open too. Drawings are saved as SVG files in the Anvil folder's Drawings, so other apps can
  open them, and what they add is kept.
- **Layers**: pictures and drawings laid over the picture, and **grids**, square,
  hex (flat or pointy), triangle or dots, as many as a scene needs, each turned to any
  angle to match one printed at a slant (`square 5 ft angle 12`). Hexes and triangles
  can be drawn as a dot at each corner, not lines (`hex 6 mi flat dots`, `triangle 5 mm
  dots` for isometric dot paper); squares as dots are dot paper (`dots 5 mm`). A grid's size is in pixels or in a
  length that follows the scale (`5 ft`, `6 mi`), with its color, line width,
  heavier lines (or bigger dots) every few cells, and coordinates (A1, or 0101 for hexes). In the
  editor, drag two handles to line a grid up with one printed in the picture, and
  turn on the magnet to snap points to it. A grid can set how distance is measured on
  it (straight, in steps with diagonals counting one, alternating diagonals one and
  two, or hex by hex), and measurements then count its cells. Grids come from presets: eight built in, and
  your own in Settings, shared with Export and Import.
- **Pictures on top, and overlays**: any picture layer can be on top (`on-top: true`),
  drawn over the areas and paths but under the pins, and stretched over the whole
  picture (`size: picture`): an old map's border with a see-through middle, a
  vignette. Views choose it like any other layer. Overlays
  stay put over the view as you zoom and pan: pictures of your own (a compass rose,
  a legend) and a scale bar that picks a round length for the zoom. Drag them into
  place in the editor, or on the map itself in a note or the scene's tab, unless
  they're locked; each keeps its place from a corner. Drag a picture's handle to
  resize it, or the scale bar's to stretch how long it can grow. A picture can be
  turned (`turned: -20`, degrees clockwise about its middle): drag the round handle on
  its top edge around it (Shift for steps of 15°), or set **Turned** with its slider or
  an exact angle, in the editor or the scene sidebar.
- **Views**: named sets of layers to show (`Player: [Roads]`), switched from the
  scene sidebar. A view can choose its overlays too, written the long way:
  `GM: { layers: [Roads, GM notes], overlays: [Compass] }`. No typing needed: show
  what you want and **Save as a view** in the sidebar, or edit views in the scene
  editor, picking the layers and overlays each one shows. A view can also give its
  layers and overlays settings of its own, over the scene's: any setting of a layer
  (opacity, zoom range, a grid's cells, alignment, look and measuring, fog's color and
  soft edges) or an overlay (place, size, turn). While a view is shown, settings
  changed in the sidebar, on the map or in the editor are its own, unless **Change
  every view** (sidebar) or **Settings for: Every view** (editor) is chosen. A view
  keeps only what differs, so the rest follows the scene's:

  ```yaml
  views:
    Players: [Roads, Fog]
    GM:
      layers: [Roads, Fog]
      layer-settings:
        Fog: { opacity: 30%, soft: 24 }
        Grid: { grid: hex 6 mi flat dots, color: red, major: none }
      overlay-settings:
        Compass: { at: top left 20, 30, width: 120, turned: -20 }
  shown-view: GM      # the view shown last, when views have settings of their own
  ```

  `none`, `all` or `default` sets something back to nothing or its default in that
  view: `major: none`, `zoom: all`, `width: default`, `color: default`.
- **Locks**: lock a layer, from the editor or the sidebar, and it stays in place:
  its picture or grid can't be changed or deleted, and its landmarks can't be
  moved, reshaped or taken off. Lock an overlay and it can't be dragged. Locked
  things can still be shown and hidden.
- **The scene sidebar** (the Anvil tab in the right sidebar, or the command **Show scene
  sidebar**): the scene in the note you're reading, beside it. Switch views, show and hide layers and overlays, change
  a grid, fog's color and soft edges, and an overlay's size and turn, set a **default view** to go back to, start measuring or a tour, and find a landmark
  by name: the scene glides to it, or stays put if it's already well in view. Changes go straight into the note, and the last few can be
  undone from the sidebar.

### Notes, windows and bases

- **Note landmarks**: any note can place itself on a scene with properties,
  `anv-landmark-on: "[[My map]]"` and `anv-landmark-at: [1240, 860]` (or `anv-landmark-area`,
  `anv-landmark-path`; and optionally
  `anv-landmark-icon`, `anv-landmark-layer`, `anv-landmark-label`, `anv-landmark-zoom`,
  `anv-landmark-color`, `anv-landmark-size`, `anv-landmark-pin-shape`, `anv-landmark-pin-background`, `anv-landmark-icon-color`, `anv-landmark-label-shown`, `anv-landmark-label-position`,
  `anv-landmark-label-color`, `anv-landmark-label-background`, `anv-landmark-label-font`,
  `anv-landmark-label-size`, `anv-landmark-status`, `anv-landmark-number`). It shows like any landmark,
  and its popup shows the note. Bases, search and the graph see them as ordinary
  properties. On a note's other scenes, add a # and the scene's id:
  `"[[My map#harbor]]"`. On several scenes, `anv-landmark-on` and `anv-landmark-at` (or
  `anv-landmark-area`, `anv-landmark-path`) are lists matched by order, one entry per scene;
  the other properties are shared by all of them.
- **Several scenes in one note**: a scene block can have an `id` (**Multi-scene link
  identifier** in the editor), named after a # in links: `show: "[[Saltmarsh#harbor]]"`. A link
  without a # means the note's first scene.
- **Links to a landmark**: **Copy link** in a landmark's popup (the chain button) or
  in the editor copies an `obsidian://anvil-landmarks?…` link. It opens the scene in
  its own tab, zoomed in on the landmark and ringed, from any note or outside
  Obsidian. A block landmark without an `id` gets one from its label the first time;
  a scene past the note's first without one gets `scene-2` and so on.
- **Windows onto another scene**: a block that shows a scene from another note,
  without copying it, live as that scene changes. A location's note shows "you are
  here" on the main map; a recipe shows where the jar is in the pantry:

  ````markdown
  ```anvil-landmarks
  show: "[[Saltmarsh]]"
  focus: The Drowned Bell
  zoom: 2
  view: Player
  ```
  ````

  `focus` centers on a landmark, by its id, label or another of its names, and rings
  it; `zoom` is 1 for 100% (left out, the picture fits); `view` picks one of the
  scene's views; `study: where` (or `reveal`, `what`) opens study mode, for a
  self-test at the end of a lesson; `tour: The way in` opens on one of its tours; `compare: Then | Now` opens with a
  divider between two views or layers;
  `view-size` and `align` size and place it,
  as for any scene. A window shows the
  first scene in its note, or the one whose id follows the #.
- **A Bases view**: in a base, add a **Landmarks scene** view to see its results as
  landmarks on a scene. The base's filters decide what shows (unwatered plants, open
  comments, places not yet visited). Its options pick the scene (left empty, the one
  most results are on), properties for labels and icons, and whether the scene's own
  landmarks show too. Drag a note's landmark to move it (its `anv-landmark-at` is
  rewritten), and the toolbar's **Add a landmark note** button makes a new note where
  you click, already placed on the scene.

### Measuring

- **Measuring**: the toolbar's ruler measures a line, a path, an area or a radius,
  in the scene's units, shown in another on the spot. Path and area landmarks show
  their length, area and perimeter. A scene gets its scale by **calibrating**: in the
  editor, draw a line along something you know and type its length (`25 m`). Units:
  mm to nautical miles built in, and your own in Settings (a league of 3 mi, or a
  unit of its own for an invented world). Settings list the built-in units, to write
  them your way (metre for meter) or leave some out of the menus.
- **Travel time**: travel modes in Settings (On foot at 3 mph, 8 hours a day; a horse
  at 30 mi a day; a riverboat at 5 knots; your own, in any units), and your own units
  of time (a watch of 4 h). A scene picks its modes, and measured lines and paths say
  how long each takes: "On foot 2 days · Horse 1 day 5 h". Share units, modes,
  terrains and grids with Settings → Import and export.
- **Arrival dates**: with Anvil-Chronicles installed, the measure panel takes a day to
  leave on (today, to begin with) and says the day each mode arrives, in the
  default calendar or the scene's own (`calendar:`, under Travel in Scene settings).
  The day you leave counts as the first, and part of a day as a whole one.
- **Terrain costs**: terrains in Settings (forest ×2, a road ×0.5, water impassable,
  with a travel mode's own cost where it differs). Give an area a terrain, or a path
  one and a width to make it a road, and a measured route counts each stretch at its
  cost: "Through Forest 3 mi · open ground 1 mi", and "Horse can't cross Swamp" where
  a mode can't go. Overlapping areas go by the smallest; roads win over the areas
  they cross, so a bridge works. A travel mode can have its own cost on open ground
  (a riverboat that keeps to water), and on a grid each step costs the terrain it
  lands in.

### Exploring, teaching and reviewing

- **Study mode**: test yourself on a scene's landmarks, from the toolbar's
  graduation cap or the scene sidebar. **Reveal** covers everything to check one at a
  time; **Where is it?** names a place for you to click; **What is it?** lights one up
  for you to type or pick its name. Study everything, one view or one layer, then see
  your score and go again on the ones you missed.
- **Tours**: landmarks visited in order, for a walk round a garden, a building's
  safety points or a story's journey. The toolbar's route button, or a tour's row in
  the scene sidebar, takes one: each stop
  glides into view at the tour's zoom, ringed, with its words beside it; Back and Next
  (or the left and right arrow keys) step through, and Esc ends it. Make tours in the
  editor's **Tours** section, or in the block:

  ```yaml
  tours:
    - name: The way in
      zoom: 120%
      stops:
        - stop: "[[The West Gate]]"
          text: The breach. The rubble is loose.
        - Courtyard
        - "[[The Granary]]"
  ```

  A stop names its landmark as a window's `focus` does (its id, label or another
  name; a note landmark by its note), and can have its own `zoom`. A stop that isn't
  on the scene is passed by, and said.
- **Fog**: a layer that covers the scene until it's cleared, for exploring a map in a
  game or showing a diagram a piece at a time. Add one in the editor (**Fog**, under
  the add-layer button). The landmarks under it hide with it. In a scene's own tab, the
  toolbar's fog button opens the fog panel: **Areas** clears a whole area landmark with
  a click (click again to cover it), **Clear** brushes fog away and **Cover** brushes it
  back, with Undo and **Cover everything**. While the panel is open the fog shows
  faintly, so you see what's under it. In a note, the button opens the scene's tab to
  clear it there. Fog is a layer like any other, so views choose who sees it: a
  Players view shows it, a GM view hides it, or shows it faintly with an opacity of
  its own. Areas cleared are written in the block,
  and brushing in an SVG file in the Anvil folder's Drawings:

  ```yaml
  layers:
    - name: Fog
      fog: Anvil/Drawings/Keep fog.svg   # true, before any brushing
      cleared: [Great hall, Cellar]
      color: "#202830"                   # optional; near black otherwise
      soft: 24                           # optional; edges fade this far, in pixels
  ```

  ![The campaign map in its Player view: fog covers everything but the coast road, the Thornwood and the towns the party has seen](fog-player-view.jpg)

- **Before / after**: the toolbar's compare button puts a divider across the scene,
  with one side of it on each half: a view, a layer, or the picture alone. Drag the
  divider (or focus its handle and use the arrow keys), choose the sides in the bar
  below, or swap them. A view's side shows its layers with that view's own settings.
  Two layers compare on the same ground: each side shows what's shown now, with its
  layer on and the other side's off. Landmarks stay over
  both. `compare: Old map | New map` in a block or a window opens it that way.
- **Review status**: for comments pinned to a screenshot or a mockup. A landmark's
  `status:` is open or resolved and its `number:` shows on its pin (set both in the
  editor, or `anv-landmark-status` and `anv-landmark-number` on a note). A comment's popup
  has a Resolve or Reopen button, which writes the change back to the block or the
  note; resolved ones fade, with a check when they have no number. The scene
  sidebar counts them ("2 open, 3 resolved"), can hide the resolved ones, and finds
  comments by number or status. As note landmarks, a base lists the open ones.

### Sharing

- **Exporting and importing scenes**: **Export scene** (a command, and in a scene
  tab's ⋯ menu) writes one
  `.scene.json` file to the Anvil folder's Exports with the scene, its pictures,
  drawings and icon pictures, the units, travel modes and terrains it uses, and optionally the
  rest of its note and its landmark notes. **Import scene** brings one into any vault,
  in a folder you choose. Nothing is overwritten: a file already there with the same
  bytes is reused, and one with the same name gets a new one.
- **Export to Canvas**: **Export scene to Canvas** (a command, and in a scene tab's ⋯
  menu) writes a `.canvas` to Exports, to plan round a scene: the picture at its full
  size, with the layers shown over it, each area a group round its outline, and each
  landmark a card where it is (a note landmark's card is its note). Tours can come as
  arrows from stop to stop. Landmarks on hidden layers are left out. Areas keep their
  color, or take their review's, their terrain's or the scene's.
- **Import from Canvas**: **Import scene from Canvas** (a command, and on a
  canvas's file menu) turns a canvas laid out over a map into a scene, in a note
  beside it: the biggest picture is the scene's, other pictures are layers, groups
  are areas, cards are landmarks, and arrows are tours.

The plan, step by step, is in [DESIGN.md](../DESIGN.md).

## Samples

Five finished scenes, all from one made-up campaign setting, install from Settings →
Anvil-Landmarks → **Sample scenes**:

- **The Ashen Reach**: a campaign map with a scale, travel modes and arrival dates in
  the Reckoning of the Reach, terrain, fog, a hidden GM layer, a hex grid, a frame
  layer, overlays set in from the corners, a gilded box, and Player, GM and Handout
  views; a second scene in the note, a chart of Halloway Bay named `harbor`. Port
  Halloway has windows onto both, and Lantern Rock is a note on both.
- **Hollow Keep**: a castle plan calibrated from one wall, with dot and square grid
  layers in feet, a Secrets layer, rooms as areas and a tour; The Granary (an area) and
  The West Gate (a point) are note landmarks, and The Granary has a window onto it.
- **Halloway after the Fire**: a town plan with its rebuilt plan as a layer, compared
  either side of a divider, and numbered orders pinned to it, open or resolved.
- **The Sky over the Reach**: a star chart to study, with other names that count as
  right, and a window that opens in study mode.

See [examples/README.md](../examples/README.md) for what each one shows.

## Better together

Anvil-Landmarks is part of the **Anvil suite**: plugins for Obsidian by the same author, built to work on their own and to work better side by side. They share one look, one folder and one set of habits, so moving between them feels like using one tool.

| Plugin | What it does |
|---|---|
| [Anvil-Layouts](https://github.com/Aventhar/anvil-layouts) | Design a page once and reuse it across notes, filled from each note's properties or typed in place. |
| [Anvil-Tools](https://github.com/Aventhar/anvil-tools) | Everyday helpers, each off until you want it: fonts, glyphs, folding, views, backups and more. |
| Anvil-Landmarks *(this plugin)* | Turn any picture into a scene to explore: zoom, layers, measuring and travel time, and landmarks that link to notes. |

What they share:

- **One Anvil folder.** Everything the plugins make (exports, imported fonts,
  pictures, icon sets, samples, backups) goes in one folder of your choosing, each
  kind in its own subfolder. Anvil-Tools holds the setting. The other plugins follow
  it by default, and changing it in any of them changes it for all.
- **Your fonts, everywhere.** Anvil-Tools' Import fonts brings font files into the
  vault. Every other Anvil plugin lists them in its font picker, each shown in itself,
  and follows along when one is renamed.
- **Your colors, everywhere.** The named colors you keep are one palette for every
  Anvil plugin: name a color in one, pick it in another, and changing it changes both.
- **The same pickers.** Choosing a color, a font, or a glyph (a font character, an
  emoji, an icon or an SVG picture), opens the same window in every plugin. The glyph picker
  remembers its size, folder and skin tone across them.
- **One owner per job.** Where two plugins could do the same thing, one does it and
  the other steps aside, so it never happens twice. Folding a note's properties as it
  opens, for example, belongs to Anvil-Tools' Fold properties.
- **They look and feel alike.** Settings, dialogs and wording follow the same rules,
  colors always come from your theme, and everything works on phones and tablets
  unless it says **Desktop only**.
- **Each stands alone.** The plugins talk through small published interfaces, never
  each other's insides. Install one, two or all of them in any order. When one is
  missing, switched off or older, the others carry on with what they have.

With Anvil-Landmarks in particular:

- **Its files in the Anvil folder**: drawings in `Drawings`, icon art from `Vectors`
  and `Raster`, Canvas exports in `Exports` and the sample scenes in `Samples`. A
  scene's own pictures stay wherever you keep them.
- **Windows for other plugins**: Anvil-Landmarks publishes how it draws a window
  (`render`, in anvil-kit's contracts), tours and before/after included, so another
  Anvil plugin can show a scene inside its own pages.

Still to come (see [DESIGN.md](../DESIGN.md)):

- **Landmark notes drawn with Anvil-Layouts**: a landmark's popup showing its note
  as a finished card, in the layout it uses.
- **Scenes inside layouts**: a block in Anvil-Layouts that shows a place's spot on
  its map, drawn through the `render` above.

## What it touches

Anvil-Landmarks makes one network request, and only when you ask for it: **Install…**
under *Sample scenes* downloads the sample files in `examples/` from this repository
on GitHub, as tagged for the version you have. Each file is checked against the
fingerprint this version was built with, and nothing is installed if one doesn't
match. It sends nothing about you or your vault. It has no telemetry and no remote
code, and it writes nothing outside your vault. Pictures are always files in your
vault: a scene never loads one from the web.

It writes to notes only when you ask it to:

- **Saving in the scene editor** writes that scene's block, and the `anv-landmark-`
  properties of the landmark notes you changed. A block changed since the editor
  read it isn't overwritten without asking.
- **Resolve** or **Reopen** in a comment's popup writes its `status:`, in the block or
  the note.
- **Clearing fog** writes the layer's `cleared:` list, and brushing writes its strokes
  file.
- **Choose landmark icon** writes that note's `anv-landmark-icon`.
- **Rename old landmark properties** renames notes' `landmark-` properties (from before
  1.5.0) to `anv-landmark-`, and the same names in bases, after asking. Old names are
  read either way, and a note's are renamed whenever Anvil-Landmarks writes to it.
- **Import scene**, **Import scene from Canvas** and installing the samples add new
  notes. A file already at a path is never replaced.

Notes are changed through Obsidian's own locked read-modify-write, so an edit made
meanwhile isn't lost.

It creates files in the Anvil folder, `Anvil/` unless you change it (or Anvil-Tools'
folder, when it follows that): drawings and fog strokes in `Drawings/`, icon pictures
an imported scene brings in `Vectors/` and `Raster/`, and exports (scenes, canvases,
units and terrains) in `Exports/`. Your colors are kept in `Palettes/palette.json`,
shared with the other Anvil plugins.

A scene someone sends you is **data, not code**: it can't run anything. Its landmark
notes are notes like any other, so treat them as you would a note someone sends you.

## Development

Requires Node.js 20.19 or later.

```
npm install
npm run dev     # watch and rebuild on save
npm run build   # typecheck + production bundle
npm run check   # typecheck only
npm test        # run the tests
npm run lint    # Obsidian's own lint rules and CSS check, as its plugin review runs them
```

The tests in `test/` cover what runs without Obsidian: reading and writing scene
blocks, note landmarks, measuring, units, travel and terrain, grids, fog, tours,
review status, Canvas export and import, scene packages and settings from earlier
versions.

`npm run lint` runs [eslint-plugin-obsidianmd](https://github.com/obsidianmd/eslint-plugin),
the rules Obsidian's community plugin review applies, including its check that no
Obsidian API is newer than `minAppVersion` in `manifest.json`. It then runs
`npm run lint:css`, the review's check of `styles.css` for browser features Obsidian
only partly supports. Both should report nothing.

Clone into `<vault>/.obsidian/plugins/anvil-landmarks/`. A fresh clone has no `main.js`
until you build. `src/kit/` is generated from
[anvil-kit](https://github.com/Aventhar/anvil-kit): change it there, never here.

Release with `npm version patch|minor|major`, which carries the new number into
`manifest.json` and `versions.json`, then tag the bare version (`0.18.0`, not
`v0.18.0`). Pushing the tag runs the tests and lint, builds, attests the build and
leaves a draft GitHub release with `main.js`, `manifest.json` and `styles.css`
attached.

## Design

Architecture, the block's schema and the reasoning behind the tradeoffs are in
[DESIGN.md](../DESIGN.md). Contributing is in [CONTRIBUTING.md](../CONTRIBUTING.md).

## License

[MIT](../LICENSE)
