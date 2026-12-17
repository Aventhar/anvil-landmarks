---
tags: [landmarks-sample]
---
A photograph to study. The landmarks are the Moon's great dark plains, the *maria*,
and five craters you can see with binoculars. Each mare also answers to its English
name: "Sea of Tranquillity" counts as right for Mare Tranquillitatis.

In **study mode** the labels hide and the scene asks instead: where is Mare Crisium?
what's this crater? Nothing here was set up for studying; any scene with labeled
landmarks can be studied.

- **Scale**: the Moon's disc is 1590 pixels across and the Moon is 3,475 km wide, so
  1590 px = 3475 km. Distances are right near the middle; towards the edge the
  surface curves away and they come out short.
- The photograph is by Gregory H. Revera, from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:FullMoon2010.jpg),
  licensed [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), resized to
  1920 pixels wide.

```anvil-landmarks
picture: Anvil-Landmarks Examples/Attachments/photos/moon.jpg
size: 1920 x 1825
scale: 1590 px = 3475 km
units: km
height: 560
landmarks:
  - at: 880, 450
    label: Mare Imbrium
    aliases: [Sea of Showers, Sea of Rains]
  - at: 420, 760
    label: Oceanus Procellarum
    aliases: [Ocean of Storms]
  - at: 1330, 560
    label: Mare Serenitatis
    aliases: [Sea of Serenity]
  - at: 1420, 860
    label: Mare Tranquillitatis
    aliases: [Sea of Tranquillity]
  - at: 1680, 840
    label: Mare Crisium
    aliases: [Sea of Crises]
  - at: 1600, 1080
    label: Mare Fecunditatis
    aliases: [Sea of Fertility]
  - at: 1390, 1200
    label: Mare Nectaris
    aliases: [Sea of Nectar]
  - at: 780, 1080
    label: Mare Nubium
    aliases: [Sea of Clouds]
  - at: 470, 1050
    label: Mare Humorum
    aliases: [Sea of Moisture]
  - at: 755, 1380
    label: Tycho
    icon: lucide:target
  - at: 800, 660
    label: Copernicus
    icon: lucide:target
  - at: 580, 640
    label: Kepler
    icon: lucide:target
  - at: 568, 437
    label: Aristarchus
    icon: lucide:target
  - at: 1090, 270
    label: Plato
    icon: lucide:target
```

## Test yourself

A window onto the scene above, opened in study mode: `study: where` names a sea or a
crater and you click where it is. A window like this can end a lesson in any note.

```anvil-landmarks
show: "[[Seas of the Moon]]"
study: where
height: 420
```
