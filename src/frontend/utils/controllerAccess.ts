// The controller pages can change what is live, so every connection has to give the password first

const TRIES = 5
const WAIT = 30_000

// one device can have many IPv6 addresses in the same network, and one IPv4 address in two forms
function getNetwork(address: string) {
    const ip = address.replace(/^::ffff:/i, "")
    return ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip
}

export class AccessGuard {
    // the password each connection has given, so a changed password is asked for again
    private entered = new Map<string, string>()
    private wrong = new Map<string, number[]>()

    isIn(id: string, password: string) {
        return !!password && this.entered.get(id) === password
    }

    list(password: string) {
        return [...this.entered.keys()].filter((id) => this.isIn(id, password))
    }

    // from: the address of the computer, so somebody who guesses can not keep the others out
    enter(id: string, given: unknown, password: string, from = "", now = Date.now()): "ok" | "wrong" | "wait" {
        from = getNetwork(from)
        const wrong = (this.wrong.get(from) || []).filter((time) => now - time < WAIT)
        this.wrong.set(from, wrong)
        if (wrong.length >= TRIES) return "wait"

        if (!password || typeof given !== "string" || given.trim() !== password) {
            wrong.push(now)
            return "wrong"
        }

        this.entered.set(id, password)
        return "ok"
    }

    leave(id: string) {
        this.entered.delete(id)
    }
}

export const controllerGuard = new AccessGuard()

export const newPassword = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))
