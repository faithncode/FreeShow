import net from "net"

export interface ProbeTarget {
    id: string
    ip: string
    port: number
}

// which of the computers accept a connection, all asked at once: nothing here can fail or take longer than the timeout
export async function probeComputers(targets: ProbeTarget[], timeoutMs = 1500): Promise<string[]> {
    const results = await Promise.all(
        targets.map(
            (target) =>
                new Promise<string | null>((resolve) => {
                    const socket = net.connect({ host: target.ip, port: target.port })
                    const finish = (found: boolean) => {
                        socket.destroy()
                        resolve(found ? target.id : null)
                    }
                    socket.setTimeout(timeoutMs, () => finish(false))
                    socket.once("connect", () => finish(true))
                    socket.once("error", () => finish(false))
                })
        )
    )
    return results.filter((id): id is string => id !== null)
}
