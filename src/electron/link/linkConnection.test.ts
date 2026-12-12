import { afterEach, describe, expect, it } from "vitest"
import type { LinkMessage, LinkStatus } from "../../types/Link"
import { createLinkConnection } from "./linkConnection"

const PORT = 45514
const links: ReturnType<typeof createLinkConnection>[] = []

function create(id: string, name = id) {
    const statuses: LinkStatus[] = []
    const messages: LinkMessage[] = []
    const link = createLinkConnection({ self: { id, name }, onStatus: (a) => statuses.push(a), onMessage: (a) => messages.push(a) })
    links.push(link)
    return { link, statuses, messages, last: () => statuses[statuses.length - 1] }
}

async function until(check: () => boolean, ms = 8000) {
    const end = Date.now() + ms
    while (!check()) {
        if (Date.now() > end) throw new Error("Timed out")
        await new Promise((resolve) => setTimeout(resolve, 20))
    }
}

const hostConfig = { role: "host" as const, code: "123456", port: PORT }
const clientConfig = { role: "client" as const, code: "123456", port: PORT, ip: "127.0.0.1" }

afterEach(async () => {
    await Promise.all(links.splice(0).map((link) => link.stop()))
})

describe("linkConnection", () => {
    it("connects with the code and sends both ways", async () => {
        const host = create("mac", "Mac Studio")
        const client = create("laptop", "Laptop")
        await host.link.start(hostConfig)
        await client.link.start(clientConfig)
        await until(() => host.last()?.state === "connected" && client.last()?.state === "connected")

        expect(client.last().peer).toEqual({ id: "mac", name: "Mac Studio" })
        expect(host.last().peer).toEqual({ id: "laptop", name: "Laptop" })

        // larger than the socket.io default limit
        const large = "அ".repeat(2 * 1024 * 1024)
        host.link.send({ type: "A", data: 1 })
        client.link.send({ type: "B", data: large })
        await until(() => client.messages.length === 1 && host.messages.length === 1)
        expect(client.messages[0]).toEqual({ type: "A", data: 1 })
        expect(host.messages[0].data.length).toBe(large.length)
    })

    it("rejects a wrong code, and locks after several attempts", async () => {
        const host = create("mac")
        await host.link.start(hostConfig)
        await until(() => host.last()?.state === "waiting")

        const client = create("laptop")
        for (let i = 0; i < 5; i++) {
            await client.link.start({ ...clientConfig, code: "000000" })
            await until(() => client.last()?.error === "code")
        }
        await client.link.start(clientConfig)
        await until(() => client.last()?.error === "locked")
        expect(client.link.send({ type: "A" })).toBe(false)
        expect(host.messages).toEqual([])
    })

    it("only accepts one computer, and not itself", async () => {
        const host = create("mac")
        const first = create("laptop")
        await host.link.start(hostConfig)
        await first.link.start(clientConfig)
        await until(() => first.last()?.state === "connected")

        const second = create("other")
        await second.link.start(clientConfig)
        await until(() => second.last()?.error === "busy")

        const same = create("mac")
        await same.link.start(clientConfig)
        await until(() => same.last()?.error === "same")

        expect(first.last().state).toBe("connected")
    })

    it("connects again by itself after the host was restarted", async () => {
        const host = create("mac")
        const client = create("laptop")
        await host.link.start(hostConfig)
        await client.link.start(clientConfig)
        await until(() => client.last()?.state === "connected")

        await host.link.stop()
        await until(() => client.last()?.state === "connecting")
        await host.link.start(hostConfig)
        await until(() => client.last()?.state === "connected" && host.last()?.state === "connected", 12000)
    }, 20000)

    it("reports a port that is in use", async () => {
        const first = create("mac")
        const second = create("other")
        await first.link.start(hostConfig)
        await until(() => first.last()?.state === "waiting")
        await second.link.start(hostConfig)
        await until(() => second.last()?.error === "port")
    })
})
