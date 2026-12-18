---
tags: [landmarks-sample]
---
A design review on a screenshot. Each numbered landmark is a comment pinned where it
applies, so nobody has to describe "the button on the right, under the box".

The **Version 2** layer is the revised screen, laid over the first. Switch between the
**Version 1** and **Version 2** views to see which comments the revision answers, or
press the **compare** button above the picture: one version each side of a divider
you drag across the screen. Add `compare: Version 1 | Version 2` to the block to open
it that way.

Each comment has a number and a status. Version 2 deals with the first four, so
they're **resolved**: faded, with a check. The fifth, about the logo, is still open. Open a comment's popup to resolve or reopen
it, and use the scene sidebar to count what's open or hide what's resolved.

Fernway is a made-up shop, drawn for this example.

```anvil-landmarks
picture: Anvil-Landmarks Examples/Attachments/scenes/checkout-v1.svg
size: 1280 x 800
layers:
  - name: Version 2
    image: Anvil-Landmarks Examples/Attachments/scenes/checkout-v2.svg
    hidden: true
landmarks:
  - at: 1000, 592
    label: White on pale green fails contrast. Darken the button, and say the amount.
    icon: lucide:message-circle
    status: resolved
    number: "1"
  - at: 1100, 355
    label: Does the total include VAT? Say so under it.
    icon: lucide:message-circle
    status: resolved
    number: "2"
  - at: 211, 291
    label: Quantity buttons are too small to tap. 44 px at least.
    icon: lucide:message-circle
    status: resolved
    number: "3"
  - at: 940, 444
    label: The promo code box has no label.
    icon: lucide:message-circle
    status: resolved
    number: "4"
  - at: 140, 80
    label: The logo should lead back to the shop.
    icon: lucide:message-circle
    status: open
    number: "5"
views:
  Version 1: []
  Version 2: [Version 2]
```
