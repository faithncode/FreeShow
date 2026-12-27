# Make a Live Sermon file: design

Status: waiting for approval. Nothing is built.

## Why
The designer finishes the PPT and gives the media team one file. Today that file needs a hand-written plan and a command. The designer must be able to make it alone, in minutes.

## Goals
- From a finished PPT to a `.sermon` file without help and without typing any slide text.
- Every slide gets a suggested animation and camera shot. The designer only corrects.
- What is seen on the screen is what goes on the stream: the same player draws the preview.

## Not goals
- No themes. The look comes from the PPT and its artwork.
- No text editing. Wording is changed in the PPT, which is then added again.
- No new animation types, no layout designer, no ATEM settings.

## A failure would be
- It takes longer than making the slides, changes the pastor's words, or makes a file that looks different on Sunday.

## Approaches
1. **A screen inside FreeShow (chosen by us, to be approved).** Uses the PPT reader, player, shots and checks that exist. The designer opens the same app as the media team.
2. A separate web page. Opens anywhere, but the PPT reader and player must be built and kept the same twice.
3. Keep making the file by command. No work, but it depends on one person every week.

## The screen
Opened from Import, next to Live Sermon: **Make Live Sermon file**. Three steps.

### 1. Add
- The PPT, and the plain background (the picture without the subject, which is already made for the overlay).
- From these it reads: the words, title artwork and its place, backgrounds, colors, and cuts out the subject.
- The font is Mukta Malar unless another is chosen. The four camera photos are added once and kept.
- If the plain background is missing: it still works, but the subject stays where it is in the PPT, so only No camera, Speaker, Both on stage and Whole church can be used.

### 2. Check
- Left: all slides, with the kind and shot of each. Slides that are not certain are marked, and can be shown alone.
- Middle: the slide, playing as on the stream.
- Right: the kind (Verse, One thought, Not this but that, Timeline, List, Title, Normal slide), and only what that kind needs:
  - One thought, Timeline: drag over the words to highlight, once in Tamil and once in English
  - Not this but that: click where the second half begins
  - Timeline: the numbers
  - List: which slides belong together
  - the icon, and the camera shot with previews
- Keys: arrow keys to move, Enter for "this is right". Undo works.

### 3. Save
- The checks of the import run first and list slides that will be normal slides.
- Saves `Title YYYY-MM-DD.sermon`, and never over an existing file: `v2`, `v3`.
- "Try it" imports it straight away.

## Coming back to it
- The choices are saved in the `.sermon` file. Opening an old file continues where it stopped.
- Adding a corrected PPT keeps all choices for slides whose words are the same, and marks the changed ones.

## How the suggestions work
Simple rules in the app, offline: a reference means a verse; no text means a title; an age or year at the start means a timeline; ";" in both languages or "even though" means two cards; very short slides in a row mean a list; the rest is one thought. Shots follow the weekly workflow: the next thought gets a different camera, and the text must fit.

Tried on Caleb's Grateful Heart (63 slides): the kind was right for 62. The rules were written with this sermon in mind, so expect less on others. Highlighted words were right for only 2 of 19, so highlighting is always checked by the designer.

## Order of work
1. Read the PPT and suggest, tested on three past sermons.
2. The Check step.
3. Add, Save and open again.
4. The designer makes one real file alone. Fix what was slow or unclear.

Before any of this is used on a Sunday: the church computer test and a rehearsal, as for the rest of Live Sermon.

## Left to the builder
Exact wording, sizes, how the subject is cut out, and code structure.
