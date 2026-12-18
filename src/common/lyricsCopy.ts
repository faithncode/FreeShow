// The text of a song to copy: with the hotkey of each stanza as a <q> line above it,
// which Quick lyrics reads back, and one blank line between stanzas

import { filterLines, getStanzaId, type StanzaLanguage } from "./stanza"

export type CopyStanza = { key: string; lines: string[] }

export function getLyricsText(stanzas: CopyStanza[], language: StanzaLanguage): string {
    return stanzas
        .map((stanza) => {
            const lines = filterLines(stanza.lines, language)
            if (!lines.length) return ""
            return [...(stanza.key ? [`<${stanza.key.toLowerCase()}>`] : []), ...lines].join("\n")
        })
        .filter(Boolean)
        .join("\n\n")
}

export function getTransliterationPrompt(stanzas: CopyStanza[]): string {
    return `${PROMPT}\n\nTamil Lyrics:\n${getLyricsText(stanzas, "tamil")}`
}

const PROMPT = `TASK: Transliterate Tamil song lyrics into English letters.

CRITICAL OUTPUT REQUIREMENT
For every Tamil lyric line:
* Line 1 = Original Tamil line (unchanged)
* Line 2 = Transliteration of that same line

The output must always follow this pattern:
எல்லாவற்றிலும் எல்லாமுமாக
Ellavatrilum Ellamumaaga
இருந்தவரே இருப்பவரே
Irundhavare Irupavare
எல்லாவற்றையும் எல்லாவற்றாலும்
Ellavatraiyum Ellavatraalum
நிறைத்தவரே நிறைபவரே
Niraithavare Niraibavare

IMPORTANT RULES
* Keep every <q>, <a> or other tag line exactly as it is, on its own line above its stanza. Do not transliterate, remove, move or add tags.
* Before transliteration, remove verse numbers and section markers such as: 1. 2. 3. Verse 1, Verse 2, Charanam 1, Charanam 2
* Do not include those numbering markers in the output.
* Never merge two lyric lines into one line.
* Never split one lyric line into multiple lines.
* Never reorder lines.
* Never remove lyrics.
* Never add lyrics.
* Preserve punctuation exactly.
* Preserve English words exactly.
* Transliterate only. Do not translate.
* Capitalize each Tanglish word.

WHITESPACE RULE
The number of blank lines must exactly match the stanza breaks in the original lyrics.
Never insert a blank line between a Tamil line and its transliteration.
A blank line is allowed ONLY between stanzas when the original lyrics contain a stanza break.

OUTPUT ONLY THE FINAL TRANSLITERATED LYRICS.`

type Ref = { id: string; type?: string; parent?: { id?: string; layoutIndex?: number }; layoutIndex?: number; data?: { disabled?: boolean } }

// every stanza of the song once, in the order it is first sung
export function getCopyStanzas(refs: Ref[], slides: { [key: string]: any }, getKey: (index: number) => string): CopyStanza[] {
    const done = new Set<string>()
    const list: CopyStanza[] = []

    refs.forEach((ref, index) => {
        const id = getStanzaId(ref)
        if (!id || done.has(id) || ref.data?.disabled) return
        done.add(id)

        const getStart = (a: Ref, i: number) => (a.type === "child" ? a.parent?.layoutIndex : i)
        const start = getStart(ref, index)
        const lines = refs
            .filter((a, i) => getStanzaId(a) === id && getStart(a, i) === start && !a.data?.disabled)
            .flatMap((a) => slides[a.id]?.items || [])
            .filter((item: any) => (item.type || "text") === "text")
            .flatMap((item: any) => item.lines || [])
            .flatMap((line: any) => (line.text || []).map((a: any) => a.value || "").join("").split("\n"))
            .map((line: string) => line.trim())
            .filter(Boolean)

        const isSame = list.some((a) => a.lines.join("\n").toLowerCase() === lines.join("\n").toLowerCase())
        if (lines.length && !isSame) list.push({ key: getKey(index), lines })
    })

    return list
}
