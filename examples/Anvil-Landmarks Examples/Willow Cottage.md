---
tags: [landmarks-sample]
---
A floor plan as a home's manual. Each room is an area landmark, and the things you
hunt for when something goes wrong (the fuse box, the water shutoff, the spare keys)
are points on the plan.

- **Calibrated**: the front wall, end to end, is 36 feet. That one line gives the
  scale, 40 px = 1 ft, so the ruler and area tools measure in feet: will the sofa fit
  under the window, how much flooring for the bedroom.
- **Grid**: a grid layer of one-foot squares, with a heavier line every five feet.
  Its size is in feet, so it follows the scale.
- **Wiring** is a layer over the plan: sockets, lights and the circuits back to the
  fuse box. The **Electrics** view shows it, and **Plan** hides it again.

```anvil-landmarks
picture: Anvil-Landmarks Examples/Attachments/scenes/willow-cottage.svg
size: 1520 x 960
scale: 40 px = 1 ft
calibrated: 40,40 1480,40 = 36 ft
units: ft
layers:
  - name: Grid
    grid: square 1 ft
    major: 5
    opacity: 0.3
  - name: Wiring
    image: Anvil-Landmarks Examples/Attachments/scenes/willow-cottage-wiring.svg
    hidden: true
landmarks:
  - area: 40,40 760,40 760,520 40,520
    label: Living room
  - area: 760,40 1480,40 1480,520 760,520
    label: Kitchen
  - area: 40,520 640,520 640,920 40,920
    label: Bedroom
  - area: 640,520 1000,520 1000,920 640,920
    label: Bathroom
  - area: 1000,520 1480,520 1480,920 1000,920
    label: Utility room
  - at: 1440, 640
    label: Fuse box
    icon: lucide:zap
  - at: 1130, 100
    label: Water shutoff, under the sink
    icon: lucide:droplet
  - at: 1420, 585
    label: Boiler
    icon: lucide:flame
  - at: 80, 260
    label: Spare keys, hook by the door
    icon: lucide:key
views:
  Plan: [Grid]
  Electrics: [Grid, Wiring]
```
