import net from "net"
import { afterEach, describe, expect, it } from "vitest"
import { probeComputers } from "./linkProbe"

const servers: net.Server[] = []
afterEach(() => servers.splice(0).forEach((a) => a.close()))

const listen = () =>
    new Promise<number>((resolve) => {
        const server = net.createServer((socket) => socket.destroy())
        servers.push(server)
        server.listen(0, "127.0.0.1", () => resolve((server.address() as net.AddressInfo).port))
    })

describe("probeComputers", () => {
    it("returns the ids that accept a connection", async () => {
        const open = await listen()
        const closed = await listen()
        servers.pop()!.close()
        const found = await probeComputers([
            { id: "open", ip: "127.0.0.1", port: open },
            { id: "closed", ip: "127.0.0.1", port: closed }
        ])
        expect(found).toEqual(["open"])
    })

    it("gives up after the timeout", async () => {
        const start = Date.now()
        const found = await probeComputers([{ id: "slow", ip: "10.255.255.1", port: 5514 }], 200)
        expect(found).toEqual([])
        expect(Date.now() - start).toBeLessThan(1000)
    })

    it("returns an empty list for no targets", async () => {
        expect(await probeComputers([])).toEqual([])
    })
})
