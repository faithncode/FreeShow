import { describe, expect, it } from "vitest"
import { getLyricsText, getTransliterationPrompt } from "./lyricsCopy"

const stanzas = [
    { key: "Q", lines: ["தமிழ் ஒன்று", "Tamil Ondru", "தமிழ் இரண்டு", "Tamil Irandu"] },
    { key: "", lines: ["only english"] },
    { key: "A", lines: [] }
]

describe("copying lyrics", () => {
    it("puts the hotkey above each stanza and one blank line between stanzas", () => {
        expect(getLyricsText(stanzas, "original")).toBe("<q>\nதமிழ் ஒன்று\nTamil Ondru\nதமிழ் இரண்டு\nTamil Irandu\n\nonly english")
        expect(getLyricsText(stanzas, "tanglish")).toBe("<q>\nTamil Ondru\nTamil Irandu\n\nonly english")
    })

    it("gives the prompt with only the tamil lines, so nothing is there twice, and asks to keep the tags", () => {
        const prompt = getTransliterationPrompt(stanzas)

        expect(prompt).toContain("TASK: Transliterate Tamil song lyrics into English letters.")
        expect(prompt).toContain("Keep every <q>, <a> or other tag line exactly as it is")
        expect(prompt.endsWith("Tamil Lyrics:\n<q>\nதமிழ் ஒன்று\nதமிழ் இரண்டு\n\nonly english")).toBe(true)
    })
})
