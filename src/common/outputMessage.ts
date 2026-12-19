// messages where the id in the data is something else than the screen it is for
const NOT_A_SCREEN_ID = ["STAGE_CONTEXT"]

export function isForOtherOutput(msg: { channel: string; data?: any }, outputId: string): boolean {
    if (NOT_A_SCREEN_ID.includes(msg.channel)) return false
    return !!msg.data?.id && msg.data.id !== outputId
}
