import { describe, expect, it } from "vitest"

// the module imports electron, which is not needed for the parts tested here
import { vi } from "vitest"
vi.mock("electron", () => ({ app: { getPath: () => "/tmp" } }))
vi.mock("../IPC/main", () => ({ sendToMain: vi.fn() }))
vi.mock("../streaming/ffmpegManager", () => ({ resolveFfmpegPath: async () => null }))

const { parseProbe, needsConversion, getConvertSettings, getPlayableVideo } = await import("./videoCompat")

const prores = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'logo.mov':
  Duration: 00:00:10.50, start: 0.000000, bitrate: 24000 kb/s
  Stream #0:0[0x1](eng): Video: prores (4444) (ap4h / 0x68347061), yuva444p12le(bt709, progressive), 1920x1080, 30 fps
  Stream #0:1[0x2](eng): Data: none (tmcd / 0x64636D74)`

const h264 = `  Duration: 00:01:02.04, start: 0.000000, bitrate: 8000 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1920x1080, 25 fps
  Stream #0:1[0x2](und): Audio: aac (LC), 48000 Hz, stereo`

describe("video compatibility", () => {
    it("reads the video codec, transparency and length", () => {
        expect(parseProbe(prores)).toEqual({ codec: "prores", alpha: true, duration: 10.5 })
        expect(parseProbe(h264)).toEqual({ codec: "h264", alpha: false, duration: 62.04 })
        expect(parseProbe("No such file")).toBe(null)
    })

    it("converts only codecs the player can't decode", () => {
        expect(needsConversion(parseProbe(prores))).toBe(true)
        expect(needsConversion(parseProbe(h264))).toBe(false)
        expect(needsConversion(null)).toBe(false)
    })

    it("keeps transparency with WebM, and uses MP4 otherwise", () => {
        expect(getConvertSettings({ codec: "prores", alpha: true, duration: 1 }).extension).toBe("webm")
        expect(getConvertSettings({ codec: "prores", alpha: false, duration: 1 }).extension).toBe("mp4")
        expect(getConvertSettings({ codec: "prores", alpha: true, duration: 1 }).args).toContain("yuva420p")
    })

    it("leaves other paths and files alone", async () => {
        expect(await getPlayableVideo({ path: "https://example.com/a.mov" })).toEqual({ path: "https://example.com/a.mov", converted: false })
        expect(await getPlayableVideo({ path: "/nowhere/missing.mov" })).toEqual({ path: "/nowhere/missing.mov", converted: false })
        expect(await getPlayableVideo({ path: "/tmp/photo.png" })).toEqual({ path: "/tmp/photo.png", converted: false })
    })
})
