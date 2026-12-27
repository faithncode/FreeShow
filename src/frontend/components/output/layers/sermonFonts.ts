// one font for each file, shared by the outputs and previews in a window
const fonts = new Map<string, Promise<string>>()

// a locked frame can not read files, so it gets them as text
const dataUrls = new Map<string, Promise<string>>()
export function getDataUrl(url: string): Promise<string> {
    if (url.startsWith("data:")) return Promise.resolve(url)
    const known = dataUrls.get(url)
    if (known) return known

    const loading = (async () => {
        const blob = await (await fetch(url)).blob()
        return new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(reader.result as string)
            reader.onerror = () => reject(reader.error)
            reader.readAsDataURL(blob)
        })
    })()
    dataUrls.set(url, loading)
    loading.catch(() => dataUrls.delete(url))
    return loading
}

export function getSermonFont(url: string): Promise<string> {
    const loaded = fonts.get(url)
    if (loaded) return loaded

    const name = `sermon_${fonts.size}`
    const loading = (async () => {
        const face = new FontFace(name, await (await fetch(url)).arrayBuffer())
        await face.load()
        document.fonts.add(face)
        return name
    })()

    fonts.set(url, loading)
    loading.catch(() => fonts.delete(url))
    return loading
}
