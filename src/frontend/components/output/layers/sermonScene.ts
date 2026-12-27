// The slides of a Live Sermon as HTML. All text and paths from the file are escaped here.
// Each kind has several forms, from rich to simple. The first one that fits is used, and the text is never smaller than in the presentation.
import { escapeHtml as esc, type SermonIcon, type SermonTexts } from "../../../../common/sermonFile"
import type { Slide } from "../../../../types/Show"

type SermonData = NonNullable<Slide["sermon"]>

const ICONS: { [key in SermonIcon | "next"]: string } = {
    heart: "M24 41C10 31 5 24 5 16.5A9.5 9.5 0 0 1 24 13a9.5 9.5 0 0 1 19 3.5C43 24 38 31 24 41Z",
    shield: "M24 5l16 6v12c0 10-7 17-16 20C15 40 8 33 8 23V11Z|M16 24l6 6 11-12",
    check: "M9 25l10 10L39 13",
    x: "M12 12l24 24|M36 12L12 36",
    swap: "M7 17h32l-8-8|M41 31H9l8 8",
    people: "M17 21a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z|M5 39c0-8 5-12 12-12s12 4 12 12|M32 21a5 5 0 1 0-2-10|M35 28c5 1 8 5 8 11",
    path: "M10 42c0-14 28-10 28-22S22 12 22 6|M38 42h.1",
    list: "M18 12h22|M18 24h22|M18 36h22|M8 12h.1|M8 24h.1|M8 36h.1",
    next: "M10 18l14 14 14-14"
}

const icon = (id: keyof typeof ICONS, delay: number) =>
    `<svg viewBox="0 0 48 48" style="--i:${delay}">${ICONS[id]
        .split("|")
        .map((d) => `<path pathLength="1" d="${d}"/>`)
        .join("")}</svg>`
export const getIconSvg = (id: SermonIcon) => icon(id, 0)
const badge = (id: SermonIcon, delay: number) => `<div class="ic pop" style="--i:${delay}">${icon(id, delay + 250)}</div>`

class Words {
    constructor(public time = 350) {}

    write(text: string, gap = 38) {
        return text
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .map((word) => `<span class="w" style="--i:${(this.time += gap)}">${esc(word)}</span>`)
            .join(" ")
    }

    mark(text: string, key: string, big = false) {
        if (!key) return this.write(text)
        let start = text.indexOf(key)
        if (start < 0) return this.write(text)
        let end = start + key.length
        // always whole words, so no space gets into a word
        while (start > 0 && !/\s/.test(text[start - 1])) start--
        while (end < text.length && !/\s/.test(text[end])) end++
        const before = this.write(text.slice(0, start))
        const marked = `<span class="k${big ? " big" : ""}" style="--i:${this.time + 300}">${this.write(text.slice(start, end))}</span>`
        return [before, marked, this.write(text.slice(end))].filter(Boolean).join(" ")
    }
}

// a slide can be in one language only
const under = (second: string) => (second ? `<p class="e2">${second}</p>` : "")
const pair = ([first, second]: SermonTexts, big = "") => `<div><p${big}>${first}</p>${under(second)}</div>`

// both languages as plain lines, under a large camera
export function getLineHtml({ text, animation }: SermonData): string {
    const words = new Words()
    const first = `<p class="key">${words.write(text[0])}</p>`
    return text[1] ? `${first}<p${animation?.type === "verse" ? ' class="verse"' : ""}>${words.write(text[1])}</p>` : first
}

// null when there is no such form
export function getSermonHtml({ text, animation }: SermonData, form: number, previousPoint = 0): string | null {
    const words = new Words()
    if (!animation || animation.type === "art") return null

    if (animation.type === "verse") return form === 0 ? `<p class="ref">${esc(text[0])}</p><p class="verse">${words.write(text[1])}</p>` : null

    if (animation.type === "timeline") {
        if (form > 1) return null
        const { points, at, key } = animation
        const last = points.length - 1
        words.time = 700
        const dots = points.map((point, i) => `<b class="${i === at ? "on" : ""}" style="left:${(i / last) * 100}%">${esc(point)}</b>`).join("")
        return `<div class="tl"><i style="--f:${previousPoint / last};--b:${at / last}"></i>${dots}</div><p>${words.mark(text[0], key[0], form === 0)}</p>${under(words.mark(text[1], key[1]))}`
    }

    if (animation.type === "list") {
        if (form > 0) return null
        return `<div class="ls">${animation.items.map((item, i) => `<div class="cd ro rise ${i === animation.at ? "g" : "q"}" style="--i:${i * 140}"><div class="ic">${i + 1}</div>${pair([esc(item[0]), esc(item[1])])}</div>`).join("")}</div>`
    }

    // one tight card, for long text
    if (form === 3 || form === 4) {
        const line = (i: number) => {
            if (!text[i]) return ""
            if (animation.type === "thought") return words.mark(text[i], animation.key[i])
            const quiet = `<span class="dim">${words.write(animation.first[i], 30)}</span>`
            words.time += 250
            return `${quiet} <span class="k" style="--i:${words.time + 300}">${words.write(animation.second[i])}</span>`
        }
        const top = form === 3 ? badge(animation.type === "compare" ? "check" : animation.icon, 200) : ""
        return `<div class="cd one ${form === 3 ? "ti" : ""} rise" style="--i:0">${top}<p>${line(0)}</p>${under(line(1))}</div>`
    }
    if (form > 4) return null

    const shape = form === 2 ? "co" : "ro"
    const big = form === 0

    if (animation.type === "thought") {
        return `<div class="cd st ${shape} rise" style="--i:0">${badge(animation.icon, 200)}${pair([words.mark(text[0], animation.key[0], big), words.mark(text[1], animation.key[1])])}</div>`
    }

    const quiet = pair([words.write(animation.first[0]), words.write(animation.first[1], 24)])
    words.time = Math.max(words.time + 150, 1100)
    const start = words.time
    const gold = pair([words.write(animation.second[0], 45), words.write(animation.second[1], 28)], big ? ' class="big"' : "")
    return `<div class="cp ${shape}2"><div class="cd q ${shape} rise" style="--i:0">${badge(animation.icon, 150)}${quiet}</div><div class="ch"><span class="pop" style="--i:${start - 350}">${icon("next", start - 200)}</span></div><div class="cd g ${shape} ${form === 2 ? "rise" : "op"}" style="--i:${start - 150}">${badge("check", start)}${gold}</div></div>`
}

export const SERMON_FORMS = 5

// true when all of the text is inside its place
export function fitsInPlace(element: HTMLElement): boolean {
    const height = Array.from(element.children).reduce((sum, child) => {
        const style = getComputedStyle(child)
        return sum + (child as HTMLElement).offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom)
    }, 0)
    const above = element.querySelector(".co") ? 48 : element.querySelector(".one.ti") ? 44 : 0
    if (height + above > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 2) return false
    return Array.from(element.querySelectorAll("p")).every((p) => p.scrollWidth <= p.clientWidth + 1)
}
