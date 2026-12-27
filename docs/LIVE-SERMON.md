# Live Sermon files

One `.sermon` file holds the sermon presentation (the real PPTX) and the animations for its slides. The media team imports it like a PowerPoint.

## Use
1. Import, **Live Sermon**, choose the `.sermon` file. Dropping the file on a project works as well.
2. Read the report: how many slides are ready, how many are animated, and which ones are shown as normal slides.
3. Settings, Outputs: turn on **Live Sermon animations** for the outputs that should be animated. It is off by default, so every other output shows the normal slides.
4. Click slides as usual.

## Fallback
The slides come from the normal Sermon PPT import and stay editable. The animation is drawn over them, so the normal slide is always ready under it.

| What is wrong | What happens |
|---|---|
| The presentation in the file is missing or damaged | Nothing is imported, and a message says why |
| The font or a shared animation picture is damaged | The slides are imported without animations |
| One animation is wrong, or has other words than its slide | Only that slide is without animation |
| A slide is edited in FreeShow | That slide is shown as the normal slide, with the new words |
| A picture cannot be loaded, or loading takes over 8 seconds | The normal slides are shown |
| The text does not fit at full size | That slide is shown as the normal slide |
| Something looks wrong during a service | Turn off **Live Sermon animations** for that output |

## The file
A zip with `sermon.json` and a flat `files` folder (`.pptx`, pictures, one font). Every file is listed with its size and SHA-256. It is only data: programs and web pages in it are ignored. See `src/common/sermonFile.ts`.

Camera shots (`shot`) are kept with the slide, but FreeShow does not use them yet.
