import { execFileSync } from "child_process"
import fs from "fs"
import os from "os"
import path from "path"
import { beforeAll, describe, expect, it, vi } from "vitest"

// only the app folder and ffmpeg lookup are faked, the ffmpeg processes are real
const folder = vi.hoisted(() => ({ dir: "" }))
vi.mock("electron", () => ({ app: { getPath: () => folder.dir } }))
vi.mock("../IPC/main", () => ({ sendToMain: vi.fn() }))
vi.mock("../streaming/ffmpegManager", () => ({ resolveFfmpegPath: async () => "ffmpeg" }))

const { getPlayableVideo } = await import("./videoCompat")

function hasFfmpegEncoders(): boolean {
    try {
        const encoders = execFileSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" })
        return ["prores_ks", "libvpx-vp9", "libx264"].every((a) => encoders.includes(a))
    } catch {
        return false
    }
}

const describeIfFfmpeg = hasFfmpegEncoders() ? describe : describe.skip

describeIfFfmpeg("converting a video the player can't decode (real ffmpeg)", () => {
    let transparent = ""
    let opaque = ""
    let normal = ""

    beforeAll(() => {
        folder.dir = fs.mkdtempSync(path.join(os.tmpdir(), "freeshow-video-"))
        const make = (name: string, args: string[]) => {
            const file = path.join(folder.dir, name)
            execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=red@0.5:s=160x90:r=10:d=1,format=rgba", ...args, file])
            return file
        }

        // ProRes 4444 with a transparent background, like the ones from video editors
        transparent = make("logo.mov", ["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le"])
        opaque = make("clip.mov", ["-vf", "format=yuv422p10le", "-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le"])
        normal = make("plain.mp4", ["-vf", "format=yuv420p", "-c:v", "libx264", "-pix_fmt", "yuv420p"])
    })

    // what ffmpeg prints about the file (ffprobe is not always installed with it)
    const codecOf = (file: string) => {
        try {
            execFileSync("ffmpeg", ["-hide_banner", "-i", file], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
            return ""
        } catch (err: any) {
            return String(err.stderr || "")
        }
    }

    it("converts ProRes with transparency to WebM that keeps the transparency", async () => {
        const result = await getPlayableVideo({ path: transparent })
        expect(result.converted).toBe(true)
        expect(result.path.endsWith(".webm")).toBe(true)
        expect(codecOf(result.path)).toMatch(/Video: vp9/)
        expect(codecOf(result.path)).toMatch(/alpha_mode\s*:\s*1/)
        // the original is untouched
        expect(codecOf(transparent)).toMatch(/Video: prores/)
    }, 60000)

    it("converts ProRes without transparency to MP4", async () => {
        const result = await getPlayableVideo({ path: opaque })
        expect(result.converted).toBe(true)
        expect(codecOf(result.path)).toMatch(/Video: h264/)
    }, 60000)

    it("uses the converted copy again, and plays other videos as they are", async () => {
        const first = await getPlayableVideo({ path: transparent })
        const again = await getPlayableVideo({ path: transparent })
        expect(again).toEqual(first)

        expect(await getPlayableVideo({ path: normal })).toEqual({ path: normal, converted: false })
    }, 60000)
})
