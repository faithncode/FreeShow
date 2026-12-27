# Make Live Sermon File Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A designer turns a finished PPT into a `.sermon` file inside FreeShow, without help.

**Architecture:** The existing PPT reader gives the slides. A pure module suggests a kind and a shot for each. A popup with three steps (Add, Check, Save) edits that data and previews it with the existing `SermonPage`. The main process writes the zip.

**Tech Stack:** Svelte 3, TypeScript, Electron, vitest, yazl

**Spec:** docs/superpowers/specs/2026-12-27-make-live-sermon-design.md

## Global Constraints
- Points at least 64px, verses at least 70px on 1920x1080, in every language.
- The words come from the PPT and are never changed or typed.
- No themes, no text editing, no ATEM settings.
- Never save over an existing file.
- The file stays data only, and format version 1 files made before still import.

## Findings from the past sermons (added to the spec)
- Points can have one language only. The order of the boxes differs, so the top one is first.
- Text in FreeShow slides can hold HTML entities (`&amp;`).
- Slides can be one full picture. They stay normal slides.
- Text colors differ, so light text needs dark cards.

## Review Focus
- One-language point: animated with one text, no empty line under it.
- `&`, `<` and quotes in the text: shown once, and the slide still counts as unedited.
- PPT with 80+ slides: the Check step stays usable.
- PPT added again with changed words: other choices stay, the changed slides are marked.
- Closing the screen by mistake: the work is still there when it is opened again.

### Task 1: One language, entities, optional subject
**Files:** Modify `src/common/sermonFile.ts`, `sermonScene.ts`, `SermonPage.svelte`. Test: `sermonFile.test.ts`, `sermonScene.test.ts`
**Produces:** `text: [string, string]` where the second can be empty; `decodeText(html: string): string`; `theme.subject?`, `theme.title?`
- [ ] Tests: a point with `["Only English", ""]` is animated and gives one `<p>`; `hasSameWords` is true for `Simeon &amp; Anna` against `Simeon & Anna`; a theme without subject and title is accepted; a file with an empty first text is not animated
- [ ] Implement, run, commit

### Task 2: Suggestions
**Files:** Create `src/common/sermonSuggest.ts`, `src/common/sermonSuggest.test.ts`
**Produces:** `type SourceSlide = { texts: string[]; reference: string; hidden: boolean; art: SermonArt[]; scene: string; picture: boolean }`, `type DraftSlide = SermonSlide & { check: boolean; kind: SermonKind }`, `suggestSlides(slides: SourceSlide[]): DraftSlide[]`, `planShots(slides: DraftSlide[], fits: (slide, shot) => boolean): void`, `setKind(slide, kind, all): DraftSlide`, `keepChoices(before, after): DraftSlide[]`
- [ ] Tests with real lines of the four sermons: verse, title, full picture, timeline, two cards, list, one thought
- [ ] Tests: no two different thoughts in a row share a shot; both languages of a verse do
- [ ] Tests: `keepChoices` keeps a slide with the same words also when slides are inserted, and marks the others
- [ ] Implement, run, commit

### Task 3: Read the PPT for the screen
**Files:** Modify `powerpointImporter.ts` (options `onSource`, `add: false`), `src/electron/data/import.ts`, `src/electron/data/sermon.ts`. Create `src/frontend/converters/sermonSource.ts`
**Produces:** import channel `sermon_source` for `.pptx` and `.sermon`; `readSource(data): Promise<SermonSource>`; `cutSubject(picture, plain)`; `getColors(ink, art)`
- [ ] Tests: `getColors` gives dark cards for light text; the main process keeps the PPTX when opening a `.sermon`
- [ ] Implement, run on four PPTs in the app, commit

### Task 4: Save
**Files:** Modify `src/types/IPC/Main.ts`, `src/electron/IPC/responsesMain.ts`, `src/electron/data/sermon.ts`
**Produces:** `Main.SAVE_SERMON: { name, sermon, files: { name, path?, data? }[] } -> { path?, error? }`
- [ ] Tests: what is saved is read back by `readSermonFile` with no warnings; an existing name becomes `v2`, then `v3`; a missing file gives an error and leaves nothing
- [ ] Implement, run, commit

### Task 5: The screen
**Files:** Create `src/frontend/components/main/popups/MakeSermon.svelte`, `src/frontend/components/sermon/CheckSlide.svelte`, `src/frontend/components/sermon/draft.ts`. Modify `Import.svelte`, `popup.ts`, `Main.ts`, `en.json`
- [ ] Add: PPT, plain background, camera pictures (kept), color
- [ ] Check: list, preview, kind, highlight by dragging, split, numbers, list, icon, shot; arrows, Enter, undo
- [ ] Save: check, save, try it
- [ ] In the app: make Caleb's file from the PPT and compare with the file made by hand; make one of each past sermon; commit

### Task 6: Independent review of the whole branch, fixes, guide
