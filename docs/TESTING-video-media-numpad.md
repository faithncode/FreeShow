# Test checklist: video convert, media folders, singer alert, Mac numpad

## 1. Convert video (ProRes and other formats the player can't decode)
- [ ] Play a ProRes `.mov`. It shows "Unsupported video! Right click it and choose Convert video". Nothing is converted or downloaded automatically.
- [ ] Right click the video card > **Convert video**. It converts, then toasts "converted".
- [ ] A new file `name (converted).webm` (with alpha) or `.mp4` appears next to the original. Refresh the folder if needed.
- [ ] The converted file plays. Converting again creates `(converted) (2)`, never overwrites.
- [ ] Converting an already playable video toasts "already playable".
- [ ] Select several videos, then Convert video. All are processed in turn.
- [ ] Without ffmpeg installed, you get the "no ffmpeg" toast.

## 2. Media folders
- [ ] Drag an image from Downloads into a linked media folder. It is copied into that folder and shows up.
- [ ] Dropping a file already in the folder doesn't duplicate it. A same-name file from elsewhere becomes `name (2).ext`.
- [ ] Every folder defaults to **Custom** sort (check the sort menu).
- [ ] Drag a card onto another card. It lands before or after the target (left or right half in the grid, top or bottom half in the list).
- [ ] After a reorder the list does not scroll to top, and nothing refreshes or flashes (only the two moved cards may flicker).
- [ ] Reload the app. The custom order persists.
- [ ] Switch to Name or Date sort and back to Custom. The order is still kept.
- [ ] Dragging a card into a slide or the output still works normally.

## 3. Clipboard import (menu > Import > Clipboard)
- [ ] It follows the New Show settings: auto groups, format text, max lines per slide, auto shortcuts.
- [ ] Compare against New Show > From clipboard with the same text. The result should match.

## 4. Singer alert (stage request)
- [ ] The alert shows the shortcut key (Q W E R T Y U I O P [ ] for verses, A chorus, S intro, B bridge), not a number.
- [ ] The key is the same whether the request comes from the phone or the numpad.
- [ ] The alert time and the peek time both follow Settings > peek duration (try 3 s and 15 s). Nothing is fixed at 7 s.

## 5. Mac numpad (needs hardware)
- [ ] macOS asks for Input Monitoring permission (System Settings > Privacy & Security). Allow it.
- [ ] Settings > Connection > Numpad: the separate numpad is detected.
- [ ] Pressing numpad keys triggers singer requests, and the alert shows the mapped shortcut key.
- [ ] The main keyboard is unaffected.
- Untested with real hardware so far.

## Commits
- 1270f6bb, a360435b: Mac numpad over HID, alert key
- e1c74dc1, c266c11e: video conversion (now explicit via Convert video)
- 6a7c9dc5: drop files into a media folder, custom order, clipboard import
- 96d8e6b4, a3f6f878: singer alert key and duration
- d8da9acf, 412d2722, 2de2e6d8, 5c890500, ec5d12a8: reorder fixes, Custom default, scroll and flash
