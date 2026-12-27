import { describe, expect, it } from "vitest"
import { keepChoices, planShots, setKind, suggestSlides, type DraftSlide, type SourceSlide } from "./sermonSuggest"

const point = (...texts: string[]): SourceSlide => ({ texts, reference: "", hidden: false, art: [], scene: "" })
const verse = (reference: string, text: string): SourceSlide => ({ ...point(reference, text), reference })
const title: SourceSlide = { ...point(), art: [{ file: "t.png", x: 1, y: 2, w: 3 }], scene: "bg.jpg" }
const kinds = (slides: SourceSlide[]) => suggestSlides(slides).map((a) => a.kind)

// lines of the sermons of 12, 19, 24 and 27 December 2026
const steadfast = point("It is not enough to merely know the truth; one must remain steadfast in it.", "சத்தியத்தை அறிந்தால் மட்டும் போதாது; அதில் நிலைத்திருக்க வேண்டும்.")
const lost = point("அவர் இழந்த ஆண்டுகளை எண்ணவில்லை; தேவன் செய்த நன்மைகளை எண்ணினார்.", "He did not count the years he had lost; he counted the good things God had done.")
const passes = point("காலங்கள் கடந்துபோனாலும் தேவனுடைய வார்த்தை மாறவில்லை.", "Even as time passes, the word of God does not change.")
const forty = point("40 வயதில் – வாக்குத்தத்தத்தைப் பெற்றார். கானானை வேவு பார்க்க அனுப்பப்பட்டார்.", "At the age of 40, he received a promise. He was sent to scout out Canaan.")
const fortyFive = point("45 ஆண்டுகள் – காத்திருப்பின் காலம். தேவன் காலேபைக் காத்தார்.", "45 years – a period of waiting. God preserved Caleb.")
const seek = point("Those who wait, seek are those who recognise Jesus")
const wishes = point("Praying that you will be filled, revealed and moved by the Holy Spirit")

describe("suggestSlides", () => {
    it("knows verses, titles, full pictures and hidden slides", () => {
        const photo: SourceSlide = { ...point(), scene: "bg.jpg" }
        expect(kinds([title, verse("Luke 2:30", "For my eyes have seen Your salvation"), verse("லூக்கா 2:30", "உம்முடைய இரட்சணியத்தை என் கண்கள் கண்டது"), photo, { ...seek, hidden: true }])).toEqual(["title", "verse", "verse", "normal", "normal"])
    })

    it("finds the two halves in both languages, in any order", () => {
        for (const slide of [steadfast, lost, passes]) {
            const [draft] = suggestSlides([slide])
            expect(draft.kind).toBe("compare")
            const { first, second } = draft.animation as any
            slide.texts.forEach((text, i) => expect(`${first[i]} ${second[i]}`).toBe(text))
        }
        expect((suggestSlides([passes])[0].animation as any).second).toEqual(["தேவனுடைய வார்த்தை மாறவில்லை.", "the word of God does not change."])
    })

    it("does not split a list of things or a slide where only one language can be split", () => {
        expect(kinds([point("The Holy Spirit; the Word; the church", "ஆவி; வார்த்தை; சபை")])).toEqual(["thought"])
        expect(kinds([point("He was not afraid; he believed.", "அவர் பயப்படாமல் விசுவாசித்தார்.")])).toEqual(["thought"])
    })

    it("makes a timeline of ages, but not of one number", () => {
        const drafts = suggestSlides([forty, fortyFive, steadfast])
        expect(drafts[1].animation).toMatchObject({ type: "timeline", points: ["40", "45"], at: 1 })
        expect(kinds([forty, seek])).toEqual(["thought", "thought"])
        // a number in the sentence is not a step
        const after = point("45 ஆண்டுகளுக்குப் பிறகும் தேவன் நிறைவேற்றினார்.", "Even after 45 years, God has fulfilled His word.")
        expect(kinds([forty, fortyFive, after])).toEqual(["timeline", "timeline", "thought"])
    })

    it("makes a list of short points after a heading that says so", () => {
        const items = ["Preservation", "Promises", "Blessings"].map((a) => point("நன்றி " + a, a))
        const drafts = suggestSlides([point("மூன்று பாடங்கள்:", "Three lessons on gratitude:"), ...items, seek])
        expect(drafts.map((a) => a.kind)).toEqual(["thought", "list", "list", "list", "thought"])
        expect(drafts[2].animation).toMatchObject({
            at: 1,
            items: [
                ["நன்றி Preservation", "Preservation"],
                ["நன்றி Promises", "Promises"],
                ["நன்றி Blessings", "Blessings"]
            ]
        })
    })

    it("handles one language, and asks to check when nothing is certain", () => {
        const [draft] = suggestSlides([seek])
        expect(draft).toMatchObject({ kind: "thought", text: [seek.texts[0], ""], check: true, animation: { key: ["", ""] } })
        expect(suggestSlides([verse("Luke 2:30", "For my eyes")])[0].check).toBe(false)
    })

    it("suggests a highlight only when it is a small part of the text", () => {
        expect((suggestSlides([point("God is good. He has kept us through every storm of the past year.")])[0].animation as any).key[0]).toBe("God is good.")
        expect((suggestSlides([point("Simeon’s age is not mentioned but he was an elderly man. Waiting for Him")])[0].animation as any).key[0]).toBe("")
    })

    it("does not animate a slide with three or more text boxes", () => {
        expect(suggestSlides([point("a", "b", "c")])[0]).toMatchObject({ kind: "normal", check: true })
    })
})

describe("planShots", () => {
    const always = () => true
    it("changes with every thought, and keeps one shot for a verse in both languages", () => {
        const drafts = planShots(suggestSlides([title, verse("Luke 2:30", "For my eyes"), verse("லூக்கா 2:30", "என் கண்கள்"), seek, wishes, steadfast, lost]), always)
        expect(drafts[0].shot).toBeUndefined()
        expect(drafts[1].shot).toBe(drafts[2].shot)
        const thoughts = [drafts[1], ...drafts.slice(3)].map((a) => a.shot)
        thoughts.forEach((shot, i) => i && expect(shot).not.toBe(thoughts[i - 1]))
    })

    it("only uses shots with room for the text", () => {
        const drafts = planShots(suggestSlides([seek, wishes, steadfast]), (_slide, shot) => shot === "side")
        expect(drafts.map((a) => a.shot)).toEqual(["side", "side", "side"])
        expect(planShots(suggestSlides([seek]), () => false)[0].shot).toBe("text")
    })
})

describe("setKind and keepChoices", () => {
    it("changes the kind and keeps the words", () => {
        const slides = suggestSlides([forty, seek, lost])
        const [, , draft] = slides
        for (const kind of ["thought", "verse", "timeline", "list", "compare", "normal"] as const) {
            const changed = setKind(draft, kind, slides)
            expect(changed.text).toEqual(draft.text)
            expect(changed.kind).toBe(kind)
            expect(changed.animation?.type).toBe(kind === "normal" ? undefined : kind)
        }
        expect(setKind(draft, "timeline", slides).animation).toMatchObject({ points: ["1", "2"], at: 0 })
    })

    it("keeps the choices of slides with the same words when the presentation is changed", () => {
        const before = suggestSlides([seek, wishes, lost]).map((a): DraftSlide => ({ ...a, check: false, shot: "half" }))
        ;(before[1].animation as any).key = ["Holy Spirit", ""]
        const after = keepChoices(before, suggestSlides([steadfast, seek, wishes, { ...lost, texts: [lost.texts[0], "He counted what God had done."] }]))
        expect(after.map((a) => a.check)).toEqual([true, false, false, true])
        expect(after[2]).toMatchObject({ shot: "half", animation: { key: ["Holy Spirit", ""] } })
    })

    it("uses the new pictures of a title that is kept", () => {
        const before = suggestSlides([title])
        const after = keepChoices(before, suggestSlides([{ ...title, scene: "new.jpg" }]))
        expect(after[0].animation).toMatchObject({ scene: "new.jpg" })
    })
})
