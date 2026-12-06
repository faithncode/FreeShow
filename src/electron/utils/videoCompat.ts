// Videos the built in player can't decode (like ProRes from video editors) are converted to a copy that it can play.
// The original file is never changed, and the copy is kept in the user data folder so it is only made once.

import { execFile, spawn } from "child_process"
import crypto from "crypto"
import { app } from "electron"
import fs from "fs"
import path from "path"
import { promisify } from "util"
import { ToMain } from "../../types/IPC/ToMain"
import { sendToMain } from "../IPC/main"
import { resolveFfmpegPath } from "../streaming/ffmpegManager"

const execFileAsync = promisify(execFile)

export type VideoProbe = { codec: string; alpha: boolean; duration: number }
export type PlayableVideo = { path: string; converted: boolean; error?: "no_ffmpeg" | "failed" }

// codecs the player can't decode (the same ones the unsupported video message was for)
const UNSUPPORTED_CODECS = ["prores", "hevc", "dnxhd", "cfhd", "hap", "qtrle"]
// the container is not what decides if a video plays, so only the common video files are checked
const VIDEO_EXTENSIONS = [".mov", ".mp4", ".m4v", ".mkv", ".avi", ".mxf", ".mts", ".m2ts", ".ts"]

export const needsConversion = (probe: VideoProbe | null): boolean => !!probe && UNSUPPORTED_CODECS.includes(probe.codec)

const ALPHA_FORMATS = /\b(yuva\w*|rgba\w*|bgra\w*|argb\w*|abgr\w*|gbrap\w*|ayuv\w*|ya\d+\w*)\b/

// reads the first video stream from what "ffmpeg -i <file>" prints
export function parseProbe(output: string): VideoProbe | null {
    const line = output.split("\n").find((a) => /Stream #\d+:\d+.*: Video:/.test(a))
    if (!line) return null

    const codec = line.match(/Video:\s*([a-z0-9_]+)/i)?.[1]?.toLowerCase() || ""
    const time = output.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
    const duration = time ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]) : 0

    return { codec, alpha: ALPHA_FORMATS.test(line), duration }
}

// WebM keeps the transparent background, other videos become MP4
export function getConvertSettings(probe: VideoProbe): { extension: "webm" | "mp4"; args: string[] } {
    if (probe.alpha) {
        return {
            extension: "webm",
            args: ["-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "32", "-row-mt", "1", "-auto-alt-ref", "0", "-deadline", "good", "-cpu-used", "4", "-c:a", "libopus", "-b:a", "160k", "-f", "webm"]
        }
    }

    return {
        extension: "mp4",
        args: ["-c:v", "libx264", "-preset", "fast", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "192k", "-f", "mp4"]
    }
}

// "file://" and encoded paths are used by the player
function toFilePath(value: string): string {
    let filePath = value.startsWith("file://") ? value.slice(7) : value
    try {
        if (/%[0-9a-fA-F]{2}/.test(filePath)) filePath = decodeURIComponent(filePath)
    } catch {}
    return filePath
}

const getCacheDir = () => path.join(app.getPath("userData"), "converted-videos")

function getCacheName(filePath: string, stat: fs.Stats): string {
    const hash = crypto.createHash("sha1").update(`${filePath}|${stat.size}|${stat.mtimeMs}`).digest("hex").slice(0, 16)
    const name = path
        .basename(filePath, path.extname(filePath))
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 40)
    return `${name}_${hash}`
}

const probes = new Map<string, VideoProbe | null>()
const inProgress = new Map<string, Promise<PlayableVideo>>()
// one conversion at a time, so playing other things stays smooth
let queue: Promise<unknown> = Promise.resolve()

async function probeVideo(ffmpeg: string, filePath: string, key: string): Promise<VideoProbe | null> {
    if (probes.has(key)) return probes.get(key) || null

    // ffmpeg always exits with an error when no output file is given, the info is in its output
    const output = await execFileAsync(ffmpeg, ["-hide_banner", "-i", filePath], { windowsHide: true, timeout: 20000, maxBuffer: 5 * 1024 * 1024 })
        .then((a) => a.stderr)
        .catch((err) => String(err?.stderr || ""))

    const probe = parseProbe(output)
    probes.set(key, probe)
    return probe
}

function convert(ffmpeg: string, filePath: string, outputPath: string, probe: VideoProbe, progressKey: string, name: string): Promise<boolean> {
    const settings = getConvertSettings(probe)
    const partial = `${outputPath}.partial`
    const args = ["-y", "-hide_banner", "-nostats", "-progress", "pipe:1", "-i", filePath, "-map", "0:v:0", "-map", "0:a:0?", ...settings.args, partial]

    return new Promise((resolve) => {
        const child = spawn(ffmpeg, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] })
        let lastPercent = -1
        let stderr = ""

        child.stdout?.on("data", (chunk: Buffer) => {
            const match = [...chunk.toString().matchAll(/out_time_us=(\d+)/g)].pop()
            if (!match || !probe.duration) return

            const percent = Math.min(99, Math.round((Number(match[1]) / 1_000_000 / probe.duration) * 100))
            if (percent === lastPercent) return
            lastPercent = percent
            sendToMain(ToMain.MEDIA_DOWNLOAD_PROGRESS, { url: progressKey, name, progress: percent, total: 100, status: "downloading" })
        })
        child.stderr?.on("data", (chunk: Buffer) => (stderr = (stderr + chunk.toString()).slice(-2000)))

        const failed = () => {
            fs.rm(partial, { force: true }, () => {})
            sendToMain(ToMain.MEDIA_DOWNLOAD_PROGRESS, { url: progressKey, name, progress: 0, total: 0, status: "error" })
            resolve(false)
        }

        child.on("error", failed)
        child.on("close", (code) => {
            if (code !== 0) {
                console.error("Video conversion failed:", filePath, stderr.split("\n").slice(-4).join("\n"))
                return failed()
            }

            fs.rename(partial, outputPath, (err) => {
                if (err) return failed()
                sendToMain(ToMain.MEDIA_DOWNLOAD_PROGRESS, { url: progressKey, name, progress: 100, total: 100, status: "complete" })
                resolve(true)
            })
        })
    })
}

// the path to play: the video itself, or a converted copy when its codec can't be played
export async function getPlayableVideo(data: { path: string }): Promise<PlayableVideo> {
    const original: PlayableVideo = { path: data.path, converted: false }
    if (typeof data.path !== "string" || !data.path || /^(https?|data|blob|freeshow-protected):/.test(data.path)) return original

    const filePath = toFilePath(data.path)
    if (!VIDEO_EXTENSIONS.includes(path.extname(filePath).toLowerCase())) return original

    let stat: fs.Stats
    try {
        stat = await fs.promises.stat(filePath)
        if (!stat.isFile()) return original
    } catch {
        return original
    }

    const base = path.join(getCacheDir(), getCacheName(filePath, stat))
    // already converted before
    for (const extension of ["webm", "mp4"]) {
        if (fs.existsSync(`${base}.${extension}`)) return { path: `${base}.${extension}`, converted: true }
    }

    const running = inProgress.get(base)
    if (running) return running

    const task = (async (): Promise<PlayableVideo> => {
        const ffmpeg = await resolveFfmpegPath()
        if (!ffmpeg) return { ...original, error: "no_ffmpeg" }

        const probe = await probeVideo(ffmpeg, filePath, base)
        if (!needsConversion(probe)) return original

        fs.mkdirSync(getCacheDir(), { recursive: true })
        const outputPath = `${base}.${getConvertSettings(probe!).extension}`
        const name = `Converting ${path.basename(filePath)}`

        const done = queue.then(() => convert(ffmpeg, filePath, outputPath, probe!, `convert:${base}`, name))
        queue = done.catch(() => {})
        return (await done) ? { path: outputPath, converted: true } : { ...original, error: "failed" }
    })().finally(() => inProgress.delete(base))

    inProgress.set(base, task)
    return task
}

// converts the video, and saves the result next to the original so it can be used like any other media file
export async function convertVideoFile(data: { path: string }): Promise<PlayableVideo> {
    const result = await getPlayableVideo(data)
    if (!result.converted) return result

    const source = toFilePath(data.path)
    const extension = path.extname(result.path)
    let target = path.join(path.dirname(source), `${path.basename(source, path.extname(source))} (converted)${extension}`)
    for (let i = 2; fs.existsSync(target) && i < 1000; i++) target = target.replace(/( \(\d+\))?(\.\w+)$/, ` (${i})$2`)

    try {
        await fs.promises.copyFile(result.path, target)
    } catch (err) {
        console.error("Could not save the converted video:", err)
        return { path: data.path, converted: false, error: "failed" }
    }

    return { path: target, converted: true }
}
