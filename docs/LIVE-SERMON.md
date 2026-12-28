# Live Sermon files

One `.sermon` file holds the sermon presentation (the real PPTX) and the animations for its slides. The media team imports it like a PowerPoint.

## Use
1. Import, **Live Sermon**, choose the `.sermon` file. Dropping the file on a project works as well.
2. Read the report: how many slides are ready, how many are animated, and which ones are shown as normal slides.
3. Settings, Outputs: choose **Live Sermon** for the stream. Other outputs keep the normal slides.
4. Click slides as usual.

## Modes
| Mode | What is shown |
|---|---|
| Normal slides | The PowerPoint slides |
| Animated | The animations, with no place for a camera. Works with the normal overlay |
| Animated with cameras | The animations around a camera. Needs the switcher to follow, see below |

## Camera shots
Every slide has a planned shot. Right-click a slide, **Camera shot**, to see all shots with that slide in them, and choose another. A shot without room for the text at full size cannot be chosen.

The button in the corner of each slide shows its shot. Click it for **No camera**, and again for the planned shot. This does not start the slide.

## Camera page for the switcher
For the person at the switcher, on a computer, tablet or phone on the same network. Turn on **Controller** in Settings, Connection, and open `http://<address of this computer>:5512/camera`.

- It shows the slide that is on the stream, and that slide in every shot.
- **Camera only** (keys 1 to 4): the slide goes away and the camera fills the screen. It stays until another shot is chosen, also over slides without animation. It ends with the sermon, and is not kept when FreeShow is closed.
- Other shots are for the slide that is shown. Tick **Keep my shot for the next slides** to keep one.
- **Planned shot** (key 0) goes back to the plan. **Back to normal** shows the normal slides and overlay.
- The camera pictures are samples, not live.
- It asks for a password. FreeShow makes one by itself: see Settings, Connection, ControlShow, where it can be changed. After five wrong tries that device waits half a minute. Pictures of the output are only sent to devices that have given the password.

## ATEM
Settings, Connection, **ATEM cameras for Live Sermon**: the address of the ATEM, the input of each camera, and a switch. It stays on after a restart, and shows **Connected** or **Not connected**. Not tried on a real ATEM yet: try it outside a service, because it can change program.

- In the ATEM, the SuperSource background is the input with this output of FreeShow, and the output is set to **Animated with cameras**.
- The camera box goes to the shot of the slide. Boxes 2 and 3 are used, 1 and 4 are off meanwhile. Keys, preview and macros are never changed.
- **Camera only:** the box grows until it fills the picture, and then program is cut from the SuperSource to that camera.
- **The next slide you click** does the same backwards: program is cut to the SuperSource with that camera filling the picture, and then the camera moves to the shot of the slide. This also happens if somebody has put one of the four cameras on program on the ATEM.
- Program only changes between the SuperSource and the four cameras. With anything else on program, like black or a video, it is left alone.
- The boxes go back to how they were when it is turned off, with **Normal slides** or **Animated**, and when FreeShow is closed.
- It runs as a process of its own, so a problem with the ATEM never stops the slides. When the ATEM comes back, the right boxes are sent again.
- Do not move the boxes with another program (SuperSource Manager, the separate ATEM link) at the same time, and turn it on in one FreeShow only.

## Control from outside
REST (port 5506) and WebSocket (5505), when the API is on in Settings, Connection:

| Action | Data | |
|---|---|---|
| `sermon_mode` | `mode`: `normal`, `animated` or `camera` | Changes the mode |
| `sermon_layout` | `layout`: an id from `get_sermon_layouts`, or `auto` | Changes the shot of the slide that is shown. The next slide has its planned shot again. `cam1` to `cam4` stay until changed, others do with `hold: true` |
| `get_sermon_layout` | | The mode, the shot, and the camera box in pixels and in ATEM SuperSource numbers |
| `get_sermon_layouts` | | All shots |

Example: `curl -d '{"action":"sermon_layout","layout":"wide"}' -H 'Content-Type: application/json' http://127.0.0.1:5506`


## Make a file
The design skill makes an animation for each point from the finished PPT and the PSD of the week, and gives a `.sermon` file. The designer looks through it: Import, the **+** next to Live Sermon.

1. **Add** the `.sermon` file. (A PPT alone works as well: titles and verses are animated, points are normal slides. Add the plain background for shots with a camera.)
2. **Check**: play every slide, choose another camera shot, or turn an animation off. Enter means "this is right", the arrows move, Ctrl/Cmd+Z goes back. For another animation, ask the skill for that slide.
3. **Save** puts `Title YYYY-MM-DD.sermon` next to the file, never over another one, and lists what will be a normal slide.

Wording is changed in the PPT. Add the corrected PPT on the first step: slides with the same words keep their animation and shot, changed slides become normal slides and are marked. Title pictures always come from the corrected PPT, and are marked as well. Undo in Check brings everything back.

## Fallback
The slides come from the normal Sermon PPT import and stay editable. The animation is drawn over them, so the normal slide is always ready under it.

| What is wrong | What happens |
|---|---|
| The presentation in the file is missing or damaged | Nothing is imported, and a message says why |
| The font, background, subject or small title picture is damaged | The slides are imported without animations |
| One animation is wrong, or has other words than its slide | Only that slide is without animation |
| A slide is edited in FreeShow | That slide is shown as the normal slide, with the new words |
| A title picture cannot be loaded later | Only that slide is shown as the normal slide |
| The font or a shared picture cannot be loaded, or loading takes over 8 seconds | The normal slides are shown, with a message. It is tried again 3 times |
| One slide of a list is edited | All slides of that list are shown as normal slides |
| The text does not fit at full size | That slide is shown as the normal slide |
| An animation is made wrong: small or missing words, words of its own, or it does not start | That slide is shown as the normal slide |
| The words are gone when the movement has ended | The normal slide is shown after about 5 seconds |
| An animation stops answering while it is shown | The normal slide is shown after about 5 seconds |
| Something looks wrong during a service | Choose **Normal slides** |

## The file
A zip with `sermon.json` and a flat `files` folder (`.pptx`, pictures, one font, and a `.html` page for each animated point). Every file is listed with its size and SHA-256. Pages run in a locked frame without network, files or access to FreeShow, and are measured before they are shown (`src/common/sermonFrame.ts`). A page can not open another page. Colors and covered words are measured when the skill makes the file, not in FreeShow. All this stops mistakes, not bad intent: only import files from your own team. Files of version 1, without pages, still work. See `src/common/sermonFile.ts`.
