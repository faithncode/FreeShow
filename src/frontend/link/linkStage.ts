import type { LinkConnections } from "./linkSaved"

const STAGE_PORT = 5511

// the stage page of the main computer, shown on the stage monitor of this one (empty: it shows its own view)
export function getStageUrl(link: LinkConnections, connected: boolean): string {
    if (!connected || !link.enabled || link.role !== "client" || link.stageMode !== "main") return ""

    const ip = (link.ip || "").trim()
    // only an address, nothing that could change where the page is loaded from
    if (!/^[A-Za-z0-9.-]+$/.test(ip)) return ""
    return `http://${ip}:${Number(link.stagePort) || STAGE_PORT}/`
}
