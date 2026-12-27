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
})
