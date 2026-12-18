// The asking and saving of files from the other computer, without the app around it

export type MediaReply = { files: { name: string; data: string }[]; rest: string[]; missing: string[]; tooBig: string[] }
export type MediaDeps = {
    ask: (names: string[]) => Promise<MediaReply | null>
    save: (files: { name: string; data: string }[]) => Promise<string[]>
}

export async function copyMedia(names: string[], { ask, save }: MediaDeps): Promise<{ saved: string[]; failed: string[] }> {
    const saved: string[] = []
    let pending = names

    // large sets are answered in parts
    while (pending.length) {
        const reply = await ask(pending)
        if (!reply) break

        if (reply.files.length) saved.push(...(await save(reply.files)))
        if (reply.rest.length >= pending.length) break
        pending = reply.rest
    }

    return { saved, failed: names.filter((name) => !saved.includes(name)) }
}
