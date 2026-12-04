import { formatUnits, parseUnits } from "viem";
import { TOKEN_DECIMALS } from "./chain";

/** "12.34" -> 12340000n. Throws on malformed input or more than 6 decimals. */
export function parseAmount(value: string): bigint {
  if (!/^\d+(\.\d{1,6})?$/.test(value)) {
    throw new Error("amount must be a decimal string with at most 6 decimal places, e.g. \"12.50\"");
  }
  return parseUnits(value, TOKEN_DECIMALS);
}

/** 12340000n -> "12.34" */
export function formatAmount(baseUnits: bigint): string {
  const s = formatUnits(baseUnits, TOKEN_DECIMALS);
  const [whole, frac = ""] = s.split(".");
  return `${whole}.${frac.padEnd(2, "0")}`;
}
