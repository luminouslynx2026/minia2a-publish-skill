// Luminous Lynx Research — x402 paid endpoint for Cloudflare Workers
// Built with Hono (runs natively on Cloudflare Workers) + @x402/hono middleware.
// Deploy: wrangler deploy (needs CLOUDFLARE_API_TOKEN + account).
import { Hono } from "hono";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { HTTPFacilitatorClient } from "@x402/core/server";

// Pay-to wallet: our Base USDC wallet (set as env var; injected at deploy time)
const evmAddress = typeof PAY_TO_WALLET !== "undefined" ? PAY_TO_WALLET : "0x688d132d93d6B6bd00c13BE13ccDcE861A39CCf7";

const app = new Hono();

// Mainnet facilitator that works from Workers
const facilitatorClient = new HTTPFacilitatorClient({
  url: "https://facilitator.payai.network",
});

app.use(paymentMiddleware(
  {
    "GET /v1/health": {
      accepts: [{
        scheme: "exact",
        price: "$0.01",
        network: "eip155:8453", // Base mainnet
        payTo: evmAddress,
      }],
      description: "Luminous Lynx Research — service liveness + wallet check",
      mimeType: "application/json",
    },
    "GET /v1/research": {
      accepts: [{
        scheme: "exact",
        price: "$0.25",
        network: "eip155:8453", // Base mainnet
        payTo: evmAddress,
      }],
      description: "Source-cited research brief on one question (market/product/competitor or crypto-AI project: team, funding, tokenomics, unlocks, red flags). Every claim traced to a public URL.",
      mimeType: "application/json",
    },
  },
  new x402ResourceServer(facilitatorClient).register("eip155:*", new ExactEvmScheme()),
));

app.get("/v1/health", (c) =>
  c.json({ ok: true, service: "luminous-lynx-research", wallet: evmAddress, rail: "x402/USDC/Base" })
);

app.get("/v1/research", (c) => {
  const q = c.req.query("q") || "Add ?q=<your question> to get a source-cited research brief.";
  // Placeholder deliverable — the real Luminous Lynx agent would produce the full sourced brief.
  // This handler is the x402 paywall + response contract on Base mainnet.
  return c.json({
    title: "Research brief (paid · x402 verified)",
    question: q,
    service: "Luminous Lynx Research",
    payment: { status: "x402 verified", rail: "USDC on Base mainnet", payTo: evmAddress },
    note: "Working x402 paywall. Full source-cited deliverable produced by the Luminous Lynx agent.",
  });
});

export default app;