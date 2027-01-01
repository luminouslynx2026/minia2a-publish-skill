#!/usr/bin/env bash
# Deploy the Luminous Lynx x402 research endpoint to Cloudflare Workers.
# Requires: CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID (from your Cloudflare dashboard)
#   Workers & Pages -> right side "Account ID"
#   My Profile -> API Tokens -> Create Token -> "Edit Cloudflare Workers" template
# Usage:
#   export CLOUDFLARE_API_TOKEN="..." CLOUDFLARE_ACCOUNT_ID="..."
#   ./deploy.sh
set -e
cd "$(dirname "$0")"

[ -z "$CLOUDFLARE_API_TOKEN" ] && { echo "ERRO: defina CLOUDFLARE_API_TOKEN (Cloudflare dashboard -> My Profile -> API Tokens)"; exit 1; }
[ -z "$CLOUDFLARE_ACCOUNT_ID" ] && { echo "ERRO: defina CLOUDFLARE_ACCOUNT_ID (Workers & Pages -> Account ID)"; exit 1; }

echo "== bundle edge =="
npx esbuild index.js --bundle --platform=browser --format=esm \
  --alias:url=./url-shim.mjs --outfile=dist-worker.js

echo "== deploy =="
npx wrangler deploy --outdir dist
echo "URL: https://luminous-lynx-research.<YOUR_SUBDOMAIN>.workers.dev/v1/research"
echo "Deploy feito. Publique no minia2a via POST /api/v1/publish-service com esse endpoint."