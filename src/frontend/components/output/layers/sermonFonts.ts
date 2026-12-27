// one font for each file, shared by the outputs and previews in a window
const fonts = new Map<string, Promise<string>>()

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
