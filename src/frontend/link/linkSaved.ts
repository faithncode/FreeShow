import type { LinkConfig } from "../../types/Link"

// The computers this one can connect to, and the settings that go with each (no app imports, so it can be tested)

export interface LinkConnection {
    ip?: string
    port?: number
    code?: string
    // songs and projects are only kept the same when this is on: two services can have their own
    share?: boolean
    // the saved computer these values belong to
    active?: string
}
export interface SavedComputer extends Omit<LinkConnection, "active"> {
    id: string
    name: string
}
type Role = "" | LinkConfig["role"]
export interface LinkConnections extends LinkConnection {
    role?: Role
    enabled?: boolean
    follow?: boolean
    // what the stage monitor of this computer shows: its own view of the song, or the stage screen of the main computer
    stageMode?: "own" | "main"
    stagePort?: number
    // set while the main computer's stage screen is used, read by the output window
    stageUrl?: string
    saved?: SavedComputer[]
    // last used when another role is chosen, so the code is still the same when going back
    roles?: { [role: string]: LinkConnection }
}

const getConnection = ({ ip, port, code, share, active }: LinkConnection): LinkConnection => ({ ip, port, code, share, active })
const getValues = ({ ip, port, code, share }: LinkConnection): Omit<LinkConnection, "active"> => ({ ip, port, code, share })

// the code of the main computer is made once, and after that only when someone asks for a new one
export function changeRole(link: LinkConnections, role: Role, createCode: () => string): LinkConnections {
    const roles = { ...link.roles, ...(link.role ? { [link.role]: getConnection(link) } : {}) }
    const previous = getConnection(roles[role] || {})

    return { ...previous, code: previous.code || (role === "host" ? createCode() : ""), roles, role, enabled: role === "host", follow: undefined }
}

// a saved computer is updated as well, so a new address or code is only entered once
export function changeConnection(link: LinkConnections, values: Omit<LinkConnection, "active">): LinkConnections {
    const isSaved = link.role === "client" && !!link.active
    return { ...values, ...(isSaved ? { saved: (link.saved || []).map((a) => (a.id === link.active ? { ...a, ...values } : a)) } : {}) }
}

export function saveComputer(link: LinkConnections, id: string, name: string): LinkConnections {
    const saved = link.saved || []
    const existing = saved.find((a) => a.ip === link.ip && (a.port || 0) === (link.port || 0))
    if (existing) return { active: existing.id, saved: saved.map((a) => (a === existing ? { ...a, ...getValues(link) } : a)) }

    return { active: id, saved: [...saved, { id, name: name.trim() || link.ip || "", ...getValues(link) }] }
}

export function useComputer(link: LinkConnections, id: string): LinkConnections | null {
    const computer = link.saved?.find((a) => a.id === id)
    if (!computer) return null
    // it follows again, also if that was turned off for the last one
    return { ...getValues(computer), active: id, role: "client", enabled: true, follow: undefined }
}

export const renameComputer = (link: LinkConnections, id: string, name: string): LinkConnections => ({ saved: (link.saved || []).map((a) => (a.id === id && name.trim() ? { ...a, name: name.trim() } : a)) })

// still linked if it's the one in use, it's just not in the list
export const removeComputer = (link: LinkConnections, id: string): LinkConnections => ({ saved: (link.saved || []).filter((a) => a.id !== id), ...(link.active === id ? { active: undefined } : {}) })

// nothing is shared with another computer until it's turned on, so songs are not carried from one service to the other
export const addComputer = (): LinkConnections => ({ ip: "", code: "", port: undefined, share: false, active: undefined, enabled: false, follow: undefined })

export const isSharing = (link: LinkConnections) => link.share !== false

// the one in use is tried first, so a computer that answers is never swapped for another
export function getPairingOrder(link: LinkConnections): SavedComputer[] {
    const saved = link.saved || []
    return [...saved.filter((a) => a.id === link.active), ...saved.filter((a) => a.id !== link.active)]
}

// the saved computer to connect to, from the ones that answered (null when none did)
export const choosePairing = (link: LinkConnections, reachable: string[]): string | null => getPairingOrder(link).find((a) => reachable.includes(a.id))?.id ?? null
