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

## Camera page for the switcher
For the person at the switcher, on a computer, tablet or phone on the same network. Turn on **Controller** in Settings, Connection, and open `http://<address of this computer>:5512/camera`.

- It shows the slide that is on the stream, and that slide in every shot.
- **Camera only** (keys 1 to 4): the slide goes away and the camera fills the screen. It stays until another shot is chosen, also when the operator goes on with the slides.
- Other shots are for the slide that is shown. Tick **Keep my shot for the next slides** to keep one.
- **Planned shot** (key 0) goes back to the plan. **Back to normal** shows the normal slides and overlay.
- The camera pictures are samples, not live.
- It asks for a password. FreeShow makes one by itself: see Settings, Connection, ControlShow, where it can be changed. After five wrong tries everyone waits half a minute.

## Control from outside
REST (port 5506) and WebSocket (5505), when the API is on in Settings, Connection:

| Action | Data | |
|---|---|---|
| `sermon_mode` | `mode`: `normal`, `animated` or `camera` | Changes the mode |
| `sermon_layout` | `layout`: an id from `get_sermon_layouts`, or `auto` | Changes the shot of the slide that is shown. The next slide has its planned shot again. `cam1` to `cam4` stay until changed, others do with `hold: true` |
| `get_sermon_layout` | | The mode, the shot, and the camera box in pixels and in ATEM SuperSource numbers |
| `get_sermon_layouts` | | All shots |

Example: `curl -d '{"action":"sermon_layout","layout":"wide"}' -H 'Content-Type: application/json' http://127.0.0.1:5506`

FreeShow does not talk to the switcher itself. A separate program reads `get_sermon_layout` and moves the camera, so a problem with the switcher never stops the slides.

## Make a file
For the designer: Import, the **+** next to Live Sermon.

1. **Add** the finished PPT and the plain background (the picture without the subject). Reading takes about 15 seconds. The subject is cut out, and the colors come from the PPT.
2. **Check**: every slide has a suggested animation and camera shot. Drag over words to highlight them, click where the second half starts, or choose another kind or shot. Enter means "this is right", the arrows move, Ctrl/Cmd+Z goes back.
3. **Save** puts `Title YYYY-MM-DD.sermon` next to the PPT, never over another file.

Wording is changed in the PPT: add it again, and all choices stay except for the changed slides. A `.sermon` file can be opened again the same way. Without the plain background there is no camera beside the text.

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
| Something looks wrong during a service | Choose **Normal slides** |

## The file
A zip with `sermon.json` and a flat `files` folder (`.pptx`, pictures, one font). Every file is listed with its size and SHA-256. It is only data: programs and web pages in it are ignored. See `src/common/sermonFile.ts`.
