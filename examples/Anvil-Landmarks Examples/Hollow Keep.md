---
tags: [landmarks-sample]
---
The keep the river lord Aldric Vane held against the Five Ports in 1041 AF, drawn as a plan for the night the party goes in. Each room is an area landmark; the well, the breach and the traps are points.

- **Calibrated**: the north wall, tower to tower, is 170 feet. That one line gives the scale, 40 px = 5 ft, so the ruler and area tools measure in feet.
- **Grids**: two grid layers of 5-foot squares. The **Players** view draws them as dots, dot paper under the miniatures; the **GM** view as lines with a heavier one every 20 feet. Their size is in feet, so they follow the scale.
- **Secrets** is a layer over the plan, for the GM: the tunnel from the granary to the breach, the pit under the gatehouse and Vane's hidden stair. Its three landmarks belong to the layer and hide with it.
- [[The Granary]] and [[The West Gate]] are notes that place themselves on this plan with their own properties, an area and a point. That's what makes them **note landmarks**: Bases can list them like any other note.
- **Tour**: press the route button above the plan for the way in, stop by stop, with Back and Next (or the left and right arrow keys).

```anvil-landmarks
picture: Anvil-Landmarks Examples/Assets/scenes/hollow-keep-plan.svg
size: 1600 x 1240
scale: 40 px = 5 ft
calibrated: 120,120 1480,120 = 170 ft
units: ft
look:
  color: "#7a1f1a"
  label-color: "#f4ecd8"
  label-background: "#2b2118"
layers:
  - name: Dots
    grid: dots 5 ft
    color: "#5c4a32"
    opacity: 0.55
  - name: Squares
    grid: square 5 ft
    color: "#5c4a32"
    major: 4
    opacity: 0.35
    hidden: true
  - name: Secrets
    image: Anvil-Landmarks Examples/Assets/scenes/hollow-keep-secrets.svg
    hidden: true
landmarks:
  - area: 400,120 1100,120 1100,360 400,360
    label: Great Hall
  - area: 120,120 400,120 400,400 120,400
    label: Chapel
  - area: 120,400 400,400 400,780 120,780
    label: Barracks
  - area: 400,360 1200,360 1200,840 400,840
    label: Courtyard
  - area: 660,840 940,840 940,1080 660,1080
    label: Gatehouse
  - area: 1100,840 1480,840 1480,1080 1100,1080
    label: Stables
  - area: 1480,0 1565,35 1600,120 1565,205 1480,240 1395,205 1360,120 1395,35
    label: Vane's tower
  - at: 960, 700
    label: Well
    icon: lucide:droplet
  - at: 1080, 240
    label: Hearth
    icon: lucide:flame
  - path: 1260,700 1100,760 900,900 600,900 260,880 150,880
    label: The granary tunnel
    layer: Secrets
  - at: 800, 1000
    label: Pit trap, 20 ft deep
    icon: lucide:triangle-alert
    layer: Secrets
  - at: 1240, 420
    label: Vane's hidden stair
    icon: lucide:key
    layer: Secrets
views:
  Players: [Dots]
  GM: [Squares, Secrets]
tours:
  - name: The way in
    zoom: 120%
    stops:
      - stop: "[[The West Gate]]"
        text: The breach. The rubble is loose, and anyone climbing it is heard on the walls.
      - stop: Courtyard
        text: Open ground under the walls. The captain fights up there, never down here.
      - stop: Well
        text: Still sweet. The garrison didn't die of thirst.
      - stop: Great Hall
        text: Vane's table, laid for a feast nobody ate.
      - stop: "[[The Granary]]"
        text: Empty sacks, and a draft from under the floor.
      - Vane's tower
```
