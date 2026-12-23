---
tags: [landmarks-sample]
---
The surveyor's plan of Port Halloway the year before the Ashen Fire, with the plan of the town as it was rebuilt laid over it as a layer. Each numbered landmark is one of the Harbor Hall's orders for the rebuilding, pinned where it applies.

Switch between the **Before the fire** and **Rebuilt** views, or press the **compare** button above the picture: one plan each side of a divider you drag across the town. This block opens that way, because it says `compare: Before the fire | Rebuilt`.

Each order has a number and a status. The rebuilt town carries out the first five, so they're **resolved**: faded, with a check. The last two are still open. Open an order's popup to resolve or reopen it, and use the scene sidebar to count what's open or hide what's resolved.

```anvil-landmarks
picture: Anvil-Landmarks Examples/Assets/scenes/halloway-1038.svg
size: 1600 x 1000
layers:
  - name: Rebuilt
    image: Anvil-Landmarks Examples/Assets/scenes/halloway-1041.svg
    hidden: true
landmarks:
  - at: 1110, 300
    label: Rebuild the new town in brick, on straight streets.
    icon: lucide:message-circle
    status: resolved
    number: "1"
  - at: 873, 520
    label: A firebreak along the river. Nothing built within twenty yards of the water.
    icon: lucide:message-circle
    status: resolved
    number: "2"
  - at: 830, 260
    label: A second bridge, in stone, so the old town can still be reached if one burns.
    icon: lucide:message-circle
    status: resolved
    number: "3"
  - at: 1176, 500
    label: A cistern at every other corner.
    icon: lucide:message-circle
    status: resolved
    number: "4"
  - at: 1450, 145
    label: The rope walks, where the fire started, go outside the town.
    icon: lucide:message-circle
    status: resolved
    number: "5"
  - at: 1100, 632
    label: The tannery is still timber, and still by the water.
    icon: lucide:message-circle
    status: open
    number: "6"
  - at: 420, 225
    label: The Harbor Hall's roof is thatch. Slate before winter.
    icon: lucide:message-circle
    status: open
    number: "7"
views:
  Before the fire: []
  Rebuilt: [Rebuilt]
compare: Before the fire | Rebuilt
```
