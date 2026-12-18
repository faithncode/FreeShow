// Stanza logic used by both FreeShow and its stage web pages (pure logic, no app imports, so it can be tested)
// A stanza is a group (like "Verse 1") with all of its slides

export type StanzaLanguage = "original" | "tamil" | "tanglish"
export const STANZA_LANGUAGES: { id: StanzaLanguage; label: string }[] = [
    { id: "original", label: "Both" },
    { id: "tamil", label: "தமிழ்" },
    { id: "tanglish", label: "Tanglish" }
]

type Ref = { id: string; type?: string; index?: number; layoutIndex?: number; parent?: { id: string; index?: number; layoutIndex?: number }; data?: any }

export const containsTamil = (text: string) => /[஀-௿]/.test(text)

/**
 * Bilingual songs are stored as pairs: Tamil line followed by its transliteration.
 * 'tamil' / 'tanglish' keep one side of each pair; anything that isn't clean pairs is returned as-is.
 */
export function filterLines(lines: string[], language: StanzaLanguage): string[] {
    if (language === "original" || lines.length < 2 || lines.length % 2 !== 0) return lines

    const filtered: string[] = []
    for (let i = 0; i < lines.length; i += 2) {
        const first = lines[i].trim()
        const second = (lines[i + 1] || "").trim()
        if (!first || !second || !containsTamil(first) || containsTamil(second)) return lines
        filtered.push(language === "tamil" ? first : second)
    }
    return filtered
}

export const getStanzaId = (ref: Ref | undefined) => (ref?.type === "child" ? ref.parent?.id : ref?.id)

/**
 * Some songs have every slide of a stanza as its own group: "Verse 1", "Verse 1", "Verse 2", "Verse 2".
 * Those in a row are made into one stanza here. Only names with a number, as several called "Verse" can be different ones.
 */
export function joinStanzas<T extends Ref>(refs: T[], slides: { [key: string]: any } | undefined): T[] {
    let current: { parent: NonNullable<Ref["parent"]>; name: string; key: string; ids: string[] } | null = null

    return refs.map((ref) => {
        if (ref.type === "child") {
            if (!current || ref.parent?.id === current.parent.id) return ref
            return { ...ref, parent: current.parent }
        }

        const name = (slides?.[ref.id]?.group || "").trim().toLowerCase()
        const key = (ref.data?.actions?.slide_shortcut?.key || "").toLowerCase()
        // the same slide again is the stanza repeated, and another shortcut is another stanza
        if (current && /\d$/.test(name) && name === current.name && !current.ids.includes(ref.id) && (!key || key === current.key)) {
            current.ids.push(ref.id)
            return { ...ref, type: "child", parent: current.parent }
        }

        current = { parent: { id: ref.id, index: ref.index, layoutIndex: ref.layoutIndex }, name, key, ids: [ref.id] }
        return ref
    })
}

// the slides of a stanza, only once if it's used several times in the song
export function getStanzaRefs<T extends Ref>(refs: T[], stanzaId: string): T[] {
    const getStart = (ref: Ref) => (ref.type === "child" ? ref.parent?.layoutIndex : ref.layoutIndex)
    const all = refs.filter((ref) => getStanzaId(ref) === stanzaId)
    return all.filter((ref) => getStart(ref) === getStart(all[0]))
}

// every time a stanza is used in the song, in order (a repeated chorus is there several times)
export function getStanzaUses<T extends Ref>(refs: T[]): T[][] {
    const uses = new Map<number, T[]>()
    refs.forEach((ref) => {
        const start = getStanzaStart(ref)
        uses.set(start, [...(uses.get(start) || []), ref])
    })
    return [...uses.values()]
}

// NEXT STANZA (stage)
// follows the order of the song (its layout), so a repeated chorus is next again

const getUseList = <T extends Ref>(refs: T[]) => getStanzaUses(refs).map((use) => ({ id: getStanzaId(use[0]) || "", start: getStanzaStart(use[0]), refs: use }))

// where the stanza of a slide starts
export const getUseStart = (refs: Ref[], index: number) => (refs[index] ? getStanzaStart(refs[index]) : -1)

/**
 * "mark" is where the song has got to, as the start of that stanza in the song.
 * "index" is the slide that was reached, if known. Keys and buttons go to the first time a stanza is used,
 * so an earlier one that is also next in the song counts as the next one. Going back to repeat something does not move it,
 * and the first stanza starts the song again only when nothing is left after the place reached.
 */
export function advanceMark<T extends Ref>(refs: T[], mark: number, groupId: string | null, index?: number): number {
    if (!groupId) return mark
    const uses = getUseList(refs)
    const at = uses.findIndex((a) => a.start === mark)

    // further on in the song
    const reached = index === undefined ? -1 : uses.findIndex((a) => a.id === groupId && a.refs.includes(refs[index]!))
    if (reached > at) return uses[reached]!.start

    if (uses[at]?.id === groupId) return mark
    if (uses[at + 1]?.id === groupId) return uses[at + 1]!.start
    // the song is started again, but only when nothing is left of it (the first stanza can be a chorus that is pressed in the middle)
    const isLeft = uses.slice(at + 1).some((a) => a.refs.some((ref) => !ref.data?.disabled))
    if (!isLeft && uses[0]?.id === groupId) return uses[0].start

    return uses.slice(at + 1).find((a) => a.id === groupId)?.start ?? mark
}

// the stanza after the one reached, otherwise from the beginning again
export function getUpcomingStanza<T extends Ref>(refs: T[], mark: number, fromIndex: number) {
    const current = getStanzaId(refs[fromIndex])
    const uses = getUseList(refs).filter((a) => a.id && a.id !== current && a.refs.some((ref) => !ref.data?.disabled))
    return uses.find((a) => a.start > mark) || uses[0] || null
}

// KEYS IN THE SONG'S ORDER

const getOwnKey = (ref: Ref | undefined) => String(ref?.data?.actions?.slide_shortcut?.key || "").toLowerCase()

// the key of a slide: its own, otherwise the one the same slide has another place in the song
export function getSlideKey(refs: Ref[], index: number): string {
    if (!refs[index]) return ""
    return getOwnKey(refs[index]) || getOwnKey(refs.find((ref) => ref.id === refs[index]!.id && getOwnKey(ref)))
}

// the next place after the current one, otherwise the closest one before it
export function pickNextIndex(places: number[], current: number): number {
    const next = places.find((i) => i > current)
    const previous = [...places].reverse().find((i) => i < current)
    return next ?? previous ?? places[0] ?? -1
}

// where a key press goes, -1 if no slide has the key
export function findKeyIndex(refs: Ref[], key: string, current: number): number {
    const lower = key.toLowerCase()
    if (!lower) return -1

    const places = refs.map((_, i) => i).filter((i) => !refs[i]!.data?.disabled && getSlideKey(refs, i) === lower)
    return pickNextIndex(places, current)
}

// MAIN SCREEN

const getStanzaStart = (ref: Ref) => (ref.type === "child" ? ref.parent?.layoutIndex : ref.layoutIndex) ?? -1

// the layout indexes of the stanza a slide is in, or null if it should stay slide by slide
export function getStanzaIndexes<T extends Ref>(refs: T[], index: number, canShow: (ref: T) => boolean = (ref) => !ref.data?.disabled): number[] | null {
    // everything in one group is not a song with stanzas (like a presentation)
    if (!refs[index] || new Set(refs.map(getStanzaId)).size < 2) return null

    const start = getStanzaStart(refs[index])
    const indexes = refs.map((_, i) => i).filter((i) => getStanzaStart(refs[i]) === start && canShow(refs[i]))
    return indexes.length ? indexes : null
}

// first slide of the next/previous stanza, -1 if there are no more, or null if it should go slide by slide
export function getStanzaStep<T extends Ref>(refs: T[], index: number | undefined, next: boolean, canShow?: (ref: T) => boolean): number | null {
    const starts = [...new Set(refs.map((_, i) => getStanzaIndexes(refs, i, canShow)?.[0] ?? -1))].filter((i) => i > -1)
    if (!starts.length) return null
    if (index === undefined || !refs[index]) return (next ? starts[0] : starts[starts.length - 1]) ?? -1

    const start = getStanzaStart(refs[index])
    // loop to the start
    if (next && refs.some((ref) => getStanzaStart(ref) === start && ref.data?.end)) return starts[0]

    const others = starts.filter((i) => (next ? getStanzaStart(refs[i]) > start : getStanzaStart(refs[i]) < start))
    return (next ? others[0] : others[others.length - 1]) ?? -1
}

/**
 * The slides of a stanza as one: the first slide, with the text of the others added to its textboxes.
 * Text that does not fit is made smaller. Nothing is changed in the song.
 */
export function joinStanzaItems(slides: { [key: string]: any }[][]): any[] {
    const isText = (item: any) => (item?.type || "text") === "text"
    const getLines = (item: any) => (item.lines || []).filter((line: any) => line?.text?.some((a: any) => a.value?.trim()))

    const items: any[] = (slides[0] || []).filter(Boolean).map((item) => ({ ...item }))
    if (slides.length < 2) return items

    slides.slice(1).forEach((slideItems) => {
        const textboxes = items.filter(isText)
        ;(slideItems || []).filter((item) => item && isText(item) && getLines(item).length).forEach((item, i) => {
            const target = textboxes[Math.min(i, textboxes.length - 1)]
            if (target) target.lines = [...getLines(target), ...getLines(item)]
            else items.push({ ...item })
        })
    })

    return items.map((item) => {
        if (!isText(item)) return item
        // all of it is shown at once, with its own text size
        const { autoFontSize: _size, clickReveal: _click, lineReveal: _line, ...joined } = item
        return { ...joined, joined: true, textFit: !item.textFit || item.textFit === "none" ? "shrinkToFit" : item.textFit }
    })
}

// STAGE MONITOR

// set for a stage layout, so its boxes can stay as they are
export type StageTextSettings = { wholeStanza?: boolean; stanzaLanguage?: "both" | "tamil" | "tanglish" | "" }

/**
 * Whole stanzas on a stage layout: the current text has the full stanza and only changes with the next one,
 * and the next slide text becomes the next unseen stanza.
 */
export function applyStageText<T extends { [key: string]: any }>(item: T, settings: StageTextSettings | undefined): T {
    if (item?.type !== "slide_text" || (!settings?.wholeStanza && !settings?.stanzaLanguage)) return item

    const newItem: any = { ...item }
    if (settings.stanzaLanguage) newItem.lineFilter = settings.stanzaLanguage

    const offset = Number(item.slideOffset || 0)
    if (settings.wholeStanza && !item.showNextUnseen) {
        if (offset === 0) {
            newItem.showGroupLines = true
            newItem.highlightCurrentLine = false
        } else if (offset > 0) {
            newItem.showNextUnseen = true
            newItem.slideOffset = 0
            newItem.nextStanzaLines = Number(item.lineCount) || 2
        }
    }
    return newItem
}

// PASTED TEXT

// Word, Pages and Google Docs have their own characters for a new line, these would make the whole stanza one line
export const fixLineBreaks = (text: string) => text.replace(/\r\n?|[\v\u0085\u2028\u2029]/g, "\n").replace(/\f/g, "\n\n")

// LABELS AND KEYS

// A = chorus, S = intro, B = bridge, and these for verse 1-12 (the numpad presses the same ones)
export const VERSE_KEYS = ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "[", "]"]
const TYPE_KEYS = { chorus: "a", intro: "s", bridge: "b" } as const
const TYPE_LABELS = { chorus: "Chorus", intro: "Intro", bridge: "Bridge" } as const

export type StanzaType = "verse" | "chorus" | "intro" | "bridge" | "other"
export type StanzaInfo = {
    id: string
    // first slide
    index: number
    type: StanzaType
    label: string
    // short one: "2", "C", "I", "B"
    badge: string
    // the shortcut of the slide, otherwise the one its label gives
    key: string
    number?: number
}

// what a shortcut says about a stanza
export function getKeyType(key: string): StanzaType | "" {
    if (VERSE_KEYS.includes(key)) return "verse"
    return (Object.keys(TYPE_KEYS) as (keyof typeof TYPE_KEYS)[]).find((type) => TYPE_KEYS[type] === key) || ""
}

export function getNameType(name: string): { type: StanzaType; number?: number } {
    const text = (name || "").toLowerCase().trim()
    const number = Number(text.match(/(\d+)\s*$/)?.[1]) || undefined

    if (/^(bridge|b$)|anu\s*pallavi|அனு\s*பல்லவி/.test(text)) return { type: "bridge" }
    if (/^(chorus|c$)|pallavi|பல்லவி/.test(text)) return { type: "chorus" }
    if (/^(intro|i$)/.test(text)) return { type: "intro" }
    if (!text || text === "." || /^(verse|vers|stanza|saranam|charanam|சரணம்)\s*\d*$/.test(text)) return { type: "verse", number }
    return { type: "other" }
}

// the stanzas of a song in order, with the same labels and keys everywhere
export function getStanzaInfos(refs: Ref[], slides: { [key: string]: any } | undefined): StanzaInfo[] {
    const groups: { id: string; name: string; index: number; key: string; type: StanzaType; number?: number; custom: string }[] = []
    new Set(refs.map(getStanzaId)).forEach((id) => {
        const slide = id ? slides?.[id] : null
        if (!slide) return

        const all = refs.filter((ref) => getStanzaId(ref) === id)
        const key = String(all.map((ref) => ref.data?.actions?.slide_shortcut?.key).find(Boolean) || slide.actions?.slide_shortcut?.key || "").toLowerCase()
        const name = (slide.group || "").trim()
        const byName = getNameType(name)
        // translated names
        const type = byName.type === "other" && slide.globalGroup ? getNameType(slide.globalGroup).type : byName.type

        // a slide called "Verse" with the chorus key is the chorus
        const keyType = getKeyType(key)
        const isMarked = type === "verse" && !!keyType && keyType !== "verse"
        groups.push({ id: id!, name, index: all[0].layoutIndex ?? 0, key, type: isMarked ? (keyType as StanzaType) : type, number: isMarked ? undefined : byName.number, custom: getCustomName(slide.stanzaLabel) })
    })

    // songs made before had the verse keys in order for everything, so there they don't tell the verse number
    const keysInOrder = isKeysInOrder(groups)

    let verses = 0
    groups.forEach((group) => {
        if (group.type !== "verse") return
        const byKey = keysInOrder ? 0 : VERSE_KEYS.indexOf(group.key) + 1
        group.number = group.number || byKey || verses + 1
        verses = Math.max(verses, group.number)
    })

    // KEYS

    const used = new Set(groups.map((a) => a.key).filter(Boolean))
    const claim = (key: string | undefined) => {
        if (!key || used.has(key)) return ""
        used.add(key)
        return key
    }
    const keys = groups.map((group) => group.key || claim(group.type === "verse" ? VERSE_KEYS[group.number! - 1] : TYPE_KEYS[group.type as keyof typeof TYPE_KEYS]))

    return groups.map((group, i) => {
        // everything else (like a pre-chorus) has the ones after the last verse
        const key = keys[i] || claim(VERSE_KEYS.slice(verses).find((a) => !used.has(a)))
        const typeLabel = TYPE_LABELS[group.type as keyof typeof TYPE_LABELS]
        // a name set on this song only, the key and number stay
        const label = group.custom || typeLabel || (group.type === "verse" ? `Verse ${group.number}` : group.name.replaceAll("_", " ").replace(/(^|[\s-])\p{L}/gu, (a) => a.toUpperCase()))
        return { id: group.id, index: group.index, type: group.type, number: group.number, label, badge: group.type === "verse" ? String(group.number) : label[0] || "", key }
    })
}

const isKeysInOrder = (groups: { type: StanzaType; key: string }[]) => groups.some((a) => a.type in TYPE_KEYS && VERSE_KEYS.includes(a.key))

// the stanza a key is for: "a" is the chorus, "w" is verse 2
export function findStanzaByKey(infos: StanzaInfo[], key: string): StanzaInfo | undefined {
    const type = getKeyType(key)
    const byLabel = infos.find((a) => a.type === type && (type !== "verse" || a.number === VERSE_KEYS.indexOf(key) + 1))
    const byKey = infos.find((a) => a.key === key)
    return isKeysInOrder(infos) ? byLabel || byKey : byKey || byLabel
}

// a line that only has a label, without needing brackets: "Chorus", "(Intro)", "Verse 2 -", "பல்லவி"
export function getLabelLine(line: string): string {
    const text = line
        .trim()
        .replace(/^[([{*#_\-–—\s]+|[)\]}*#_\-–—:.\s]+$/g, "")
        .trim()
    return /^(verse|stanza|saranam|charanam|chorus|refrain|pallavi|anu\s*pallavi|intro|outro|bridge|pre[\s-]?chorus|சரணம்|பல்லவி|அனு\s*பல்லவி)\s*\d{0,2}$/i.test(text) ? text : ""
}

// the stage only redraws when this changes: an edit of the words has to change it
export function getTextKey(items: any[] | undefined): string {
    return JSON.stringify((items || []).map((item) => [item?.style, item?.align, item?.lines]))
}

// THE PLACE WHEN THE SONG IS EDITED
// the furthest stanza reached is a place in the order of the song, so it has to be found again after an edit

// every slide is where it was, some possibly with a new id (a change of groups can give a slide one)
export function isSameOrder(before: Ref[], after: Ref[]): boolean {
    if (before.length !== after.length) return false
    const known = new Set(before.map((ref) => ref.id))
    return after.every((ref, i) => ref.id === before[i]!.id || !known.has(ref.id))
}

// -1 (start over) only when the slide it was at is gone
export function carryMark(before: Ref[], after: Ref[], mark: number): number {
    if (mark < 0 || !before[mark]) return -1
    if (isSameOrder(before, after)) return getStanzaStart(after[mark]!)

    // slides were added, removed or moved: the closest place the same slide is now
    const places = after.map((ref, i) => (ref.id === before[mark]!.id ? i : -1)).filter((i) => i >= 0)
    if (!places.length) return -1
    const place = places.reduce((best, i) => (Math.abs(i - mark) < Math.abs(best - mark) ? i : best))
    return getStanzaStart(after[place]!)
}

// a custom stanza name, anything else than text counts as none
export function getCustomName(value: unknown): string {
    return typeof value === "string" ? value.trim() : ""
}

// the name of every group of the song as the stanza cards show it, by the id of its slide
export function getGroupNames(refs: Ref[], slides: { [key: string]: any } | undefined): { [id: string]: string } {
    // other groups (like the slides of a presentation) keep their names
    const stanzas = getStanzaInfos(refs, slides).filter((a) => a.type !== "other" || getCustomName(slides?.[a.id]?.stanzaLabel))
    const labels = Object.fromEntries(stanzas.map((a) => [a.id, a.label]))
    return Object.fromEntries(refs.filter((ref) => labels[getStanzaId(ref)!]).flatMap((ref) => [[ref.id, labels[getStanzaId(ref)!]!], [getStanzaId(ref)!, labels[getStanzaId(ref)!]!]]))
}

// the name on the card, or its short form when only a letter was asked for: "V2"
export function getShownName(asked: string, name: string) {
    return asked.length === 1 ? name[0] + (name.match(/ (\d+)$/)?.[1] || "") : name
}
