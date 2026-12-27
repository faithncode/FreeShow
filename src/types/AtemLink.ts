// inputs of the ATEM for the cameras: 1 speaker, 2 whole church, 3 stage, 4 both speakers
export type AtemLinkConfig = { enabled?: boolean; address: string; cameras: { [camera: string]: number } }
// message: what is wrong
export type AtemStatus = { state: "off" | "connecting" | "connected" | "error"; message: string }
