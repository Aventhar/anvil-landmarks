---
tags: [landmarks-sample]
anv-landmark-on: "[[Hollow Keep]]"
anv-landmark-area: "1200,400 1480,400 1480,780 1200,780"
---
Where the siege was lost: the last sacks were opened on 26 Mistfall 1041 AF, and two days later Vane's banner came down. The sacks are still here, empty, and there's a draft from under the floor.

This note marks an **area** on [[Hollow Keep]] rather than a point: `anv-landmark-area` traces the room's corners, and `anv-landmark-on` names the scene.

A window onto the plan, focused on this note's own landmark, kept small and to the left with `view-size` and `align`:

```anvil-landmarks
show: "[[Hollow Keep]]"
focus: The Granary
zoom: 0.8
view: GM
view-size: 460 x 300
align: left
```
