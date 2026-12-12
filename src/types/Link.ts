// Two FreeShow computers linked over the local network: one hosts, the other one connects to its IP address

export type LinkRole = "host" | "client"

export interface LinkConfig {
    role: LinkRole
    // the code shown on the host, has to be entered on the client
    code: string
    port: number
    // client only
    ip?: string
}

export type LinkError = "code" | "locked" | "busy" | "same" | "port" | "unreachable"

export interface LinkStatus {
    state: "off" | "waiting" | "connecting" | "connected" | "error"
    peer?: { id: string; name: string }
    error?: LinkError
}

export interface LinkMessage {
    type: string
    data?: any
    // set when a reply is expected / when this is the reply
    requestId?: string
    replyTo?: string
}

export interface LinkShowFile {
    id: string
    show: any
    // the file it was saved as before, if it was renamed
    previousName?: string
}

export const LINK_PORT = 5514
