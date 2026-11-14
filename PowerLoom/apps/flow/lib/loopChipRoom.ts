import type { Size } from "@/models/Size";

// The room a loop's chip takes (its box, a little over what it measures) and the space it keeps from a card. The loop arcs and the
// pipeline frames are sized from them, so the chip on an arc stays clear of the cards and inside its frame.
export const LOOP_CHIP_SIZE: Size = { width: 64, height: 22 };

export const CHIP_CARD_MARGIN = 4;
