import { describe, expect, it } from "vitest";
import { formatAmount, parseAmount } from "../lib/amount";
import { hmacSha256Hex, seal, unseal } from "./crypto";
import { signPayload } from "./webhooks";

describe("amounts", () => {
  it("parses decimal strings into 6-decimal base units", () => {
    expect(parseAmount("12.50")).toBe(12_500_000n);
    expect(parseAmount("0.000001")).toBe(1n);
    expect(parseAmount("7")).toBe(7_000_000n);
  });
  it("rejects malformed amounts", () => {
    for (const bad of ["", "-1", "1.2345678", "1e3", "abc", "1.", ".5", " 1"]) {
      expect(() => parseAmount(bad)).toThrow();
    }
  });
  it("formats with at least two decimals", () => {
    expect(formatAmount(12_500_000n)).toBe("12.50");
    expect(formatAmount(1n)).toBe("0.000001");
    expect(formatAmount(7_000_000n)).toBe("7.00");
  });
});

describe("webhook signature", () => {
  it("is t=<ts>,v1=HMAC(secret, ts.body)", () => {
    expect(signPayload("whsec_x", '{"a":1}', 1700000000)).toBe(
      `t=1700000000,v1=${hmacSha256Hex("whsec_x", '1700000000.{"a":1}')}`,
    );
  });
});

describe("sealed cookies", () => {
  it("round-trips and rejects tampering or a different secret", () => {
    const sealed = seal("secret", { challenge: "abc" });
    expect(unseal("secret", sealed)).toEqual({ challenge: "abc" });
    expect(unseal("other", sealed)).toBeNull();
    expect(unseal("secret", `x${sealed}`)).toBeNull();
    expect(unseal("secret", undefined)).toBeNull();
  });
});
