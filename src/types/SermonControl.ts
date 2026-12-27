import type { SermonLayoutChoice, SermonLayoutState, SermonMode } from "../common/sermonLayouts"
import type { Show, Slide } from "./Show"

// what the camera page of the controller needs
export type SermonControl = {
    mode: SermonMode
    shown: SermonLayoutState["layout"]
    choice: SermonLayoutChoice
    hold: boolean
    showId: string
    name: string
    number: number
    count: number
    slide: Slide["sermon"] | null
    sermon: Show["sermon"] | null
}
