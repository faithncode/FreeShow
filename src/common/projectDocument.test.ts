import { describe, expect, it } from "vitest"
import { documentToDocxBody, documentToHtml, getDocSections, getDocxEntries } from "./projectDocument"

const line = (text: string) => ({ text: [{ value: text }] })
const slide = (group: string | null, lines: string[], extra: any = {}) => ({ group, items: [{ type: "text", lines: lines.map(line) }], ...extra })

const song: any = {
    name: "Song",
    settings: { activeLayout: "a" },
    slides: {
        v1: slide("Verse", ["one", "two"], { children: ["v1b"] }),
        v1b: slide(null, ["three"]),
        c: slide("Chorus", ["sing"], { stanzaLabel: "Pre-chorus" }),
        off: slide("Bridge", ["skipped"])
    },
    layouts: { a: { slides: [{ id: "v1", children: { v1b: {} } }, { id: "c" }, { id: "off", disabled: true }, { id: "c" }] } }
}

describe("project document", () => {
    it("has one section for each use of a stanza, in the order of the arrangement", () => {
        expect(getDocSections(song)).toEqual([
            { label: "Verse 1", lines: ["one", "two", "three"] },
            { label: "Pre-chorus", lines: ["sing"] },
            { label: "Pre-chorus", lines: ["sing"] }
        ])
    })

    it("uses the active arrangement, or the first one", () => {
        expect(getDocSections({ ...song, settings: { activeLayout: "missing" } })).toHaveLength(3)
    })

    it("has nothing for a song without slides", () => {
        expect(getDocSections({ name: "x", slides: {}, layouts: {} } as any)).toEqual([])
    })

    it("writes the text safe for html and for word", () => {
        const items = [{ title: "A <b> & Song", sections: [{ label: "Verse", lines: ["a < b & \"c\""] }] }]
        expect(documentToHtml("Project", items)).toContain("A &lt;b&gt; &amp; Song")
        expect(documentToHtml("Project", items)).toContain("a &lt; b &amp; &quot;c&quot;")
        expect(documentToDocxBody("Project", items)).toContain("a &lt; b &amp; \"c\"")
        expect(documentToDocxBody("Project", items)).not.toContain("a < b")
    })

    it("keeps one language of tamil and tanglish pairs, and nothing for a stanza that has none left", () => {
        const pairs: any = { name: "P", settings: { activeLayout: "a" }, slides: { s: slide("Verse", ["தமிழ்", "Tamil", "பாடல்", "Paadal"]), e: slide("Chorus", ["only english"]) }, layouts: { a: { slides: [{ id: "s" }, { id: "e" }] } } }

        expect(getDocSections(pairs)[0].lines).toEqual(["தமிழ்", "Tamil", "பாடல்", "Paadal"])
        expect(getDocSections(pairs, "tamil")[0].lines).toEqual(["தமிழ்", "பாடல்"])
        expect(getDocSections(pairs, "tanglish")[0].lines).toEqual(["Tamil", "Paadal"])
        // english lines stay in every language
        expect(getDocSections(pairs, "tamil")[1].lines).toEqual(["only english"])
    })

    it("looks like the worship documents: centered bold text, a green song title, red stanza names, a blank line between stanzas", () => {
        const body = documentToDocxBody("P", [{ title: "Song", sections: [{ label: "Verse 1", lines: ["one"] }, { label: "Chorus", lines: ["two"] }] }])
        const paragraphs = body.match(/<w:p>.*?<\/w:p>/g) || []

        // title, blank, label, line, blank, label, line, blank, blank
        expect(paragraphs).toHaveLength(9)
        expect(paragraphs[0]).toContain('<w:highlight w:val="green"/>')
        expect(paragraphs[0]).toContain(">Song<")
        expect(paragraphs[1]).not.toContain("<w:t")
        expect(paragraphs[2]).toContain('<w:color w:val="FF0000"/>')
        expect(paragraphs[2]).toContain(">Verse 1<")
        expect(paragraphs[3]).not.toContain("FF0000")
        expect(paragraphs[3]).toContain('<w:jc w:val="center"/>')
        expect(paragraphs[3]).toContain("<w:b/>")
        expect(paragraphs[3]).toContain('<w:sz w:val="52"/>')
        expect(paragraphs[3]).toContain('w:ascii="Times New Roman"')
        expect(paragraphs[4]).not.toContain("<w:t")
    })

    it("keeps tamil text and line breaks", () => {
        const body = documentToDocxBody("P", [{ title: "பாடல்", sections: [{ label: "Verse", lines: ["முதல்", "இரண்டாம்"] }] }])
        expect(body).toContain("பாடல்")
        // one paragraph for each line (a line break inside a paragraph is read differently by some programs)
        expect(body).toMatch(/<w:t xml:space="preserve">முதல்<\/w:t><\/w:r><\/w:p>/)
        expect(body).not.toContain("<w:br/>")
    })

    it("has all the files of a word document, with the text inside", () => {
        const entries = getDocxEntries("Project", [{ title: "Song", sections: [{ label: "Verse", lines: ["line"] }] }])
        expect(entries.map((a) => a.name)).toEqual(["[Content_Types].xml", "_rels/.rels", "word/_rels/document.xml.rels", "word/styles.xml", "word/document.xml"])
        expect(entries.find((a) => a.name === "word/document.xml")!.content).toContain(">line<")
        // every file is well formed enough to start and end as xml
        entries.forEach((a) => expect(a.content.startsWith("<?xml")).toBe(true))
    })
})
