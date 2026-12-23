---
tags: [landmarks-sample]
---
A coast for a tabletop campaign: three towns, a ruined keep, a marsh nobody crosses twice and a lighthouse on its rock. The map is the picture. The towns, the forest, the marsh and the old coast road are its landmarks, each a click away from its own note.

- **Scale**: 10 miles is 200 pixels on this map, so the scene's scale is 100 px = 5 mi. Measure a ride along the road and the travel modes say how long it takes.
- **Terrain**: the Thornwood is forest, Cinder Marsh is swamp and the Old Coast Road is a road 30 px wide, each named with `terrain:`. A measured route counts each stretch at its terrain's cost: twice as long through the forest (three times on a horse), half along the road. A horse can't cross the marsh at all, and the measure says so. Terrains and their costs are in Settings, under Travel.
- **GM notes** is a layer over the map, hidden from players: the bog-wight patrols, the smugglers' cave and their route out to Lantern Rock. Its two landmarks belong to that layer and hide with it. The **Player** and **GM** views switch between the two.
- [[Port Halloway]] and [[Lantern Rock]] have notes of their own. The other places are block landmarks: a label and an icon, no note until one is needed.
- **Frame**: an old map's border, a picture with a see-through middle, laid over the map as a picture layer that's on top (over the areas and paths, under the pins) and stretched over the whole map. Every view shows it.
- **Overlays**: a compass rose (a picture of its own) and the built-in scale bar stay in their corners as you zoom and pan, set in from them clear of the frame (`at: top right 72, 66`); the scale bar picks a round length for the zoom.
- **Look**: rust red for the pins' rings, and dark labels on parchment, set for this scene alone in `look:`. The forest, the marsh and the road take their terrains' colors.
- **Fog**: what the players haven't seen yet. The party came ashore at Port Halloway and walked the coast road to Ashbury, through the edge of the Thornwood, so that's what's clear; the places under the fog hide with it. The **Player** view shows the fog; the GM view doesn't. In the scene's own tab, the toolbar's cloud button clears it: click an area such as Cinder Marsh to clear it all, or brush the fog away as the party explores.
- **Hexes**: a grid layer of 5-mile hexes with a coordinate in each, for the GM's notes on the map. Its size is in miles, so it follows the scale. Only the **GM** view shows it.
- **Arrival dates**: with Anvil-Chronicles, a measured route says the day each travel mode arrives, in the Reckoning of the Reach (`calendar:`). Leave Port Halloway on 1 Thawmoot 1042 AF and see when you'd reach Hollow Keep.
- **Box**: the scene hangs in a gilded frame with a dark matte and a shadow, set in `look:` with `border-picture:`.
- **Views**: **Player** shows the map under its fog, with its compass and scale bar, **GM** shows everything, the GM notes and the hexes, and **Handout** is the bare framed map, overlays and all hidden, to share.
- **Links**: open any landmark's popup and select the chain button to copy a link to it. Paste it in any note, or outside Obsidian: it opens the map in its own tab, zoomed in on that place and ringed.

```anvil-landmarks
picture: Anvil-Landmarks Examples/Assets/scenes/ashen-reach.svg
size: 2000 x 1400
scale: 100 px = 5 mi
units: mi
travel: [On foot, Horse, Riverboat]
calendar: Reckoning of the Reach
look:
  color: "#a33b2a"
  label-color: "#3f3426"
  label-background: "#f4ecd8"
  border: 22
  shadow: strong
  matte: 10
  background: "#3a2410"
  border-picture: Anvil-Landmarks Examples/Assets/scenes/gilded-frame.svg
  border-slice: "40"
layers:
  - name: Hexes
    grid: hex 5 mi flat
    color: "#5c3d14"
    labels: true
    opacity: 0.35
    hidden: true
  - name: Frame
    image: Anvil-Landmarks Examples/Assets/scenes/ashen-reach-frame.svg
    on-top: true
    size: picture
  - name: GM notes
    image: Anvil-Landmarks Examples/Assets/scenes/ashen-reach-gm.svg
    hidden: true
  - name: Fog
    fog: Anvil-Landmarks Examples/Assets/scenes/ashen-reach-fog.svg
    cleared: [The Thornwood]
    color: "#2b2219"
    soft: 40
    hidden: true
landmarks:
  - at: 990, 925
    label: Port Halloway
    link: "[[Port Halloway]]"
    icon: lucide:anchor
  - at: 820, 555
    label: Greyford
    icon: lucide:house
  - at: 420, 975
    label: Ashbury
    icon: lucide:house
  - at: 600, 295
    label: Hollow Keep
    icon: lucide:castle
  - area: 230,620 330,520 480,500 640,540 720,650 680,800 540,880 360,860 250,770
    label: The Thornwood
    terrain: Forest
  - area: 1010,470 1210,455 1270,560 1190,660 1040,650 980,560
    label: Cinder Marsh
    terrain: Swamp
  - path: 420,980 520,1030 600,1035 680,1015 860,975 990,930
    label: Old Coast Road
    terrain: Road
    width: 30
  - at: 1140, 800
    label: Smugglers' cave
    icon: lucide:skull
    layer: GM notes
  - at: 540, 1035
    label: Ambush on the road
    icon: lucide:swords
    layer: GM notes
overlays:
  - name: Compass
    image: Anvil-Landmarks Examples/Assets/scenes/ashen-reach-compass.svg
    at: top right 72, 66
    width: 80
  - name: Scale bar
    scale-bar: true
    at: bottom left 72, 62
views:
  Player:
    layers: [Frame, Fog]
    overlays: [Compass, Scale bar]
  GM:
    layers: [Hexes, Frame, GM notes]
    overlays: [Compass, Scale bar]
  Handout:
    layers: [Frame]
    overlays: []
```

## Halloway Bay

A second scene in the same note: a sea chart of the bay between Port Halloway and Lantern Rock. It's named `harbor` with `id:` (**Multi-scene link identifier** in the editor), so links can pick it out with a #: `[[The Ashen Reach#harbor]]`. A link without a # still means the map above.

- [[Lantern Rock]] is one note on both scenes: its `anv-landmark-on` and `anv-landmark-at` are lists, matched by order, one entry for the map and one for the chart.
- [[Port Halloway]] has a window onto this chart, by its name.
- The chart has its own scale, 100 px = 3 mi, from its scale bar. Measure the channel out past the Teeth.

```anvil-landmarks
id: harbor
picture: Anvil-Landmarks Examples/Assets/scenes/halloway-bay.svg
size: 1600 x 1000
scale: 100 px = 3 mi
units: mi
travel: [On foot, Horse, Riverboat]
look:
  color: "#a33b2a"
  label-color: "#3f3426"
  label-background: "#f4ecd8"
landmarks:
  - at: 220, 300
    label: Port Halloway
    link: "[[Port Halloway]]"
    icon: lucide:anchor
  - area: 620,470 641,428 701,396 760,385 819,396 879,428 900,470 879,512 819,544 760,555 701,544 641,512
    label: The Teeth
    aliases: [Halloway Teeth]
    icon: lucide:triangle-alert
  - path: 230,520 380,600 560,640 760,610 960,560 1130,560 1260,620 1600,760
    label: Halloway Channel
  - at: 1190, 250
    label: Wreck of the Merrow
    icon: lucide:skull
```
