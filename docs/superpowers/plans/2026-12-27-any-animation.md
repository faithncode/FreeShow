# Any animation in a Live Sermon: build plan

**Goal:** Play one free HTML animation for each slide, safely, at the fixed camera positions.
**Spec:** docs/superpowers/specs/2026-12-27-any-animation-design.md. Done natively in one session, with one independent review at the end.

## Constraints
- Version 1 files, the normal PPT import and `sermonLayouts.ts` positions do not change.
- Points at least 64px, verses at least 70px, in both languages. Words only from the slide.
- No network, no app access, normal slide when anything is wrong. Nothing is sent to a real ATEM.

## Review focus
- Animation that never answers, or stops answering while live
- Slide edited after the import: new words that no longer fit
- Going fast through slides: a late answer of the old slide
- Two outputs and the previews at the same time
- One language empty, or languages in the other order

## Tasks
1. **Format** (`src/common/sermonFile.ts`): version 2, animation `{ type: "html", file, assets? }`, names `*.html`; a missing file turns only that animation off. Test: v1 and v2 check, wrong names, missing files.
2. **Frame** (`src/common/sermonFrame.ts`): `getFrameHtml({ html, font, colors, assets })` with the policy and the measuring script; `checkFrameReport(report)`. Test: policy comes first, small text, missing words, words outside, `data-w` parts.
3. **Player** (`SermonFrame.svelte`, used by `SermonPage.svelte`): start, measure, next shot, leave, heartbeat. Test in the app: endless loop, fast changes, two outputs, edited words.
4. **Skill** (`faca-design`): direction from the PSD, plan of ideas, rules, a checker that plays each slide in each shot and saves pictures, the log, and the file maker.
5. **Caleb** as the first full sermon, looked at slide by slide.
6. **Screen**: kinds, icons, halves, ages and lists go away. Shot, off and preview stay.
7. **Review fixes** 1 to 5, 7 to 13 and 17 of the last review, each with a test where it can have one.
8. Real app test, independent review, guide.
