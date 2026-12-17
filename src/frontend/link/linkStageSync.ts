// The stage layouts of the main computer, and which one its stage monitor shows, so the stage monitor of the laptop
// is the same and follows when something is changed there (pure logic, no app imports, so it can be tested)

type Layouts = { [id: string]: any }
type Outputs = { [id: string]: any }

export type StageLayoutPayload = { layouts: Layouts; outputLayout: string }

// the layout of the first stage output that has one
export function getStageLayoutPayload(layouts: Layouts, outputs: Outputs): StageLayoutPayload {
    const used = Object.values(outputs || {})
        .map((output: any) => output?.stageOutput)
        .find((id) => typeof id === "string" && id && layouts?.[id])
    return { layouts: layouts || {}, outputLayout: used || "" }
}

// layouts with the same id are replaced, the other ones of this computer are kept
export function applyStageLayouts(layouts: Layouts, outputs: Outputs, payload: StageLayoutPayload): { layouts: Layouts; outputs: Outputs; changed: boolean } {
    if (!payload || typeof payload.layouts !== "object" || !payload.layouts) return { layouts, outputs, changed: false }

    const merged: Layouts = { ...layouts }
    let changed = false
    Object.entries(payload.layouts).forEach(([id, layout]) => {
        if (JSON.stringify(merged[id]) === JSON.stringify(layout)) return
        merged[id] = layout
        changed = true
    })

    const target = typeof payload.outputLayout === "string" && merged[payload.outputLayout] ? payload.outputLayout : ""
    const updated: Outputs = { ...outputs }
    if (target) {
        Object.entries(outputs || {}).forEach(([id, output]: [string, any]) => {
            if (!output?.stageOutput || output.stageOutput === target) return
            updated[id] = { ...output, stageOutput: target }
            changed = true
        })
    }

    return { layouts: merged, outputs: updated, changed }
}
