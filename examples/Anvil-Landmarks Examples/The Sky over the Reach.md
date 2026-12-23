---
tags: [landmarks-sample]
---
The winter sky as the Reach's sailors learn it: five constellations and three bright stars to steer by. Each answers to the names it goes by along the coast, too: "the Harbor Star" counts as right for the Halloway Star.

In **study mode** the labels hide and the scene asks instead: where is the Ship? what's this star? Nothing here was set up for studying; any scene with labeled landmarks can be studied.

```anvil-landmarks
picture: Anvil-Landmarks Examples/Assets/scenes/sky-of-the-reach.svg
size: 1600 x 1600
look:
  color: "#c7a35a"
  label-color: "#f4ecd8"
  label-background: "#0d1424"
  background: "#05070f"
landmarks:
  - area: 470,300 690,300 700,540 500,560
    label: The Lantern
    aliases: [The Lamp]
  - area: 950,400 1210,400 1220,560 1150,640 990,640
    label: The Ship
    aliases: [The Merrow]
  - area: 730,770 1010,770 1010,990 730,990
    label: The Weaver
    aliases: [The Spider]
  - area: 350,820 650,820 650,930 350,930
    label: The Crown
    aliases: [The Old Kings' Crown]
  - area: 1050,1010 1330,1010 1330,1210 1050,1210
    label: The Hound
  - at: 800, 220
    label: The Halloway Star
    aliases: [The Harbor Star, The North Star]
    icon: lucide:star
  - at: 1290, 760
    label: Ember
    aliases: [The Red Star]
    icon: lucide:star
  - at: 300, 640
    label: Sella's Eye
    aliases: [The Blue Star]
    icon: lucide:star
```

## Test yourself

A window onto the sky above, opened in study mode: `study: where` names a constellation or a star and you click where it is. A window like this can end a lesson in any note.

```anvil-landmarks
show: "[[The Sky over the Reach]]"
study: where
```
