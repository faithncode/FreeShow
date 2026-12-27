# Live Sermon: any animation, fixed camera positions

Status: approved by the user on 2026-12-27, with the two sections on the PSD and on variety added. Replaces the fixed kinds of 2026-12-27-make-live-sermon-design.md.
The version with fixed kinds is kept in the branch `draft/live-sermon-fixed-kinds`.

## Why
Every slide had to fit one of a few kinds (verse, thought, compare, timeline, list) and eight icons. That gets boring and does not grow. An animation should show what that slide says.

## What stays fixed
- The camera shots and their SuperSource positions (`sermonLayouts.ts`), also for the ATEM.
- The background, subject, title and camera frame, drawn by FreeShow.
- The words, which come from the editable PPT.
- At least 64px for points and 70px for verses, in both languages.
- The normal PPT slide as fallback.

## What becomes free
One HTML file for each animated slide, made by the skill: SVG, CSS, canvas or script. No kinds and no icon list.

## The file
`.sermon` version 2, still a zip: `sermon.json`, the PPTX, pictures, font, and `s17.html` and so on. In `sermon.json` a slide has `text`, `shot` and `html`. Pictures an animation uses are named in `assets`.
Version 1 files keep working with the drawing code that exists.

## Rules for an animation
- Draws only inside the text area of the shot, given as `--x --y --w --h`. The rest is transparent.
- Leaves `<p data-text="0">` and `<p data-text="1">` empty. A part of the words can be placed on its own with `data-w="4-8"`, and together all parts must be the whole text. FreeShow puts in the words from the PPT, so words can not be wrong or old. A slide that is edited in FreeShow afterwards is shown as the normal slide.
- Gets the colors and font of the sermon, and `start` and `leave` messages.
- Its base style is the finished look, and animations start from another state. So it can be measured and shown without movement.
- May add numbers, never words.
- Works in every shot that has room, not only the planned one.

## Look: a corporate explainer
The user turned down the first samples ("dummy clip art"). The goal is a slide that is understood at a glance.
- No drawn people, scenery or cartoon pictures, and no icon for decoration.
- Type does the work: one main thing for each slide, clearly larger or stronger than the rest.
- Motion explains the thought: the first half steps back when the second comes, a number counts up, a line fills between two ages, a step moves on.
- Numbers, bars, lines and blocks only when they are in what the slide says. Never invented data.
- Calm movement that ends within about 4 seconds and then stands still.
- Colors from the sermon artwork, one strong color.

## The look comes from the PSD of the week
Before any slide, the skill reads the PSD and writes a short direction for this sermon: colors, shapes and edges, texture, how the title lettering behaves, and one way of moving that suits it (Caleb: warm watercolor, so soft wipes like a brush). Everything in the sermon follows it. Another PSD gives another direction. This is not a theme to choose from.

## Variety without distraction
- The skill plans the whole sermon first: what each slide must make clear, and the idea for it. Then it makes the slides.
- The same idea is not used on two animated points in a row, and not more than three times in a sermon. Slides that belong together (steps of one list) share one idea on purpose.
- It keeps a short log of the ideas and direction of each week, and reads the last four before planning, so weeks do not look the same.
- Calm limits: one movement at a time leads, nothing loops, flashes, shakes or bounces, and nothing moves after about 4 seconds. Verses and prayers are the quiet slides.
- A strong moment (a very large number, a full color page) at most about once in each section.

## Safety
- Runs in a locked frame (`sandbox="allow-scripts"`, no same origin) with a policy that blocks all network.
- FreeShow adds its own small script, which measures before anything is shown: all words there, size, inside the area. If that fails, or there is no answer in time, the next shot is tried and then the normal slide.
- While it runs it answers a heartbeat. No answer: the frame is removed and the normal slide is shown.
- The check finds mistakes, not bad intent: only import files from your own team.

Tested in Electron 45.3.3, the version FreeShow uses: network, storage and the app were blocked, and an endless loop in the frame paused the page by 22 ms at most. Not tested: several real outputs, the church computer.

## Approaches
1. **HTML for each slide in a locked frame (chosen by the user).** Anything is possible, words stay live and sharp, shots can change. Needs checks.
2. A video for each slide. Always looks the same, but words can not be edited, a changed shot needs a new video, and files are large.
3. A list of building blocks (Lottie or our own). Safer, but it is a fixed set again.

## Who does what
1. The designer gives the skill the finished PPT and the plain background.
2. The skill reads each slide, makes an animation for it, plays it in every shot, looks at the pictures, corrects it, and saves the `.sermon` file.
3. The designer opens it in FreeShow to look: choose another shot, or turn an animation off. For another animation, ask the skill for that slide.
4. The media team imports the one file.

Not every slide needs a big animation. Verses stay calm, so the words can be read.

## Existing screen
Make Live Sermon file keeps Add, the slide list, preview, shots and Save. The choices for kinds, icons, halves, ages and lists go away. It does not make animations itself, as FreeShow works without internet.

## Order of work
1. The player and its checks, tests first, version 1 unchanged.
2. Skill: rules, a checker that plays every slide in every shot, and Caleb as the first full sermon.
3. The screen made simpler.
4. Fixes from the review that are still needed: held camera, title pictures going out, password, output pictures without password, lost work when a PPT is added again, warnings when saving.
5. Independent review, then the church computer and a rehearsal.
