// Word and PDF documents of a project, to share (for example on WhatsApp): every song with its stanzas in the order of its arrangement
// Pure, so it can be tested. The files are written in the electron part.

import { filterLines, getStanzaInfos, type StanzaLanguage } from "./stanza"

export type DocSection = { label: string; lines: string[] }
export type DocItem = { title: string; sections: DocSection[] }

type AnyShow = { slides?: { [id: string]: any }; layouts?: { [id: string]: any }; settings?: { activeLayout?: string } }

const getLines = (slide: any): string[] =>
    (slide?.items || [])
        .filter((item: any) => (item.type || "text") === "text")
        .flatMap((item: any) => item.lines || [])
        .flatMap((line: any) => (line.text || []).map((a: any) => a.value || "").join("").split("\n"))
        .map((text: string) => text.trim())
        .filter(Boolean)

// one section for each place of a stanza in the arrangement, with its child slides (a long verse written as several slides)
export function getDocSections(show: AnyShow, language: StanzaLanguage = "original"): DocSection[] {
    const layout = show.layouts?.[show.settings?.activeLayout || ""] || Object.values(show.layouts || {})[0]
    const sections: DocSection[] = []

    // the same names as on the stanza buttons and the stage: "Verse 2", "Chorus", or the name set for the song
    const refs = (layout?.slides || []).map((ref: any, index: number) => ({ type: "parent", id: ref?.id, index, layoutIndex: index, data: ref }))
    const labels = new Map(getStanzaInfos(refs, show.slides).map((info) => [info.id, info.label]))

    ;(layout?.slides || []).forEach((ref: any) => {
        const slide = show.slides?.[ref?.id]
        if (!slide || ref.disabled) return

        const all = [...getLines(slide)]
        ;(slide.children || []).forEach((childId: string) => {
            if (ref.children?.[childId]?.disabled) return
            all.push(...getLines(show.slides?.[childId]))
        })

        // Tamil songs have a line in Tamil and the same line in English letters (Tanglish) under it
        const lines = filterLines(all, language)
        if (!lines.length) return

        // slides without a name have no label
        const group = (slide.group || "").trim()
        sections.push({ label: group && group !== "." ? labels.get(ref.id) || group : "", lines })
    })

    return sections
}

const escapeXml = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
const escapeHtml = (text: string) => escapeXml(text).replaceAll('"', "&quot;")

// the look of the worship documents: one big bold centered text, the song name highlighted green and the stanza names red
const FONT = "Times New Roman"
const SIZE = 52 // half points: 26 pt

export function documentToHtml(title: string, items: DocItem[]): string {
    const body = items
        .map((item) => {
            const sections = item.sections.map((section) => `${section.label ? `<p class="label">${escapeHtml(section.label)}</p>` : ""}${section.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}<p class="gap"></p>`).join("")
            return `<p class="${item.sections.length ? "song" : "heading"}">${escapeHtml(item.title)}</p><p class="gap"></p>${sections}<p class="gap"></p>`
        })
        .join("")

    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
@page { size: Letter; margin: 0; }
body { padding: 0; }
body { font-family: "${FONT}", "Noto Serif Tamil", serif; font-weight: bold; font-size: ${SIZE / 2}pt; text-align: center; margin: 0; }
p { margin: 0; line-height: 1.15; } .gap { height: 1.15em; }
.song { background: #00ff00; display: inline-block; } .label { color: #ff0000; }
</style></head><body>${body}</body></html>`
}

const fonts = `<w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}"/>`
const runProps = (extra = "") => `<w:rPr>${fonts}<w:b/><w:bCs/>${extra}<w:sz w:val="${SIZE}"/><w:szCs w:val="${SIZE}"/></w:rPr>`
const paragraph = (text = "", extra = "") => `<w:p><w:pPr><w:pStyle w:val="NoSpacing"/><w:jc w:val="center"/>${runProps(extra)}</w:pPr>${text ? `<w:r>${runProps(extra)}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>` : ""}</w:p>`

// the paragraphs inside <w:body> of word/document.xml: song name, blank, stanza name and lines, blank after each stanza, two blank lines after a song
export function documentToDocxBody(_title: string, items: DocItem[]): string {
    let body = ""

    items.forEach((item) => {
        body += paragraph(item.title, item.sections.length ? '<w:highlight w:val="green"/>' : "") + paragraph()
        item.sections.forEach((section) => {
            if (section.label) body += paragraph(section.label, '<w:color w:val="FF0000"/>')
            section.lines.forEach((line) => (body += paragraph(line)))
            body += paragraph()
        })
        body += paragraph()
    })

    return body
}

// the files inside a .docx (a zip)
export function getDocxEntries(title: string, items: DocItem[]): { name: string; content: string }[] {
    const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    // letter size with 0.5 inch margins
    const page = '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>'

    return [
        { name: "[Content_Types].xml", content: `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>` },
        { name: "_rels/.rels", content: `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
        { name: "word/_rels/document.xml.rels", content: `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
        { name: "word/styles.xml", content: `${xml}<w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr>${fonts}<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="278" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="NoSpacing"><w:name w:val="No Spacing"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:style></w:styles>` },
        { name: "word/document.xml", content: `${xml}<w:document ${ns}><w:body>${documentToDocxBody(title, items)}${page}</w:body></w:document>` }
    ]
}
