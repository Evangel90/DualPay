import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyWebhook } from "./webhooks.js";

const secret = "whsec_test";
const body = JSON.stringify({ id: "evt_1", type: "invoice.paid", created: 1, data: { invoice: { id: "inv_1" } } });
const sign = (t: number, payload = body, key = secret) =>
  `t=${t},v1=${createHmac("sha256", key).update(`${t}.${payload}`).digest("hex")}`;
const now = () => Math.floor(Date.now() / 1000);

describe("verifyWebhook", () => {
  it("returns the event for a valid signature", () => {
    expect(verifyWebhook(body, sign(now()), secret).type).toBe("invoice.paid");
  });
  it("rejects a wrong secret, an altered body, a stale timestamp and a missing header", () => {
    expect(() => verifyWebhook(body, sign(now(), body, "other"), secret)).toThrow(/mismatch/);
    expect(() => verifyWebhook(body + " ", sign(now()), secret)).toThrow(/mismatch/);
    expect(() => verifyWebhook(body, sign(now() - 3600), secret)).toThrow(/tolerance/);
    expect(() => verifyWebhook(body, undefined, secret)).toThrow(/Malformed/);
  });
});
