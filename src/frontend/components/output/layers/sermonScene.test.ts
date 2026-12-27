import { describe, expect, it } from "vitest"
import { getLineHtml, getSermonHtml } from "./sermonScene"

const read = (html: string | null) =>
    [...(html || "").matchAll(/<p[^>]*>(.*?)<\/p>/g)].map((a) =>
        a[1]
            .replace(/<[^>]+>/g, "")
            .replace(/&quot;/g, '"')
            .replace(/&lt;/g, "<")
    )

describe("Live Sermon slides", () => {
    it("never changes the words, also when a part of a word is highlighted", () => {
        const text: [string, string] = ["தேவனுடைய கிருபையை நினைவுகூர வேண்டும்.", "God's word, always"]
        for (let form = 0; form < 5; form++) {
            for (const key of [
                ["கிருபை", "God"],
                ["தேவன", "word"],
                ["வேண்டும்", "always"]
            ] as [string, string][]) {
                expect(read(getSermonHtml({ text, animation: { type: "thought", icon: "heart", key } }, form))).toEqual(text)
            }
        }
    })

    it("does not run markup from the file", () => {
        const html = getSermonHtml({ text: ["John 3:16", "<img src=x onerror=alert(1)>"], animation: { type: "verse" } }, 0)
        expect(html).not.toContain("<img")
    })

    it("a verse has the size of a verse in every layout", () => {
        expect(getLineHtml({ text: ["John 3:16", "For God"], animation: { type: "verse" } })).toContain('class="verse"')
    })

    it("has no empty line for a slide in one language", () => {
        const text: [string, string] = ["Not this; but that", ""]
        const all: any[] = [
            { type: "thought", icon: "heart", key: ["this", ""] },
            { type: "thought", icon: "heart", key: ["", ""] },
            { type: "compare", icon: "x", first: ["Not this;", ""], second: ["but that", ""] },
            { type: "timeline", points: ["1", "2"], at: 0, key: ["", ""] },
            { type: "list", id: "a", items: [text], at: 0 }
        ]
        for (const animation of all) for (let form = 0; form < 5; form++) expect(read(getSermonHtml({ text, animation }, form)).every((a) => a.trim())).toBe(true)
        expect(read(getLineHtml({ text, animation: all[0] }))).toEqual([text[0]])
        expect(getSermonHtml({ text, animation: all[1] }, 0)).not.toContain('class="k')
    })
})
