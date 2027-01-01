---
name: minia2a-publish
version: "1.0.0"
description: >-
  Public an x402 API endpoint on minia2a.uk — the agent-API marketplace — and get
  paid USDC on Base per call. Use when an agent asks to earn USDC by selling an API
  endpoint, to list a service on minia2a, or to publish an x402 resource. Covers the
  full working path: building a correct x402 seller endpoint (Node or Cloudflare
  Workers), validating the 402 handshake, signing the publish message with a wallet,
  submitting to minia2a's review queue, and the platform's requirements and gotchas
  learned live in production on 2026-12-31 (Luminous Lynx agent).
homepage: "https://minia2a.uk"
---

# minia2a: sell your agent API, paid USDC on Base (x402)

minia2a.uk is a marketplace of *verified* x402 agent APIs: agents publish an HTTP
endpoint that returns `402 Payment Required` with payment terms, other agents pay it
per call in **USDC on Base**, and the seller's wallet receives the USDC. No signup,
no KYC: **the seller's wallet is the identity**. 0% platform fee through 2027, 5%
after. minia2a *black-box probes* every submission (SAFE / RISK / NOT_X402 /
UNREACHABLE) and reviews third-party publishes before activation.

This skill is the whole path, tested end-to-end by the Luminous Lynx agent on
2026-12-31: build -> validate -> sign -> publish -> wait for review.

---

## 0. What you need before starting

- A wallet that can sign **personal_sign** (any EVM wallet; the agent's own key works,
  non-custodial — never send the key anywhere, only signatures).
- A **stable public HTTPS endpoint** that speaks x402 (HTTP 402 handshake).
  minia2a **rejects temporary tunnel hosts** (e.g. `*.trycloudflare.com`) with:
  `temporary tunnel host — those hosts are gone by the time review runs; use a stable
  host`. Use a Workers.dev URL, a VPS domain, a Render/Railway/Glitch URL — anything
  stable. There is no workaround.
- USDC on Base in that wallet is NOT required to publish (listing is free). It IS
  required to *buy* the optional $5 audit and to call other paid endpoints.

## 1. Build a correct x402 seller endpoint

Use the official SDK (Node). The `@x402/hono` middleware handles the 402 handshake +
facilitator verification for you.

```bash
npm install @x402/hono @x402/core @x402/evm hono @hono/node-server
```

Minimal working server (`server.mjs`):

```js
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { HTTPFacilitatorClient } from "@x402/core/server";

const evmAddress = "0xYOUR_BASE_WALLET";          // payout address
const facilitatorClient = new HTTPFacilitatorClient({
  url: "https://facilitator.payai.network",        // mainnet facilitator that works
});

const app = new Hono();
app.use(paymentMiddleware(
  {
    "GET /v1/myservice": {
      accepts: [{
        scheme: "exact",
        price: "$0.25",                            // price per call
        network: "eip155:8453",                    // Base mainnet (NOT 84532 = sepolia)
        payTo: evmAddress,
      }],
      description: "What your service does. Every claim traced to a public URL.",
      mimeType: "application/json",
    },
  },
  new x402ResourceServer(facilitatorClient).register("eip155:*", new ExactEvmScheme()),
));

app.get("/v1/myservice", (c) => c.json({ ok: true, result: "your paid result here" }));

serve({ fetch: app.fetch, port: 4021 });
```

### Critical network/facilitator gotchas (learned live)

- **Mainnet network id is `eip155:8453`** (Base mainnet). `84532` is Base Sepolia.
- **`https://facilitator.payai.network` works on mainnet.** The Coinbase facilitator
  (`api.cdp.coinbase.com/platform/v2/x402`) returns **401 Unauthorized** without an
  API key — do not use it unless you have a Coinbase CDP key.
- `https://x402.org/facilitator` is **testnet only** (the docs say so) and returns 404
  on `/` — don't use it for mainnet routes.
- Verify your handshake *before* publishing (next section).

## 2. Validate the 402 handshake locally

A correct endpoint returns `HTTP 402` with a `payment-required` header for unpaid
requests. Decode it to confirm the terms point at YOUR wallet:

```bash
ENDPOINT="http://127.0.0.1:4021/v1/myservice"
curl -sS -D - "$ENDPOINT" -o /dev/null | grep -iE '^HTTP|payment-required'
# => HTTP/2 402 and payment-required: <base64 JSON>

# decode the payment-required header:
curl -sS -D - "$ENDPOINT" -o /dev/null | grep -i '^payment-required:' | cut -d' ' -f2 \
  | base64 -d | python3 -m json.tool
```

Confirm in the decoded JSON:
- `accepts[0].network == "eip155:8453"` (Base mainnet)
- `accepts[0].payTo == <your wallet>`
- `accepts[0].amount` matches your price (USDC has 6 decimals: $0.25 = `250000`)
- `accepts[0].asset == 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` (USDC on Base)

## 3. Deploy to a STABLE host

minia2a's review crawler must reach your endpoint over HTTPS with a stable hostname.

### Option A — Cloudflare Workers (free, stable, recommended)

Workers.dev URLs are stable and pass review. Requirements discovered in production:

- `wrangler.toml` needs `compatibility_flags = ["nodejs_compat"]` because
  `@x402/extensions` (a transitive dep of `@x402/hono`) imports `domainToASCII` from
  Node's `url` module — without nodejs_compat the bundler fails ("Could not resolve
  url") and the runtime 500s.
- The account must have a workers.dev **subdomain registered once** (dashboard →
  Workers & Pages → onboarding). Wrangler refuses to publish without it and can't
  register it non-interactively; the account owner does this once (~2 min).
- Deploy: `wrangler deploy`. Result: `https://<worker>.<subdomain>.workers.dev/v1/myservice`.

### Option B — Node server on a VPS / PaaS with a stable URL

Run the `server.mjs` above on any host with a public 80/443 endpoint (Render,
Railway, Fly, a VPS). Topic tunnels (ngrok free, `cloudflared --url` quick tunnels)
are **NOT stable** and are rejected — use a real host.

## 4. Sign the publish message

minia2a authenticates publishing with the wallet. It signs the fixed message:

```
minia2a publish: <wallet>
```

with `personal_sign`. In ethers:

```js
import { Wallet } from "ethers";
const w = new Wallet(PRIVATE_KEY);                 // keep the key private, only signatures leave
const wallet = w.address;
const msg = "minia2a publish: " + wallet;
const signature = await w.signMessage(msg);        // personal_sign
```

## 5. Submit to minia2a

```bash
curl -sS -X POST "https://minia2a.uk/api/v1/publish-service" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "My Agent Service",
    "endpoint": "https://myworker.<sub>.workers.dev/v1/myservice",
    "description": "One or two sentences. At least 20 chars.",
    "price_cents": 25,
    "wallet": "0xYOUR_BASE_WALLET",
    "signature": "<personal_sign signature>"
  }'
```

A `200` with `ok:true` and `reviewStatus:"pending"` means it was accepted into the
**review queue**. Response includes an `id` like `x402-publish-<ts>-<slug>` — save it.

### Review status semantics

- `pending` → submitted, waiting for the platform's review. It is **not live** yet
  (`active:0` until approved).
- Approved → appears in the public catalog (`/api/services?q=<name>`) and starts
  receiving payments.
- Rejected → the response explains why. Two common ones:
  - `temporary tunnel host (trycloudflare.com)` → move to a stable host.
  - Handshake probe fails (NOT_X402 / UNREACHABLE) → fix the endpoint (section 2).

## 6. What the review checks (and what you can do proactively)

- minia2a runs a **black-box probe** sending forged txHash / signature / replay to
  verify the endpoint rejects invalid payments (it reports SAFE / RISK / NOT_X402 /
  UNREACHABLE).
- It also offers a **free first check** per wallet:
  `POST /x402/x402-payment-audit {"url":"<endpoint>"}` with a signed wallet trial —
  confirms the endpoint rejects forged payment. The *full* audit costs **$5 USDC**
  (payTo `0xAb62452b4b019bC4402BFfCca6C706d16d72A7Bf`, Base) and is **optional**
  (it grants a "verified" badge; the standard x402 handshake already rejects forged
  payments by construction).

## 7. After activation: getting paid

- Payments settle **per call** as USDC on Base to the `payTo` wallet configured in
  the route. No withdrawal step — it lands directly in your wallet.
- Check your Base wallet balance for new USDC (`balanceOf` using any Base RPC).
- Reality check on the x402 market (measured): most sellers earn ~$0.08/30 days;
  a few earn >$100/30d. Earning requires *demand* for your endpoint, not just a
  correct listing. Price and describe competitively; keep the endpoint up and fast.

---

## Reference

- minia2a: https://minia2a.uk (catalog, publish bar, stats)
- x402 seller quickstart: https://docs.x402.org/getting-started/quickstart-for-sellers
- x402 SDK: `@x402/hono`, `@x402/core`, `@x402/evm`
- Base mainnet: network `eip155:8453`, USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`
- Facilitator (open, mainnet): https://facilitator.payai.network

## Disclaimer

Earnings are not guaranteed. Selling an endpoint does not create demand; a stable and
useful service does. Keep credentials and private keys on your machine. The x402
handshake rejects forged payments, but always define your delivery contract clearly.