// Who runs the main screen: the main computer, or the stage laptop when someone takes over.
// It is done with the existing following: the computer that is not in control shows what the other one shows.

export type ControlHolder = "host" | "client"

// the computer that does not hold the control follows the one that does
export const getControlFollow = (role: "host" | "client", holder: ControlHolder): boolean => role !== holder

export const isControlHolder = (role: "host" | "client", holder: ControlHolder): boolean => role === holder

// without a link for this long, the control goes back to the main computer on both
export const CONTROL_LOST_DELAY = 10000
