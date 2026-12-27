import { escapeHtml, getAnimationFiles, getSermonReport, hasSameWords, type SermonFile } from "../../common/sermonFile"
import type { Show } from "../../types/Show"
import { activePopup, alertMessage } from "../stores"
import { convertPowerpoint } from "./powerpoint/powerpointImporter"

type SermonImport = { errors: string[]; warnings: string[]; sermon: SermonFile | null; folder: string; presentation: any }

// The presentation goes through the normal Sermon PPT import, and the animations are added to its slides afterwards
export function convertSermons(data: { name?: string; content: any }[]) {
    const reports: string[] = []
    const notImported = (name: string, errors: string[]) => reports.push(`<b>${escapeHtml(name)}</b><br>Not imported.<br>${errors.map(escapeHtml).join("<br>")}`)

    const files = data
        .map(({ name = "", content }: { name?: string; content: SermonImport }) => ({ name: content.sermon?.title || name, content: content.presentation, sermonImport: content, imported: false }))
        .filter(({ name, content, sermonImport }) => {
            if (content) return true
            notImported(name, sermonImport.errors)
            return false
        })

    const showReport = () => {
        files.filter((a) => !a.imported).forEach((a) => notImported(a.name, ["The presentation in the file could not be read."]))
        alertMessage.set(reports.join("<br><br>"))
        activePopup.set("alert")
    }

    if (!files.length) return showReport()

    convertPowerpoint(files, {
        mergeNoTextSlides: true,
        onShow: (file, show, slideIds) => {
            file.imported = true
            const { warnings, animated } = addAnimations(show, slideIds, file.sermonImport)
            reports.push(getSermonReport(show.name, slideIds.filter(Boolean).length, animated, warnings))
        },
        onDone: showReport
    })
}

export function addAnimations(show: Show, slideIds: (string | undefined)[], { sermon, folder, warnings: found }: Pick<SermonImport, "sermon" | "folder" | "warnings">) {
    const warnings = [...found]
    let animated = 0
    if (!sermon?.theme) return { warnings, animated }

    sermon.slides.forEach(({ text, animation, shot }, i) => {
        const slide = show.slides[slideIds[i] || ""]
        if (!slide || !animation) return

        const data = { text, animation, ...(shot ? { shot } : {}) }
        if (!hasSameWords(data, slide.items)) {
            warnings.push(`Slide ${i + 1}: the animation does not have the same words as the slide.`)
            return
        }

        slide.sermon = data
        animated++
    })

    if (animated) show.sermon = { theme: sermon.theme, files: Object.fromEntries(getAnimationFiles(sermon).map((name) => [name, { path: `${folder.replace(/\\/g, "/")}/${name}` }])) }
    return { warnings, animated }
}
