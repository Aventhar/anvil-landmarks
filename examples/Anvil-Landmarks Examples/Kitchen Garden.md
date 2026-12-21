---
tags: [landmarks-sample]
---
A plan of the vegetable garden, drawn to scale: 50 px = 1 m. The beds are area
landmarks in the block below.

Two of the landmarks aren't in the block at all. [[Tomatoes]] and [[Rhubarb]] are
notes that place themselves on this scene with their own properties: open either one
and look at `anv-landmark-on` and `anv-landmark-at`. That's what makes them **note landmarks**.
They show up here like any other landmark, and Bases can list them like any other note:
every plant in the garden, what needs feeding this week, what's been harvested.

The block also has a **tour**: press the route button above the picture for a walk
round the garden, stop by stop, with Back and Next (or the left and right arrow keys).

```anvil-landmarks
picture: Anvil-Landmarks Examples/Attachments/scenes/kitchen-garden.svg
size: 1600 x 1100
scale: 50 px = 1 m
units: m
landmarks:
  - area: 120,110 660,110 660,270 120,270
    label: Onions and garlic
  - area: 120,320 660,320 660,480 120,480
    label: Beans
  - area: 120,650 660,650 660,810 120,810
    label: Roots
  - area: 120,860 660,860 660,1020 120,1020
    label: Salads
  - area: 950,90 1330,90 1330,340 950,340
    label: Greenhouse
  - area: 1260,650 1540,650 1540,840 1260,840
    label: Shed
  - at: 1440, 460
    label: Apple tree
    icon: lucide:apple
  - at: 1370, 310
    label: Water butt
    icon: lucide:droplet
  - at: 1400, 945
    label: Compost bays
    icon: lucide:recycle
tours:
  - name: Garden walk
    zoom: 150%
    stops:
      - stop: Greenhouse
        text: Seedlings start here in March, and the tomatoes stay all summer.
      - stop: Water butt
        text: Rain off the greenhouse roof. Fill the cans here, not from the tap.
      - stop: "[[Tomatoes]]"
        text: A note landmark, placed by the note's own properties.
      - Apple tree
      - stop: Compost bays
        text: Left bay is filling, right bay is ready to use.
      - Shed
```
