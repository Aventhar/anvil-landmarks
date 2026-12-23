# Anvil-Landmarks

Anvil-Landmarks turns any picture in your vault into a scene you can explore. You can
zoom and pan it, lay other pictures and drawings over it, measure it, and mark places on
it, called landmarks, that link to your notes. Use it for maps, floor plans, gardens,
diagrams, photographs to study, design reviews and more.

![The Ashen Reach in its gilded frame: a route measured from Port Halloway along the coast road to Ashbury, through the Thornwood and Greyford into Cinder Marsh, with its length, the terrain it crosses, the time for each way of traveling (the horse can't cross the swamp) and the arrival dates in the Reach's own calendar](docs/measuring-travel.jpg)

*A map from the sample scenes, with a route measured across it. The panel shows the
route's length, the ground it crosses, and how long each way of traveling takes.*

## Contents

- [Installing](#installing)
  - [From Community plugins](#from-community-plugins)
  - [With BRAT, for testing pre-releases](#with-brat)
  - [By hand](#by-hand)
  - [Requirements](#requirements)
- [Getting started](#getting-started)
  - [Try the sample scenes](#try-the-sample-scenes)
  - [Make your first scene](#make-your-first-scene)
- [Viewing a scene](#viewing-a-scene)
  - [Zoom and pan](#zoom-and-pan)
  - [Open a scene in its own tab](#open-a-scene-in-its-own-tab)
  - [Open a landmark](#open-a-landmark)
  - [Use the scene sidebar](#use-the-scene-sidebar)
- [Making and editing scenes](#making-and-editing-scenes)
  - [Write a scene block](#write-a-scene-block)
  - [Open the scene editor](#open-the-scene-editor)
  - [Add points, areas and paths](#add-points-areas-and-paths)
  - [Change a landmark](#change-a-landmark)
  - [Show something only at some zooms](#show-something-only-at-some-zooms)
  - [Change how a scene's landmarks look](#change-how-a-scenes-landmarks-look)
  - [Frame a scene in a box](#frame-a-scene-in-a-box)
  - [Set a scene's size in a note](#set-a-scenes-size-in-a-note)
  - [Put more than one scene in a note](#put-more-than-one-scene-in-a-note)
  - [Save, undo and revert](#save-undo-and-revert)
- [Layers, grids and overlays](#layers-grids-and-overlays)
  - [Add a picture layer](#add-a-picture-layer)
  - [Draw on a scene](#draw-on-a-scene)
  - [Add a grid](#add-a-grid)
  - [Add a compass, a legend or a scale bar](#add-a-compass-a-legend-or-a-scale-bar)
  - [Make views](#make-views)
  - [Lock layers and overlays](#lock-layers-and-overlays)
- [Notes as landmarks](#notes-as-landmarks)
  - [Place a note on a scene](#place-a-note-on-a-scene)
  - [Turn a landmark into a note](#turn-a-landmark-into-a-note)
  - [Show a scene inside another note](#show-a-scene-inside-another-note)
  - [Show a base's notes on a scene](#show-a-bases-notes-on-a-scene)
- [Measuring and travel](#measuring-and-travel)
  - [Give a scene a scale](#give-a-scene-a-scale)
  - [Measure a distance or an area](#measure-a-distance-or-an-area)
  - [Add your own units](#add-your-own-units)
  - [See travel times](#see-travel-times)
  - [Arrival dates, with Anvil-Chronicles](#arrival-dates-with-anvil-chronicles)
  - [Make some ground slower or faster](#make-some-ground-slower-or-faster)
- [Exploring, teaching and reviewing](#exploring-teaching-and-reviewing)
  - [Test yourself with study mode](#test-yourself-with-study-mode)
  - [Take and make tours](#take-and-make-tours)
  - [Cover a scene with fog](#cover-a-scene-with-fog)
  - [Compare before and after](#compare-before-and-after)
  - [Pin review comments](#pin-review-comments)
- [Sharing scenes](#sharing-scenes)
  - [Export and import a scene](#export-and-import-a-scene)
  - [Export a scene to Canvas](#export-a-scene-to-canvas)
  - [Make a scene from a canvas](#make-a-scene-from-a-canvas)
- [Icons and colors](#icons-and-colors)
  - [Choose an icon](#choose-an-icon)
  - [Use your saved colors](#use-your-saved-colors)
- [Settings](#settings)
  - [Viewing and editing](#viewing-and-editing)
  - [Style](#style)
  - [Box](#box)
  - [Colors](#colors)
  - [Units](#units)
  - [Travel](#travel)
  - [Terrains](#terrains)
  - [Grid presets](#grid-presets)
  - [Note properties](#note-properties)
  - [Samples](#samples)
  - [Files](#files)
- [Commands](#commands)
- [Using it with the other Anvil plugins](#using-it-with-the-other-anvil-plugins)
- [On phones and tablets](#on-phones-and-tablets)
- [Troubleshooting](#troubleshooting)
- [What it changes in your vault](#what-it-changes-in-your-vault)
- [Getting help](#getting-help)
- [More](#more)

## Installing

### From Community plugins

1. Open **Settings → Community plugins**. If asked, turn off Restricted mode.
2. Select **Browse** and search for **Anvil-Landmarks**.
3. Select **Install**, then **Enable**.

Updates arrive the same way as for any community plugin: **Settings → Community
plugins → Check for updates**.

### With BRAT

Use BRAT only if you want to try a version before it reaches the community list. BRAT
installs plugins straight from GitHub.

1. In **Settings → Community plugins → Browse**, search for **BRAT**, then install and
   enable it.
2. Open **Settings → BRAT** and select **Add beta plugin**.
3. Type `Aventhar/anvil-landmarks` and select **Add plugin**.
4. In **Settings → Community plugins**, make sure **Anvil-Landmarks** is turned on.

BRAT keeps the plugin up to date for you, pre-releases included.

### By hand

1. Open the [latest release](https://github.com/Aventhar/anvil-landmarks/releases/latest)
   on GitHub.
2. Download three files: `main.js`, `manifest.json` and `styles.css`.
3. In your vault, open the hidden `.obsidian` folder, then `plugins`. Make a folder
   called `anvil-landmarks` there and put the three files in it.
4. Restart Obsidian, or open **Settings → Community plugins** and select the reload
   button.
5. Turn on **Anvil-Landmarks** in the list.

### Requirements

- Obsidian 1.14.0 or later.
- Works on desktop (Windows, macOS, Linux) and on phones and tablets. On phones and
  tablets, scenes are for viewing and using. Making and editing them in the scene
  editor, drawing and calibrating are Desktop only. See
  [On phones and tablets](#on-phones-and-tablets).
- To see notes on a scene in a base, Obsidian's **Bases** core plugin must be on.

## Getting started

### Try the sample scenes

The quickest way to see what Anvil-Landmarks can do is to install its five finished
scenes, each with the notes around it.

1. Open **Settings → Anvil-Landmarks**.
2. Under **Samples**, find **Sample scenes** and select **Install…**.
3. Choose a folder, or keep the one offered, and select **Install**.
4. Open the new folder, `Anvil/Samples/Landmarks` unless you chose another, and open any of its notes.

The samples are:

- **The Ashen Reach**: a campaign map in a gilded frame, with a scale, travel times
  and arrival dates, terrain, fog over what the players haven't seen, a hidden GM
  layer and a hex grid, a compass and a scale bar, and Player, GM and Handout views.
  A second scene in the same note charts Halloway Bay. Port Halloway's note has
  windows onto both, and Lantern Rock's note sits on both.
- **Hollow Keep**: a castle plan calibrated from one wall, in feet, with dot and
  square grids, a GM layer of secrets, and a tour of the way in. The Granary and the
  West Gate are notes that place themselves on the plan.
- **Halloway after the Fire**: the town's plan before the fire and after it was
  rebuilt, compared either side of a divider, with numbered orders pinned to it, open
  or resolved.
- **The Sky over the Reach**: a star chart to learn in study mode, with a window that
  opens as a self-test.

The samples are downloaded from GitHub, about 450 KB. Nothing in your vault is replaced.

### Make your first scene

This walkthrough takes about five minutes. You need a picture: a map, a floor plan, a
photo, anything. Steps 5 to 9 use the scene editor, which is on desktop only.

1. **Add the picture to your vault.** Drag the picture file from your computer into
   Obsidian's file list. Note its name, for example `My map.png`.
2. **Make a note** for the scene, for example `My map`.
3. **Type a scene block.** A *code block* is a few lines of text between two lines of
   three backticks. The backtick (`` ` ``) is usually on the key left of 1. In the note,
   type these three lines, using your picture's name:

   ````markdown
   ```anvil-landmarks
   picture: My map.png
   ```
   ````

   The first line starts the block and says it's a scene. The middle line names the
   picture. The last line ends the block.

   Or, with the cursor where the scene should go, run **Anvil-Landmarks: Insert scene**
   from the command palette and choose the picture: the command writes the block for you.
4. **See the scene.** Move the cursor out of the block, or switch to reading view. The
   picture appears in a box with a row of buttons over it, called the toolbar. Drag the
   picture to pan, and use the **Zoom in** and **Zoom out** buttons.
5. **Open the editor.** Select the pencil button on the toolbar, **Edit**. The
   scene editor opens.
6. **Place a landmark.** Above the picture on the right, select **Add a point** (the
   pin with a plus). Click a spot on the picture. A pin appears there.
7. **Name it and link it.** On the left, under **Landmark**, type a name in
   **Pin label text**. In **Link to**, type the name of a note in double square brackets, such as
   `[[Harbor]]`. The note doesn't have to exist yet.
8. **Save.** Select **Save** at the top. The editor writes your landmark into the
   block, and the scene in your note shows it.
9. **Try it.** Close the editor and click the pin in your note. A popup shows its name
   and its link. Select the link to open the note.

From here, read on: [view a scene](#viewing-a-scene), [add more landmarks and
layers](#making-and-editing-scenes), or [measure it](#measuring-and-travel).

On a phone or tablet, you can add the same landmark by typing it into the block. See
[Write a scene block](#write-a-scene-block).

## Viewing a scene

A scene shows in your note, as large as the note allows, in the shape of its picture.
It follows the note as you resize it.

### Zoom and pan

Move around a scene to look closely at part of it.

1. Drag the picture to pan. Panning stops at the picture's edges. Where the picture
   doesn't fill the viewer, such as a wide picture in a tall viewer, it stays centered
   that way.
2. Zoom with the toolbar: **Zoom out**, **Zoom in**, or **Fit** to see the whole picture,
   fitted exactly to the viewer. A scene never zooms out past that fit. The zoom
   percentage between them is a button too: select it to show the picture at 100%.
3. With a mouse, hold Ctrl (Cmd on a Mac) and turn the wheel to zoom. In a scene's own
   tab, the wheel zooms without Ctrl.
4. On a touch screen, pinch to zoom and drag to pan.

Tips:

- **Settings → Anvil-Landmarks → Viewing** has options for where the toolbar sits,
  whether the wheel zooms without Ctrl, and what the middle and right mouse buttons
  do. See [Viewing and editing settings](#viewing-and-editing).
- When the toolbar sits in a strip above or below the picture, the strip also shows
  the pointer's position in picture pixels. That's handy when you type positions by
  hand.
- Put the toolbar's buttons in the order you like: drag a button onto another. Or
  right-click a button for **Move left**, **Move right** and **Reset toolbar order**,
  or press Alt and an arrow key. Every scene's toolbar follows the same order. The
  editor's picture tools and drawing tools can be reordered the same way.

### Open a scene in its own tab

A tab of its own gives a scene the whole pane.

1. On the scene's toolbar, select **Open in tab** (the arrow out of a box).

Or put the cursor inside the scene's block and run **Anvil-Landmarks: Open scene in
its own tab** from the command palette.

In its own tab, the toolbar's **More** button (the three dots) has **Show scene in
sidebar**, **Export scene** and **Export scene to Canvas**. The tab's **More options** menu (the three
dots at the top right) has the same, and **Edit scene**.

### Open a landmark

Each landmark has a popup with its details.

1. Click or tap a landmark. You can also press Tab to move between landmarks and
   Enter to open one.
2. The popup shows the landmark's name, its other names, and its link to a note or a
   web page. An area or a path also shows its measurements, when the scene has a
   scale.
3. If the landmark is a note, the popup shows that note.
4. To link to the landmark from anywhere, select the link button at the top of the
   popup. See [Link to a landmark](#link-to-a-landmark).

Pointing at an area or a path lights it up. Its label sits in its middle, or halfway
along a path.

![The plan of Hollow Keep on a dot grid, with the Granary's popup open: its area and perimeter in feet, and its note](docs/note-popup.jpg)

### Link to a landmark

A landmark link opens the scene in its own tab, zoomed in on the landmark and ringed.
It works in any note, and outside Obsidian too, such as in a chat or a to-do app.

1. Open the landmark's popup, then select the link button (the chain) at its top. In
   the editor, select the landmark and use **Copy to clipboard** under **Copy link**.
2. Paste the link where you want it. In a note, you can give it your own words:
   `[The old mill](obsidian://anvil-landmarks?…)`.

The first time you copy a link to a landmark, Anvil-Landmarks gives it an `id` made
from its label, such as `old-mill`, and writes it in the scene block. That way the link
keeps working if you rename the landmark. Don't change that id, or links to it stop
finding it. A note landmark needs no id: its link names its note.

### Use the scene sidebar

The scene sidebar puts a scene's views, layers, tours and landmarks beside it, in
Obsidian's right sidebar. It's the **Landmarks** section of the Anvil sidebar, the panel all
the Anvil plugins share, and it follows the note you're reading.

1. Select the anvil tab at the top of the right sidebar: it's there whenever an Anvil
   plugin is installed. Or run **Anvil-Landmarks: Show scene in sidebar**, or select the
   anvil button in the left ribbon.
2. If the note has more than one scene, choose one from **Scene** at the top.

With Anvil-Layouts or Anvil-Tools installed, their sections sit below Scene: see
[the Anvil sidebar](#using-it-with-the-other-anvil-plugins). Select a section's heading to fold it. The gear at the right of a heading opens that plugin's settings.

![A note with a map window and a gazetteer layout, and the Anvil sidebar beside it: Layouts with the layout the note uses, Landmarks and Chronicles folded, Tools (note) with its properties, hidden properties, lock and glyphs, and Tools (vault) with the last backup, the trash and the spelling list](docs/anvil-sidebar.jpg)

*The Anvil sidebar with all three plugins installed. Landmarks is folded here; select its heading to open it.*

The Landmarks section's parts are:

- **Landmarks**, first: type in **Find a landmark…** to find one by name; select it to
  open its popup. The scene glides to center it, or stays put if it's already well in
  view. For [review comments](#pin-review-comments), it counts open and resolved ones
  and can hide the resolved ones.
- **View**: switch between the scene's [views](#make-views). **Save as a view** keeps
  what's shown now under a name. **Default view** sets what the scene goes back to;
  **Go back** returns to it.
- **Layers**: show, hide, lock and reorder layers, change a layer's opacity, a grid's
  settings, or fog's color and soft edges, **Delete the layer**, and **Add a grid** from
  a preset. Below them, show, hide and lock the scene's overlays, and set their size and
  turn. While a view is shown, settings changed here are that view's own; **Change every
  view** at the top changes the scene's own instead. See
  [Settings of a view's own](#settings-of-a-views-own).
- **Measure**: start [measuring](#measure-a-distance-or-an-area) a line, a path, an area
  or a radius.
- **Study**: start [study mode](#test-yourself-with-study-mode).
- **Tours**: take one of the scene's [tours](#take-and-make-tours).

Changes made in the sidebar are written straight into the note. At the top, **Undo**
(the curved arrow) takes back the last change made from the sidebar, while Obsidian is
open; its tooltip names the change. Beside it are **Open in its own tab** and, on
desktop, **Edit scene**.

## Making and editing scenes

Everything about a scene is kept as plain text in its block. You can change it in the
scene editor, which is Desktop only, or by typing in the block yourself.

![The scene editor: scene settings on the left, the map on the right](docs/scene-editor.jpg)

### Write a scene block

You can type a scene by hand, on any device. Each line is a setting: a name, a colon,
and a value. Lines that belong to something above them are indented with spaces.

````markdown
```anvil-landmarks
picture: Maps/Harbor town.png
landmarks:
  - at: 1240, 860
    label: Harbor
    link: "[[Harbor]]"
    icon: lucide:anchor
```
````

- `picture:` the picture to show, by its name or its full path in the vault. To start a
  block without typing, run **Anvil-Landmarks: Insert scene** and choose a picture: it
  writes the first three lines at the cursor.
- `landmarks:` the list of landmarks follows.
- `- at: 1240, 860` starts one landmark, a point 1240 pixels from the picture's left
  edge and 860 down from its top.
- `label:` the landmark's name.
- `link:` a note in double square brackets, in quotes, or a web address.
- `icon:` the icon on its pin. See [Choose an icon](#choose-an-icon).

An area uses `area:` and a path uses `path:`, each followed by a list of points. Every
setting a block can have is in the [reference](docs/REFERENCE.md#features) and in
[DESIGN.md](DESIGN.md). If you type something the plugin can't read, the scene says so
under it (see [Troubleshooting](#troubleshooting)).

### Open the scene editor

The scene editor is where you place, draw and arrange everything. Desktop only.

1. On the scene's toolbar, select **Edit** (the pencil). Or put the cursor in
   the block, or open the scene's tab, and run **Anvil-Landmarks: Edit scene**.
2. The editor opens as a dialog over Obsidian. To open it as a separate window or a
   tab instead, change **Open the scene editor as** in
   [Settings](#viewing-and-editing).

The editor has four parts:

- **At the top left**: the note's name, with **Open the note**, then **Undo**,
  **Redo**, **Revert** and **Save**.
- **Scene** (the list): **Scene settings** first, then **Layers**, **Overlays**,
  **Views**, **Tours** and **Landmarks**. Layers are listed top layer first, as they're
  drawn, the same as in the scene sidebar, and landmarks under their layers in the same
  order. Select anything in the list to change it.
- **Settings** for what's selected, headed **Scene**, **Layer**, **Landmark**, and so
  on. The scene's start with its **Picture** (type a name,
  or select the picture button to choose one), its size and how it shows in a note,
  then **Measuring**, **Travel**, **Style** and **Box**. A landmark's start with its
  pin (colors, size, shape and icon), then its label, then where it is, then its link,
  **Copy link**, **Create note**, its review and its other names.
- **Picture**: the scene itself, with its tools above it.

### Add points, areas and paths

A landmark is a point (a pin), an area (any outline: a room, a bed, a country), or a
path (a line through points: a route, a wire).

1. In the editor, above the picture, choose a tool:
   - **Add a point**: click the picture where the pin goes.
   - **Add an area**: click each corner. To finish, click the first corner again,
     double-click, or press Enter.
   - **Add a path**: click each point along it. To finish, double-click or press
     Enter.
2. While tracing, Backspace takes back the last point and Escape stops.
3. Select **Save** when you're done.

To change landmarks you've placed, choose **Select** (the arrow):

- Click a landmark to select it, and drag it to move it. The arrow keys nudge it.
- Press Delete to remove it.
- On an area or a path, drag a corner to move it. Drag the middle of a side to add a
  corner there. Alt-click a corner (Option-click on a Mac) to remove it.
- Turn on the magnet, **Snap to the grid**, and new points land on a grid's corners and
  centers.

### Change a landmark

Select a landmark in the editor to see its settings, under **Landmark**:

- **Primary color**: its own color, for its pin and an area's or path's outline, in
  place of the scene's.
- **Background color**, **Size** and **Shape**: its pin's own, in place of the scene's.
  Make a capital bigger than the villages, for example.
- **Icon**: the icon on its pin. Select the smiley button beside it to choose one. See
  [Choose an icon](#choose-an-icon).
- **Icon color**: its icon's own color. Emoji and pictures keep their colors.
- **Line width**, for a road: see
  [Make some ground slower or faster](#make-some-ground-slower-or-faster).
- **Pin label text**: its name, shown beside it. Study mode uses it as the answer.
- **Label text font**, **Label text color**, **Label text size**, **Label background
  color**, **Show label** and **Label placement**: its label's own settings. Anything
  you leave empty follows the scene.
- **On layer**: the layer it belongs to. It shows and hides with that layer.
- **Position**: where it is. For an area or a path, its measurements.
- **Zoom visibility**: see [Show something only at some zooms](#show-something-only-at-some-zooms).
- **Terrain**, for areas and paths: see
  [Make some ground slower or faster](#make-some-ground-slower-or-faster).
- **Link to**: a note, such as `[[Port Halloway]]`, or a web address.
- **Copy link**: see [Link to a landmark](#link-to-a-landmark).
- **Create note**: see [Turn a landmark into a note](#turn-a-landmark-into-a-note).
- **Review**: for [review comments](#pin-review-comments).
- **Other landmark names**: other names, separated by commas. Study mode counts these
  as right too.

In a block, these are keys such as `color:`, `size:` (small, medium or large), and
`label-position:`. The full list is in the [reference](docs/REFERENCE.md#seeing-a-scene).

### Show something only at some zooms

A landmark or a layer can show only at some zooms, so small street names appear as you
zoom in and region names fade as you zoom out.

1. In the editor, select the landmark or the layer.
2. In **Zoom visibility**, type a range, such as `from 150%`, `up to 80%`, or
   `150% to 400%`.
3. Leave it empty to show it at every zoom.

A layer's landmarks come and go with it.

### Change how a scene's landmarks look

Every scene takes its style from **Settings → Anvil-Landmarks → Style** (see
[Style](#style)). To change one scene only:

1. In the editor, select **Scene settings** at the top of the list.
2. Under **Style**, change any of the scene's defaults for its
   landmarks: **Scene default primary color**, **background color**, **pin size**,
   **pin shape**, **icon color**, **lift when pointed at**, **label text font**,
   **label text color**, **label text size**, **label background color**, **label
   shadow**, **label visibility** and **label placement**.
3. Leave a setting as it is to follow your vault's style. The round arrow beside a
   setting you've changed, **Back to the vault's**, returns it to the vault's.
4. Select **Save**.

Fonts you've imported with Anvil-Tools are offered first under **Scene default label text font**.

### Frame a scene in a box

A scene shows in a box, which can have a border, rounded corners, a shadow, a matte
(space between the border and the picture) and a background. The border can even be a
picture: an ornate frame, a photo mount or a torn edge.

1. In the editor, select **Scene settings**.
2. Under **Box**, set **Border**, **Border style**, **Border
   color**, **Corner radius**, **Shadow**, **Matte** and **Background**.
3. For a picture frame, select **Choose…** beside **Border picture** and pick the
   picture. **Border picture's corners** says how far in its corners go, and
   **Border picture's edges** whether the sides stretch or repeat.
4. Select **Save**.

To set the box for every scene, use **Settings → Anvil-Landmarks → Box**.

![The Ashen Reach map in a note, in a gilded border picture over a dark matte with a strong shadow, with a compass and a scale bar set in from the corners](docs/framed-box.jpg)

### Set a scene's size in a note

By default a scene takes its picture's shape, as large as the note allows. To give it
a fixed size:

1. In the editor, select **Scene settings**.
2. In **Viewer size**, type a width and a height, such as `800 x 500`. It keeps that
   shape and shrinks for a narrower note. `100% x 500` is the note's full width and
   500 pixels tall.
3. In **Viewer alignment**, choose where a scene narrower than the note sits: left, center or
   right.

In a block, these are `view-size:` and `align:`.

### Put more than one scene in a note

A note can hold several scene blocks, such as a region map and a close-up of its
harbor. Links mean the note's first scene. To link to another one, give it a name:

1. In the editor, select **Scene settings**.
2. In **Multi-scene link identifier**, type a short name, such as `harbor`.
3. Select **Save**.

Then add a # and that name to the note's link: windows use
`show: "[[Saltmarsh#harbor]]"`, and notes placed on that scene use
`anv-landmark-on: "[[Saltmarsh#harbor]]"`. In a block, the name is `id: harbor`.

If you rename it later, links that use the old name stop finding the scene.
Anvil-Landmarks names a scene itself (`scene-2`, `scene-3`) when it needs to, such as
when you copy a link to one of its landmarks.

### Save, undo and revert

Changes in the editor wait until you save them.

- **Save** writes the changes into the note. It shows a dot, **Save •**, while there
  are unsaved changes.
- **Undo** and **Redo** step back and forward. Ctrl+Z (Cmd+Z on a Mac) undoes.
- **Revert** throws away your unsaved changes and goes back to what the note says.

If you try to close the editor with unsaved changes, it asks whether to save them. If
the block was changed in the note since the editor opened it (typed by hand, or
synced from another device), saving asks before overwriting it.

## Layers, grids and overlays

Layers are stacked on the picture: other pictures, drawings, grids and fog. Overlays
stay fixed over the view as you zoom and pan. All of these are added in the editor,
under **Layers** and **Overlays** in the list.

### Add a picture layer

A picture layer lays another picture over the scene: a road map, a revised design, a
wiring plan.

1. In the editor, beside **Layers**, select **Add a picture layer, a drawing or fog**
   and choose **A picture layer…**.
2. Pick the picture.
3. Under **Layer**, give it a **Name**, and set its **Opacity** if you want it
   see-through.
4. To draw it over the areas and paths (but still under the pins), turn on **On top**.
   To stretch it over the whole picture, turn on **Stretch over the picture**. Together
   these suit an old map's border with a clear middle, or a vignette.

Beside each layer in the list are buttons to show or hide it, lock it, move it up or
down, and delete it. Deleting a layer keeps its landmarks, on the picture.

### Draw on a scene

A drawing layer lets you draw lines, shapes and text over a scene. Desktop only.

1. In the editor, beside **Layers**, select **Add a picture layer, a drawing or fog**
   and choose **A drawing**.
2. With the drawing layer selected, choose a drawing tool above the picture:
   - **Draw lines**: click each point. Click the first again to close the shape.
   - **Draw freehand**: drag to draw.
   - **Draw a rectangle**, **Draw an ellipse**, **Draw a triangle**, **Draw a
     hexagon**: drag one out. Hold Shift for even sides.
   - **Add text**: click where the text starts, then type.
3. In the settings, set the **Line color**, **Line width** and **Fill**. The colors you
   used last are a click away. Text has a **Size**, a **Font**, and an **Outline** so
   it reads on a busy picture.
4. To change a shape, choose **Pick a shape** and click it. Drag it to move it, turn it
   with **Turned**, or select **Delete it**.
5. Select **Save**.

Text uses fonts every device has (sans-serif, serif, monospace, handwriting), because
a drawing is saved as a picture file other apps can open too. Drawings are kept in the
`Drawings` folder inside the Anvil folder.

### Add a grid

A grid lays squares, hexes, triangles or dots over a scene. You can match it to a grid
printed on the picture.

1. In the editor, beside **Layers**, select **Add a grid** and choose a preset. Or, in
   the scene sidebar, use **Add a grid**.
2. Under **Layer**, change the grid:
   - **Cells**: squares, hexes or triangles. **Hexes point** chooses flat or pointy
     hexes.
   - **Drawn as**: lines, or dots at the corners: dot paper for squares, isometric dot
     paper for triangles, and a dot at each corner for hexes.
   - **Size**: in pixels, such as `70`, or a length, such as `5 ft`, once the scene
     has a scale.
   - **Lined up at** and **Turned**: where it starts and its angle, to match a grid
     printed at a slant. Drag the **Turned** slider, or type an exact angle.
   - **Color**, **Line width** (or **Dot size**) and **Opacity**.
   - **Heavier lines every** (or **Bigger dots every**) few cells.
   - **Measuring on it**: how distance counts on the grid. See below.
   - **Coordinates**: labels each cell, such as A1, or 0101 for hexes.
3. To line it up by eye, drag the two handles on the picture: the first moves the grid,
   the second sizes it to the next cell.
4. **Save as a preset** keeps this grid to add to other scenes.

**Measuring on it** can be straight, in steps (diagonals count as one), alternating
diagonals (one, then two), or hex by hex. Measurements then count the grid's cells.

Eight grid presets are built in, isometric dot paper among them. Add and manage your own in
[Settings → Grid presets](#grid-presets).

![The Ashen Reach in its GM view: a grid of 5-mile flat hexes, each numbered, over the map, with the GM's notes shown: the bog-wight patrols round Cinder Marsh, the smugglers' cave and their route to Lantern Rock, and an ambush on the road](docs/hex-gm-view.jpg)

### Add a compass, a legend or a scale bar

Overlays stay put over the view as you zoom and pan, and always on the picture: their
corners are the corners of the part of the view the picture covers, so where the view
and the picture are different shapes they never sit in the empty bands beside it. They
can't be dragged, stretched or turned past its edges. When there's too little room for
an overlay's place or size, it's shown moved in from the edge, or smaller, without
changing what the scene block says, so it's back where it was once there's room.

1. In the editor, beside **Overlays**, select **Add an overlay**.
2. Choose **A picture…** (a compass rose, a legend) or **The scale bar**. The scale bar
   picks a round length for the zoom, and shows once the scene has a scale.
3. Drag the overlay into place on the picture. It keeps its place from the nearest
   corner. Drag a picture's handle to resize it, or the scale bar's handle to set how
   long it can grow.
4. To turn a picture, such as a compass rose for a map that isn't drawn north up, drag
   the round handle on its top edge around it. Hold Shift to turn in steps of 15°. Or
   use **Turned** in its settings: drag the slider, or type an exact angle. The scale
   bar always stays straight.
5. Select **Save**.

You can also move, resize and turn an unlocked overlay right on the map, in a note or in
the scene's own tab: drag it, or drag one of the small handles on its edges (they show
when you point at the overlay, and stay a moment after, so you can reach them). The
change is written into the scene block straight away. A window showing another note's
scene leaves its overlays where they are. To keep an overlay from moving, lock it (see
[Lock layers and overlays](#lock-layers-and-overlays)): a drag on a locked overlay pans
the map instead.

In the scene sidebar, the settings button beside an overlay sets its **Width** (or the
scale bar's **Longest**) and a picture's **Turned**.

### Make views

A view is a named set of layers and overlays to show, such as "Players" and "Game
master", or "Before" and "After".

1. Show and hide layers until the scene shows what you want.
2. In the scene sidebar, under **View**, select **Save as a view**, type a name, and
   select **Save**. Or, in the editor, select **Save what's shown as a view** beside
   **Views**.
3. To switch views, select one in the scene sidebar.

In the editor, select a view to change it: its **Name**, the **Layers it shows**, and
whether it **Chooses its overlays**. In a block, views look like this:

```yaml
views:
  Player: [Roads]
  GM: { layers: [Roads, GM notes], overlays: [Compass] }
```

Each line is a view's name, then the layers it shows. The second line also chooses its
overlays.

#### Settings of a view's own

A view can also show its layers and overlays with settings of its own: fog faint for the
game master and solid for the players, a grid in another color, the compass in another
corner. Any setting of a layer or an overlay can be a view's own: opacity and the zooms
it shows at; a grid's cells, dots, size, alignment, turn, color, line width, heavier
lines, coordinates and measuring; fog's color and soft edges; an overlay's place, size
and turn.

While a view is shown, settings you change are that view's own:

- **In the scene sidebar**, show the view, then change the settings under **Layers**. A
  mark beside a layer or an overlay says the view shown has settings of its own for it.
  Turn on **Change every view** at the top of **Layers** to change the scene's own
  settings instead. Dragging, resizing and turning an overlay on the map follow the same
  rule.
- **In the editor**, choose the view in **Settings for**, at the top of a layer's or an
  overlay's settings, or select **Show it** on a view. **Every view** changes the scene's
  own settings.

Showing, hiding and locking are always for every view.

A layer or overlay with settings of the view's own shows **Same as every view**, to drop
them, and **Use for every view**, to make them the scene's own. A view keeps only the
settings that differ, so a setting it leaves alone follows the scene's: line a grid up
again for every view, and the views that didn't change its alignment follow.

In a block, a view's own settings are under the view, by name, in the words the layer
or overlay itself uses:

```yaml
views:
  Players: [Roads, Fog]
  GM:
    layers: [Roads, Fog]
    layer-settings:
      Fog: { opacity: 30%, soft: 24 }
    overlay-settings:
      Compass: { at: top left, turned: -20 }
shown-view: GM
```

`shown-view` says which view was shown last. Two views can show the same layers with
different settings, so this is how the scene knows whose to use.

### Lock layers and overlays

Lock a layer so it can't be changed by accident.

1. In the editor's list or the scene sidebar, select the lock button beside a layer or
   an overlay.

A locked layer's picture or grid can't be changed or deleted, and its landmarks can't be
moved, reshaped or removed. A locked overlay can't be dragged or resized, in the editor
or on the map. Locked things can still be shown and hidden.

## Notes as landmarks

Any note can place itself on a scene with its properties. It shows like any other
landmark, and its popup shows the note. Bases, search and the graph see these as
ordinary properties, so you can list every plant in a garden or every place on a map.

### Place a note on a scene

1. Open the note you want to place.
2. Add two properties (with **Add property** from the note's menu, or by typing at the
   top of the note):
   - `anv-landmark-on`: the note that holds the scene, as a link, such as `[[My map]]`.
   - `anv-landmark-at`: where it goes, as two numbers in picture pixels, such as
     `[1240, 860]`.
3. Open the scene's note. The note shows on the scene as a landmark.

The note goes on the first scene in that note. In the property editor, it looks like
this when shown as text:

```yaml
anv-landmark-on: "[[My map]]"
anv-landmark-at: [1240, 860]
anv-landmark-icon: lucide:sprout
```

For an area or a path, use `anv-landmark-area` or `anv-landmark-path` instead of
`anv-landmark-at`. Other optional properties include `anv-landmark-icon`, `anv-landmark-layer`,
`anv-landmark-label`, `anv-landmark-zoom`, `anv-landmark-color`, `anv-landmark-size`, `anv-landmark-pin-shape`, `anv-landmark-pin-background` and `anv-landmark-icon-color`. The full list
is in the [reference](docs/REFERENCE.md#notes-windows-and-bases).

**Notes from before 1.5.0.** Every property an Anvil plugin reads starts with `anv-`,
so it never mixes with your own. Until 1.5.0 these were named without it:
`landmark-on`, `landmark-at` and so on. The old names still work, and a note gets the
new ones whenever Anvil-Landmarks writes to it. To rename them all at once, run
**Anvil-Landmarks: Rename old landmark properties**. It also updates bases that filter
on the old names, so they keep finding your notes.

**Your own names.** Every property's name can be changed in **Settings →
Anvil-Landmarks → Note properties**: the **Prefix** they all start with (`anv-` to
start, or blank for none), or any one property's whole name. Notes that use a name a
property had still work, and **Rename old landmark properties** gives them the new
one. Scene exports always use the `anv-landmark-` names, so whoever imports them reads
them under their own.

Tips:

- Placing by numbers is fiddly. It's easier to place the landmark in the editor, then
  use **Create note** (next section). In the editor, you can then drag note
  landmarks like any other; saving writes their new places to their properties.
- To choose a note's icon without typing, open the note and run
  **Anvil-Landmarks: Choose landmark icon**.
- To take a note off a scene, select it in the editor and use **Take it off the
  scene**. The note stays; only its `anv-landmark-` properties are removed.

**On a scene that isn't the note's first.** Add a # and the scene's name for links:
`anv-landmark-on: "[[My map#harbor]]"`. See
[Put more than one scene in a note](#put-more-than-one-scene-in-a-note).

**On several scenes.** A person in many photos, or a town on a world map and a region
map: give `anv-landmark-on` and `anv-landmark-at` one entry each per scene, in the same order.

```yaml
anv-landmark-on:
  - "[[World map]]"
  - "[[Saltmarsh#harbor]]"
anv-landmark-at:
  - 1240, 860
  - 310, 95
```

The first place goes with the first scene, the second with the second, and so on. Its
other properties, such as its icon and color, are the same on every scene. Dragging it
in the editor changes its place on that scene only, and **Take it off the scene** takes
it off that scene only.

### Turn a landmark into a note

Give a landmark a note of its own, to write about it.

1. In the editor, select the landmark.
2. Under **Create note**, select **Create associated note**.
3. Select **Save**.

A new note is made beside the scene's note. Its name is the landmark's label, its link
goes in the note, and its properties place it on the scene.

### Show a scene inside another note

A window shows a scene from another note without copying it, and changes when that
scene changes. A place's note can show "you are here" on the main map, or a recipe can
show where the jar sits in the pantry.

1. In the note where you want the window, type a block like this:

   ````markdown
   ```anvil-landmarks
   show: "[[Saltmarsh]]"
   focus: The Drowned Bell
   zoom: 2
   view: Player
   ```
   ````

   - `show:` the note that holds the scene, in quotes. A window shows the first scene
     in that note, or the one named after a #, such as `"[[Saltmarsh#harbor]]"`.
     Rename or move that note and the `show:` line follows it.
   - `focus:` a landmark to center on and ring, by its label or another of its names.
   - `zoom:` how close to start; `1` is 100%. Leave it out to fit the whole picture.
   - `view:` one of the scene's views.

You can also open a window in study mode (`study: where`, `reveal` or `what`), on a
tour (`tour: The way in`), or comparing two sides (`compare: Then | Now`). `view-size`
and `align` work as for any scene. Details are in the
[reference](docs/REFERENCE.md#notes-windows-and-bases).

### Show a base's notes on a scene

In Obsidian's Bases, a **Landmarks scene** view shows a base's results as landmarks on
a scene. The base's filters decide what shows: unwatered plants, open comments, places
not yet visited.

1. Open a base (Bases must be turned on in **Settings → Core plugins**).
2. Add a view and choose **Landmarks scene**.
3. In the view's options:
   - **Scene**: the note holding the scene. Left empty, it uses the scene most results
     are on.
   - **Label** and **Icon**: properties to use for each landmark's label and icon.
     Left empty, each note's own.
   - **Show the scene's own landmarks**: also show the landmarks in the block.
4. Drag a note's landmark to move it. Its `anv-landmark-at` property is rewritten.
5. To add a note, select **Add note** on the toolbar (the pin with a plus), then click where it
   goes. The new note is already placed on the scene.

## Measuring and travel

### Give a scene a scale

Measurements need a scale: how many pixels make a real length. You set it by drawing a
line along something you know. Desktop only.

1. In the editor, select **Scene settings**.
2. Under **Measuring**, select **Calibrate…** beside **Scale**.
3. On the picture, draw a line along something whose length you know: a wall, a map's
   scale bar.
4. In **How long is this line?**, type its **Length** with a unit, such as `25 m` or
   `36 ft`, and select **Calibrate**.
5. Optionally, in **Measurement units**, choose the unit measurements are shown in.
6. Select **Save**.

In a block, the scale is a line such as `scale: 50 px = 1 m`.

### Measure a distance or an area

1. On the scene's toolbar, select **Measure** (the ruler), or use the **Measure**
   section of the scene sidebar.
2. Choose **A straight line**, **A path, point by point**, **An area**, or **A radius,
   from a center**.
3. Click on the scene to measure. A panel shows the length, area or perimeter in the
   scene's units. You can switch the unit on the spot.
4. **Copy the figures** copies the results. **Clear** clears them. To stop, choose
   **Stop measuring** from the Measure menu.

Area and path landmarks show their own length, area and perimeter in their popups.

### Add your own units

Units from millimeters to nautical miles are built in and convert to one another.

1. Open **Settings → Anvil-Landmarks → Units**.
2. Select **+** beside **Units** for a unit of length, such as a league of 3 mi, or a
   unit of its own for an invented world.
3. Select **Add…** beside **New unit of time** for a watch of 4 hours, a turn of 10
   minutes, or a tenday.
4. To rename the built-in units (metre for meter, for example) or leave some out of the
   menus, select **Edit…** beside **Built-in units**.

### See travel times

Measured lines and paths can say how long each way of traveling takes: "On foot 2
days · Horse 1 day 5 h".

1. Travel modes are kept in **Settings → Anvil-Landmarks → Travel**. Three come with the
   plugin: On foot (3 mph, 8 hours a day), Horse (30 mi a day) and Riverboat (5 knots).
   Select **+** beside **Travel** to add your own, with a speed in any units and the
   hours of travel in a day.
2. In the editor, select **Scene settings**. Under **Travel**, turn on
   the modes this scene uses. You can give a mode a different speed in this scene.
3. Select **Save**. Now measure a line or a path, and the panel shows the travel times.

The scene needs a scale for travel times.

### Arrival dates, with Anvil-Chronicles

With Anvil-Chronicles installed, a measured journey can say when you'd arrive, in one
of your vault's calendars.

1. Measure a line or a path on a scene with travel times.
2. Under the travel times, **Leaving** starts at today in the calendar. Type another
   day in any way the calendar writes dates.
3. **Arriving** gives the day each travel mode gets there. **Copy the figures**
   includes both.

The day you leave is the first day of travel, and part of a day counts as a whole
one: a journey of 2 days 3 h arrives on the third day, and a day or less arrives the
same day. A day of travel is the mode's hours of travel in a day. Dates are in
Anvil-Chronicles' default calendar. To use another for a scene, in the editor select
**Scene settings** and choose its **Scene default calendar** under **Travel** (`calendar: Harptos`
in the block).

### Make some ground slower or faster

Terrains make travel slower or faster: forest ×2, a road ×0.5, water impassable.

1. Terrains are kept in **Settings → Anvil-Landmarks → Terrains**. Six come with the
   plugin: Road, Forest, Hills, Swamp, Mountains and Water. Select **+** beside
   **Terrains** to add your own. A terrain can cost a travel mode differently: a
   horse can't cross a swamp, a riverboat moves freely on water.
2. In the editor, select an area and choose its **Terrain**. Or select a path, choose a
   terrain and a **Road width** to make it a road.
3. Measure a route across it. The panel counts each stretch at its cost: "Through
   Forest 3 mi · open ground 1 mi", and says where a mode can't go.

Where areas overlap, the cheaper terrain counts. Roads win over the areas they cross,
so a bridge works. A travel mode can have its own cost on open ground, such as a
riverboat that keeps to water. On a grid, each step costs the terrain it lands in.

## Exploring, teaching and reviewing

### Test yourself with study mode

Study mode quizzes you on a scene's landmarks: map features, parts of a diagram,
anatomy.

1. On the scene's toolbar, select **Study** (the graduation cap), or use the **Study**
   section of the scene sidebar.
2. Choose how to study:
   - **Reveal**: everything is covered. Click a cover or a pin to check yourself.
   - **Where is it?**: a name is given. Click its place on the scene.
   - **What is it?**: a place lights up. Type its name and select **Check**, or pick it
     from four.
3. Choose what to study: everything shown, one view, or one layer. Then select
   **Start**.
4. At the end, see your score, and go again on the ones you missed.

Only landmarks with labels can be studied. Names under **Other landmark names** count as right
too.

![The Sky over the Reach in study mode: What is it? lights up the Lantern constellation and offers four names to pick from, with the other constellations and stars left showing](docs/study-mode.jpg)

### Take and make tours

A tour visits landmarks in order: a walk round a garden, a building's safety points, a
story's journey.

To take a tour:

1. On the scene's toolbar, select **Tour** (the route button), or
   select a tour in the scene sidebar.
2. Each stop glides into view, ringed, with its words beside it. Use **Back** and
   **Next**, or the left and right arrow keys.
3. To end it, select **End the tour** or press Escape.

To make a tour (Desktop only):

1. In the editor, beside **Tours**, select **Add a tour**.
2. Give it a **Name** and, optionally, a **Zoom** for its stops.
3. Under **Add a stop**, add landmarks in the order to visit them. Type the words to
   show at each stop. Use **Earlier** and **Later** to reorder them.
4. Select **Save**.

A tour in a block looks like this:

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

Each stop names a landmark by its label (or a note landmark by its note), with
optional `text` to show there. A stop that isn't on the scene is skipped, and the tour
says so.

### Cover a scene with fog

Fog covers a scene until it's cleared, for exploring a map in a game or showing a
diagram a piece at a time. Landmarks under the fog stay hidden with it.

To add fog (Desktop only):

1. In the editor, beside **Layers**, select **Add a picture layer, a drawing or fog** and
   choose **Fog, to clear as you explore**.
2. Optionally set its **Color** and **Soft edges**, then select **Save**.

To clear fog:

1. Open the scene in its own tab. In a note, the fog button opens the tab for you.
2. On the toolbar, select **Clear fog**. The fog panel opens, and the fog shows faintly
   so you can see what's under it.
3. Choose a tool:
   - **Areas**: click an area landmark to clear all of it. Click again to cover it.
   - **Clear**: drag to brush fog away. Set the **Brush** size with the slider.
   - **Cover**: drag to brush fog back.
4. **Undo** takes back the last change. **Cover everything** starts again.
5. Close the panel with **Done clearing fog**.

Fog is a layer like any other, so views choose who sees it: a Players view shows it
solid, and a game master's view can hide it, or show it faintly at an
[opacity of its own](#settings-of-a-views-own), so the game master sees both the map and
what the players can't. Its **Color** and **Soft edges** can be set from the scene
sidebar too.

![The Ashen Reach in its Player view: soft umber fog covers everything but Ashbury, the Old Coast Road, Port Halloway and the Thornwood, where the party has been](docs/fog-player-view.jpg)

### Compare before and after

Put a divider across a scene with a different view or layer on each side: an old map
and a new one, a design before and after.

1. On the scene's toolbar, select **Compare** (the two columns). It shows when the
   scene has something to compare.
2. Drag the divider, or select its handle and use the arrow keys.
3. In the bar below, choose the **Left side** and **Right side**: a view, a layer, or
   the picture alone. A view shows its layers with its own settings, so a GM view's
   lighter fog can sit beside the Player view's. **Swap the sides** swaps them.
4. Select **Stop comparing** when you're done.

To open a scene or a window already comparing, add a line such as
`compare: Old map | New map` to its block.

![Port Halloway before and after the Ashen Fire, either side of a divider: the timber town on the left, the brick town rebuilt on straight streets on the right, with the Harbor Hall's numbered orders pinned over both, the resolved ones faded](docs/before-after.jpg)

### Pin review comments

Pin numbered comments to a screenshot or a mockup, and mark them resolved as they're
dealt with.

1. In the editor, add a point where the comment applies, and type the comment in its
   **Pin label text**.
2. Under **Review**, choose **Open**, and type a number to show on its pin.
3. Select **Save**.
4. Later, click the comment and select **Resolve** in its popup. Resolved comments fade.
   **Reopen** opens one again.

The scene sidebar's **Landmarks** section counts open and resolved comments, can hide
the resolved ones (**Hide resolved**), and finds comments by number or status. For a
note landmark, use the `anv-landmark-status` and `anv-landmark-number` properties, and a base
can list the open ones.

## Sharing scenes

### Export and import a scene

Pack a scene into one file to send to someone, or to move it to another vault.

1. Put the cursor in the scene's block, or open its tab, and run
   **Anvil-Landmarks: Export scene**. Or, in the scene's tab, use **Export scene** in
   the toolbar's **More** menu.
2. Give it a **Name**. Choose whether to include **The rest of the note** and its
   landmark notes. Select **Export**.
3. A `.scene.json` file is saved to the `Exports` folder inside the Anvil folder. It
   holds the scene, its pictures, drawings and icons, and the units, travel modes and
   terrains it uses.

To import one:

1. Put the `.scene.json` file in your vault.
2. Run **Anvil-Landmarks: Import scene** and choose the file.
3. Choose a **Folder** and select **Import**.

Nothing is overwritten. A file that's already there with the same contents is reused;
one with the same name but different contents gets a new name.

### Export a scene to Canvas

Turn a scene into an Obsidian canvas, to plan around it.

1. Run **Anvil-Landmarks: Export scene to Canvas**, or, in the scene's tab, use
   **Export scene to Canvas** in the toolbar's **More** menu.
2. Give it a **Name**. Choose whether to bring the **Layers** shown now and the
   **Tours** (as arrows from stop to stop), and whether to **Open it**. Select
   **Export**.

The canvas is saved to the `Exports` folder. The picture is at its full size, each area
is a group round its outline, and each landmark is a card where it is. A note
landmark's card is its note. Landmarks on hidden layers are left out.

### Make a scene from a canvas

Lay a canvas out over a map, then turn it into a scene.

1. Open the canvas and run **Anvil-Landmarks: Import scene from Canvas**. Or
   right-click the canvas in the file list and choose **Import scene from Canvas**.
2. A new note with the scene is made beside the canvas, and opens.

The biggest picture becomes the scene's picture. Other pictures become layers, groups
become areas, cards become landmarks, and arrows become tours.

## Icons and colors

### Choose an icon

A landmark's icon can be one of Obsidian's icons, an emoji, a character from a font you
imported with Anvil-Tools, or a picture of your own (SVG, PNG, JPEG, GIF, WebP, AVIF or
BMP).

1. In the editor, select the landmark, and select the smiley button beside **Icon**.
2. The glyph picker opens. Find an icon and select it.
3. Select **Save**.

You can also type an icon: `lucide:anchor` for one of Obsidian's icons, an emoji, or
`image:Icons/tower.png` for a picture in your vault. The glyph picker also opens from a
travel mode's icon in Settings, and from **Choose landmark icon** on a note
landmark.

### Use your saved colors

Every color field offers the named colors you keep, the same palette shared by every
Anvil plugin.

1. Add colors in **Settings → Anvil-Landmarks → Colors** with **+**, and name them.
2. In any color field (a landmark's color, the style, a grid), pick a named color from
   the top of the picker.
3. Change the color in Settings later, and every scene using it follows.

A scene keeps the color itself too, so it still looks right if copied to another vault.
Deleting a color from the palette keeps every scene's style as it was.

To take your named colors to another vault, select **Export** beside **Export and
import colors**, at the end of the Colors list. A file is saved in the `Exports` folder.
In the other vault, select **Import…** there and choose it. Importing adds the colors
that vault lacks; one whose name it uses for another color comes in as "Name
(imported)", so nothing there changes.

## Settings

Open **Settings → Anvil-Landmarks**. Settings are grouped as below, in the order they
appear. The lists of things you make (units, travel modes, terrains and grid presets)
each end with their own **Export and import** row, and each of their rows has icon
buttons: the pencil edits it, the copy duplicates it, and the trash can deletes it,
after asking.

### Viewing and editing

- **Toolbar**: where a scene's toolbar sits. **Over the picture** takes no room;
  **In a strip above it** or **In a strip below it** never covers the picture and also
  shows the pointer's position. Default: Over the picture.
- **Wheel in notes**: in a note, whether the mouse wheel zooms only with Ctrl or Cmd
  held (so the note still scrolls past the scene), or always. In a scene's own tab the
  wheel always zooms. Default: Zoom with Ctrl or ⌘.
- **Middle mouse button**: dragging with the middle button pans the picture, or a
  middle click fits the whole picture, or nothing. Default: Pan.
- **Right mouse button**: dragging with the right button pans the picture, in place of
  the right-click menu, or nothing. Default: Nothing.
- **Open the scene editor as**: Desktop only. **A dialog over Obsidian** closes when
  you're done; **A separate window** can sit beside the note; **A tab** sits among
  your notes. Default: A dialog over Obsidian.

### Style

How landmarks look in every scene. Each one left empty follows your theme. A scene can
change any of these for itself in the editor, and a landmark can have its own.

- **Primary color**: pins, dots, and the outlines of areas and paths. Default: your
  theme's accent color.
- **Background color**: inside pins, behind their icons. Default: your theme's
  background.
- **Pin size**: pins and their icons, the same size on screen at any zoom. Default:
  Medium.
- **Pin shape**: round, a map pin, square, diamond, or a triangle pointing up or down.
  Default: Round.
- **Icon color**: pins' drawn icons. Emoji and pictures keep their own colors.
  Default: your theme's text color.
- **Lift when pointed at**: pins grow a little and cast a deeper shadow when pointed
  at. Default: on.
- **Label text font**: fonts from Anvil-Tools' Import fonts tool come first. Default:
  your theme's interface font.
- **Label text color**: the labels' text. Default: your theme's text color.
- **Label text size**: in pixels. Default: your theme's small text size.
- **Label background color**: behind labels, or none, so they sit on the picture with
  a faint halo. Default: your theme's background.
- **Label shadow**: a soft shadow under labels, or a faint halo with no background.
  Default: on.
- **Label visibility**: when labels show: Always, When pointed at, When clicked, or
  Never. Popups always show the name. Default: Always.
- **Label placement**: where labels sit around their pins: Bottom, or any other side or
  corner. Default: Bottom.

### Box

The box every scene shows in, like a block in Anvil-Layouts. A scene can change any of
these for itself in the editor.

- **Border**: the line around the box, in pixels; 0 for none. Default: 1.
- **Border style**: Solid, Dashed, Dotted, Double, Groove or Ridge. Double, groove and
  ridge need a border of 3 pixels or more. Default: Solid.
- **Border color**: Default: your theme's border color.
- **Corner radius**: how round the corners are, in pixels.
- **Shadow**: None, Soft or Strong; not shown in a scene's own tab. Default: None.
- **Matte**: space between the border and the picture, in pixels. Default: 0.
- **Background**: behind the picture where it doesn't fill the box, and the matte.
  Default: your theme's secondary background.
- **Border picture**: a picture to draw as the border, such as a frame. Default: none.
- **Border picture's corners**: how far in from the picture's edges its corners end, in
  its own pixels (30) or as a share (33%).
- **Border picture's edges**: how the edges fill the sides between the corners:
  Stretch, Repeat, Repeat, fitted, or Repeat, spaced. Default: Stretch.

### Colors

- Your named colors, shared by every Anvil plugin. **+** adds one. Change a color or
  its name here, and everything using it follows. Deleting one asks first, and keeps
  every scene's style as it was.
- **Export and import colors**: **Export** saves your named colors to a file in the
  `Exports` folder; **Import…** adds a file's colors to yours, keeping your own.

### Units

- **+** adds a unit of length, such as a league of 3 mi, or a unit of its own for an
  invented world.
- **Decimal places**: how exactly measurements are written. Automatic shows fewer the
  bigger the number: 3.25 m, 42.6 m, 1,200 km. Default: Automatic.
- **Built-in units**: the units of length that come with the plugin. **Edit…** lets
  you rename them or leave some out of the menus.
- Your own units, each with buttons to edit or delete it.
- **Built-in units of time**: **Edit…** works as for lengths.
- Your own units of time.
- **New unit of time**: **Add…** adds one, such as a watch of 4 h.
- **Export and import units**: **Export** saves your own units and units of time to a
  file in the `Exports` folder; **Import…** adds a file's units to yours.

Renaming a unit keeps the name, plural and symbol it had working: scenes and speeds
written with them still find it, and your units defined from it follow it.

### Travel

- Your travel modes, each with its speed and hours of travel a day. **+** adds one,
  with a speed in any units, such as 3 mph, 30 mi per day or 5 knots. Default: On foot,
  Horse and Riverboat.
- **Export and import travel modes**: **Export** saves them to a file in the `Exports`
  folder; **Import…** adds a file's travel modes to yours.

Renaming a travel mode keeps its old name working in the scenes that list it, and the
terrains' costs for it follow it.

### Terrains

- Your terrains, each with its cost. **+** adds one: ground that slows or speeds
  travel, or that a mode can't cross. Default: Road, Forest, Hills, Swamp, Mountains
  and Water.
- **Export and import terrains**: **Export** saves them to a file in the `Exports`
  folder; **Import…** adds a file's terrains to yours.

Renaming a terrain keeps its old name working for the areas, roads and notes that use
it.

### Grid presets

- **+** keeps a grid's cells, size and style under a name. You can also save a scene's
  grid as a preset from the editor.
- **Built-in presets**: lists the eight built-in grids (squares, graph paper, dot
  paper, isometric dot paper and hexes in a few sizes).
- Your own grid presets.
- **Export and import grid presets**: **Export** saves your own to a file in the
  `Exports` folder; **Import…** adds a file's grid presets to yours.

Importing never changes what you have: a thing you have already is skipped, and one
whose name you use for something else comes in as "Name (imported)". Files exported by
versions before 1.8.0, which held several lists in one `.units.json` file, still
import: each list's **Import…** takes its own part of the file.

### Note properties

- **Prefix**: what every landmark note property starts with. Default: `anv-`. Blank
  for none.
- **On**, **At**, **Area**, **Path** and the rest: each property's own name. Left
  empty, it's the prefix and its name, such as `anv-landmark-on`. Changed, the name it
  had still works in your notes, until **Rename old landmark properties** updates
  them. A name is taken when you leave the field. A name another property has, or one
  with spaces, quotes or `: # [ ] { } ,`, isn't taken, and the row says why.

### Samples

- **Sample scenes**: **Install…** downloads five finished scenes, with their notes,
  into a folder you choose. See [Try the sample scenes](#try-the-sample-scenes).

### Files

- **Use Anvil folder location from Anvil-Tools settings**: on, Anvil-Landmarks uses the
  Anvil folder set in Anvil-Tools, and changing it here changes it for every Anvil
  plugin. Off, it keeps a folder of its own, and its own colors. Grayed out when
  Anvil-Tools isn't installed or is off. Default: on.
- **Anvil folder**: where Anvil-Landmarks keeps drawings (`Drawings`), exports
  (`Exports`) and samples (`Samples`), and reads icon pictures (`Vectors` and
  `Raster`). It's taken when you leave the field. Changing it moves the drawings and
  samples. Default: `Anvil`.

## Commands

Open the command palette (Ctrl+P, or Cmd+P on a Mac) and type "Anvil-Landmarks".
Some commands only appear when they apply, for example when the cursor is in a scene's
block.

| Command | What it does |
|---|---|
| Anvil-Landmarks: Show scene in sidebar | Opens the Anvil sidebar's Landmarks section, on the scene the cursor is in or the scene in the open tab. |
| Show Anvil sidebar | Opens the Anvil sidebar. It's offered by one Anvil plugin at a time, so its name starts with whichever that is. Also the anvil button in the left ribbon. |
| Anvil-Landmarks: Insert scene | Asks for a picture, then writes a scene block for it where the cursor is. |
| Anvil-Landmarks: Open scene in its own tab | Opens the scene the cursor is in, in a tab of its own. |
| Anvil-Landmarks: Edit scene | Opens the scene editor on the scene the cursor is in, or the scene in the open tab. Desktop only. |
| Anvil-Landmarks: Export scene | Saves the scene, with its pictures and drawings, as one file you can share. |
| Anvil-Landmarks: Export scene to Canvas | Makes a canvas from the scene. |
| Anvil-Landmarks: Choose landmark icon | Opens the glyph picker for a note that's placed on a scene. |
| Anvil-Landmarks: Rename old landmark properties | Gives notes from before 1.5.0 the new `anv-landmark-` property names, and updates bases that name the old ones. Asks first. |
| Anvil-Landmarks: Import scene from Canvas | Makes a scene from the open canvas, or one you choose. |
| Anvil-Landmarks: Import scene | Brings in a scene file someone sent you. |

## Using it with the other Anvil plugins

Anvil-Landmarks is part of the Anvil suite, a set of Obsidian plugins by the same
author. Each works on its own; together they share a folder, a look, fonts and colors.
Install them in any order.

- **[Anvil-Tools](https://github.com/Aventhar/anvil-tools)** adds everyday helpers.
  With it:
  - Fonts you bring in with its **Import fonts** tool can be used for landmark labels,
    and their characters can be landmark icons.
  - It holds the shared Anvil folder setting. Anvil-Landmarks follows it unless you
    turn that off.
  - Folding a note's properties as it opens is its job (**Fold properties**), not this
    plugin's.
- **[Anvil-Layouts](https://github.com/Aventhar/anvil-layouts)** lets you design a page
  once and reuse it across notes. With it:
  - A scene's box is styled like a block in Anvil-Layouts.
  - Your named colors are the same palette in both: change one, and both follow.
  - A layout block can show a length from a note in a unit of its choosing, converted
    with this plugin's units, your own included: `distance: 12 mi` shows as 19.3 km.
    Set it in the layout editor, under **Show lengths in**.

All Anvil plugins share:

- **One sidebar.** The Anvil sidebar, in Obsidian's right
  sidebar, has a section from each plugin for the note you're reading: **Landmarks** from
  this one, **Layouts** from Anvil-Layouts (which layout the note uses, and its settings
  to change right there), and **Tools (note)** and **Tools (vault)** from Anvil-Tools. Open it with the anvil button in the left ribbon.
- **One Anvil folder** for everything they make, each kind in its own subfolder.
- **The same pickers** for colors, fonts and glyphs. The glyph picker remembers its
  size, folder and skin tone across plugins.
- **The same look and wording** in settings and dialogs, and the same "Desktop only"
  mark for what doesn't work on phones and tablets.

## On phones and tablets

Scenes work by touch on phones and tablets. You can:

- Pinch to zoom and drag to pan.
- Tap a landmark for its popup.
- Switch views, show and hide layers, and use the scene sidebar.
- Measure, use study mode, take tours, compare before and after, and clear fog.
- Resolve and reopen review comments.
- Type or change a scene's block, and a note's `anv-landmark-` properties, by hand.

Desktop only:

- The scene editor, and so placing and dragging landmarks, adding layers, overlays,
  views and tours there.
- Drawing.
- Calibrating a scale.
- The **Open the scene editor as** setting.

## Troubleshooting

**The scene shows "The picture … isn't in the vault".**
The name after `picture:` doesn't match a file. Check the spelling and the extension
(`.png`, `.jpg`), or use the picture's full path, such as `Maps/My map.png`.

**I typed a block but I only see text.**
Check that the first line is exactly three backticks followed by `anvil-landmarks`,
and that the block ends with a line of three backticks. In live preview, move the
cursor out of the block to see the scene.

**A box under the scene says "This scene can't be shown".**
Something in the block stops it from being read. The box lists what, with the line it's
on, such as "picture: is missing". A common cause is indentation: lines that belong to a
landmark must be indented with spaces, all by the same amount. "The block can't be read
as settings" usually means a missing colon or an uneven indent.

**A line under the scene says "1 thing in this scene was skipped".**
The scene shows, but part of the block was ignored. Select the line to see what and
why, such as a color it couldn't read, or a key it doesn't know. Saving in the editor
leaves skipped parts out, and asks first.

**The scene says its landmarks may sit in the wrong places.**
The picture's size has changed since the scene was made (for example, you replaced it
with a bigger copy). Positions are in picture pixels, so they no longer match. Use the
original picture, or in the editor, select **Scene settings** and use **Use the picture's
size**, then move the landmarks.

**My note doesn't show up on the scene.**
Check that `anv-landmark-on` links to the note that holds the scene, and that the note's
first scene is the one you mean. The note needs exactly one of `anv-landmark-at`,
`anv-landmark-area` or `anv-landmark-path`. In the editor, the **Landmarks** list says how many
notes name the scene but can't be placed, and why.

**A landmark doesn't show.**
It may be on a hidden layer, under fog, set to show only at some zooms, or outside the
picture. Check its **On layer** and **Zoom visibility** in the editor, and the scene's view.

**A window says "there's no such note" or "it has no scene".**
The note after `show:` must exist and hold a scene. Use its exact name in double square
brackets, in quotes: `show: "[[Saltmarsh]]"`.

**A window says no landmark goes by a name.**
The name after `focus:` must match a landmark's label, one of its other names, or its
id. The window shows the whole picture until it matches.

**There's no Edit scene button.**
The scene editor is Desktop only, so the pencil doesn't show on phones and tablets.
Windows onto another note's scene can't be edited either: open the scene's own note.

**Measurements are in pixels, or travel times don't show.**
The scene has no scale yet. See [Give a scene a scale](#give-a-scene-a-scale). Travel
times also need the scene's travel modes turned on in **Scene settings**.

**The sidebar says "Show the scene first".**
Measuring, study and tours from the sidebar work on a scene that's showing. Scroll to
the scene in its note, or open it in its own tab.

**The fog button opens a tab.**
That's expected. Fog is cleared in a scene's own tab.

**Saving says some landmark notes or drawings couldn't be saved.**
The note or file may have been moved, deleted, or be open for editing elsewhere. Check
it's there, then save again. The editor keeps your changes.

## What it changes in your vault

Anvil-Landmarks changes your notes only when you ask it to:

- **Saving in the scene editor** writes that scene's block, and the `anv-landmark-`
  properties of note landmarks you changed. If the block changed since the editor read
  it, it asks before overwriting.
- **Resolve** or **Reopen** in a comment's popup writes its status, in the block or the
  note.
- **Clearing fog** writes the fog layer's list of cleared areas, and brushing saves its
  strokes to a file.
- **Changes in the scene sidebar** (views, layers, the default view) are written into
  the scene's block.
- **Moving a note landmark in a base** rewrites its `anv-landmark-at`.
- **Choose landmark icon** writes that note's `anv-landmark-icon`.
- **Renaming or moving a note** that windows show changes their `show:` lines to
  match, as Obsidian does for links outside code blocks.
- **Rename old landmark properties** renames notes' `landmark-` properties to
  `anv-landmark-`, and the same names in your bases, after asking. Writing to a note
  for any of the reasons above also renames its old properties.
- **Import scene**, **Import scene from Canvas**, **Create note** and installing the
  samples add new notes. A file already there is never replaced.

It creates files in the Anvil folder, `Anvil` unless you change it:

- `Drawings`: drawings and fog strokes, as SVG pictures.
- `Exports`: exported scenes, canvases, and units and terrains.
- `Vectors` and `Raster`: icon pictures an imported scene brings in.
- `Samples`: the sample scenes, if you install them there.
- `Palettes/palette.json`: your named colors, shared with the other Anvil plugins.

Your settings are kept in the plugin's own folder, as for any plugin.

**Internet:** Anvil-Landmarks connects to the internet only when you select
**Install…** under **Sample scenes**. It then downloads the sample files from this
project on GitHub, for the version you have, and checks each file before installing it.
It sends nothing about you or your vault, and pictures always come from your vault,
never the web. A scene someone sends you is data, not code: it can't run anything.

## Getting help

Report a problem or suggest an idea on
[GitHub Issues](https://github.com/Aventhar/anvil-landmarks/issues/new/choose). The
forms ask for:

- Where the problem is (viewing, the editor, layers, measuring, and so on).
- What happened, and what you expected.
- The steps to make it happen. Starting from one of the sample scenes is ideal.
- Your Anvil-Landmarks version (**Settings → Community plugins**) and Obsidian
  version (**Settings → General**), and your device.
- Other Anvil plugins you have, with their versions.
- The scene's block, if it's about one scene. Leave out anything private.
- On desktop, any red lines mentioning Anvil-Landmarks in the developer console
  (**View → Toggle Developer Tools → Console**).

For questions about Obsidian itself, use the [Obsidian forum](https://forum.obsidian.md).

## More

- [Reference](docs/REFERENCE.md): every feature in detail, the block's keys, and notes
  for developers.
- [DESIGN.md](DESIGN.md): how and why it's built the way it is.
- [CONTRIBUTING.md](CONTRIBUTING.md): how to contribute.
- [The sample scenes](examples/README.md): what each one shows.
- [License](LICENSE): MIT.
- The other Anvil plugins: [Anvil-Layouts](https://github.com/Aventhar/anvil-layouts)
  and [Anvil-Tools](https://github.com/Aventhar/anvil-tools).
