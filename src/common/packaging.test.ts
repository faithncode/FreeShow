import { readdirSync, readFileSync, statSync } from "fs"
import { join } from "path"
import { describe, expect, it } from "vitest"

const root = join(__dirname, "..", "..")

function listFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name)
        return statSync(path).isDirectory() ? listFiles(path) : [path]
    })
}

describe("packaging", () => {
    // the app crashed on start when the main process imported from src/common but build/common was not in the installer
    it("includes build/common in the packaged files when the main process imports from src/common", () => {
        const importsCommon = listFiles(join(root, "src", "electron")).some((file) => /\.ts$/.test(file) && !/\.test\.ts$/.test(file) && /from ["'](\.\.\/)+common\//.test(readFileSync(file, "utf8")))
        const config = readFileSync(join(root, "config", "building", "electron-builder.yaml"), "utf8")

        expect(importsCommon).toBe(true)
        expect(config).toMatch(/^\s*- build\/common\/\*\*\s*$/m)
    })
})
