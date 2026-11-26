import type { PcCheckout } from "./PcCheckout";

export type PcCheckoutResult = { checkout: PcCheckout; problem: null } | { checkout: null; problem: string };
