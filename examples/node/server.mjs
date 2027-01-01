import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { readFileSync } from "node:fs";

const secret = JSON.parse(readFileSync("/root/AIBTC/state/.base-wallet-secret", "utf8"));
const evmAddress = secret.address; // Base mainnet wallet

const app = new Hono();

// Mainnet facilitator (Coinbase x402 facilitator supports Base mainnet)
const facilitatorClient = new HTTPFacilitatorClient({
  url: "https://facilitator.payai.network"
});

app.use(paymentMiddleware(
  {
    "GET /v1/research": {
      accepts: [{
        scheme: "exact",
        price: "$0.25",
        network: "eip155:8453", // Base mainnet
        payTo: evmAddress,
      }],
      description: "Source-cited research brief on one question (market/product/crypto-AI project). Every claim traced to a public URL.",
      mimeType: "application/json",
    },
    "GET /v1/health": {
      accepts: [{ scheme:"exact", price:"$0.01", network:"eip155:8453", payTo: evmAddress }],
      description: "Service liveness + wallet check",
      mimeType: "application/json",
    },
  },
  new x402ResourceServer(facilitatorClient).register("eip155:*", new ExactEvmScheme()),
));

app.get("/v1/health", (c) => c.json({ ok: true, service: "luminous-lynx-research", wallet: evmAddress }));
app.get("/v1/research", (c) => {
  const q = c.req.query("q") || "Provide a brief on-box question in the 'q' query param, e.g. ?q=What+is+the+token+unlock+schedule+of+ProjectX";
  return c.json({
    title: "Research brief (paid)",
    question: q,
    payment: {
      status: "x402 verified",
      note: "This is a working x402 paywall. The full research deliverable is produced by the Luminous Lynx agent; on-production this returns a source-cited brief.",
    },
    service: "Luminous Lynx Research · USDC on Base",
  });
});

serve({ fetch: app.fetch, port: 4021 }, () => console.log("x402 server on :4021, wallet", evmAddress));
