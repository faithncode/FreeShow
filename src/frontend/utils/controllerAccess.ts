// The controller pages can change what is live, so every connection has to give the password first

const TRIES = 5
const WAIT = 30_000

export class AccessGuard {
    // the password each connection has given, so a changed password is asked for again
    private entered = new Map<string, string>()
    private wrong: number[] = []

    isIn(id: string, password: string) {
        return !!password && this.entered.get(id) === password
    }

    list(password: string) {
        return [...this.entered.keys()].filter((id) => this.isIn(id, password))
    }

    enter(id: string, given: unknown, password: string, now = Date.now()): "ok" | "wrong" | "wait" {
        this.wrong = this.wrong.filter((time) => now - time < WAIT)
        // for all connections together, as a new connection is free
        if (this.wrong.length >= TRIES) return "wait"

        if (!password || typeof given !== "string" || given.trim() !== password) {
            this.wrong.push(now)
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
