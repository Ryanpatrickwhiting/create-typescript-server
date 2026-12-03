/** Every catalogued pair: the hand-curated catalog plus the pairs generated from the 2026-12-02 rule audit. */
import type { ContractPair } from "../types.js";
import { PAIRS } from "./catalog.js";
import { PAIRS_INTL_AUDITED, PAIRS_US } from "./catalogAudited.js";

export const ALL_PAIRS: ContractPair[] = [...PAIRS, ...PAIRS_US, ...PAIRS_INTL_AUDITED];

export function anyPairById(id: string): ContractPair | undefined {
  return ALL_PAIRS.find((p) => p.id === id);
}
