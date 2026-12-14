// Changes to the order of a song (the slides of a layout). Nothing is changed in place.

type Entry = { id: string; end?: boolean; [key: string]: any }

export function addToArrangement<T extends Entry>(order: T[], id: string, at: number, copyOf?: T): T[] {
    // it keeps its settings, but "go to start" belongs to the place it was in
    const entry: any = copyOf ? JSON.parse(JSON.stringify(copyOf)) : { id }
    delete entry.end

    const newOrder = [...order]
    newOrder.splice(Math.max(0, Math.min(at, order.length)), 0, entry)
    return newOrder
}

// "to" is the gap it is dropped in, counted before anything is moved
export function moveInArrangement<T extends Entry>(order: T[], from: number, to: number): T[] {
    if (!order[from] || to === from || to === from + 1) return order

    const newOrder = [...order]
    const [entry] = newOrder.splice(from, 1)
    newOrder.splice(to > from ? to - 1 : to, 0, entry!)
    return newOrder
}

// the last one stays, as a song with nothing in it can't be shown
export function removeFromArrangement<T extends Entry>(order: T[], index: number): T[] {
    if (order.length < 2 || !order[index]) return order
    return order.filter((_, i) => i !== index)
}
