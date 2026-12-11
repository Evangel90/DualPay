// Minimal webhook receiver that verifies the DualPay-Signature header.
//   WEBHOOK_SECRET=whsec_... node examples/webhook-receiver.mjs [port]
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const secret = process.env.WEBHOOK_SECRET;
if (!secret) throw new Error("Set WEBHOOK_SECRET to your merchant's webhook secret");
const port = Number(process.argv[2] ?? 4010);
const TOLERANCE_SECONDS = 300;

function verify(header, rawBody) {
  const parts = Object.fromEntries((header ?? "").split(",").map((p) => p.split("=")));
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}

createServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    if (!verify(req.headers["dualpay-signature"], raw)) {
      console.log("REJECTED: bad signature");
      res.writeHead(400).end("bad signature");
      return;
    }
    const event = JSON.parse(raw);
    if (event.type === "ping") {
      console.log("ping (test event from the dashboard)");
      res.writeHead(200).end("ok");
      return;
    }
    const inv = event.data.invoice;
    console.log(`${event.type} ${inv.id} status=${inv.status} amount=${inv.amount} tx=${inv.payment?.tx_hash ?? "-"}`);
    res.writeHead(200).end("ok");
  });
}).listen(port, () => console.log(`webhook receiver listening on :${port}`));
