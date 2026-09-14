#!/usr/bin/env bash
set -euo pipefail

# ─── Pigeon Deploy Script ───
# Sets up Cloudflare Workers, R2, Email Routing, Neon (Postgres), and secrets
# Prerequisites: bun, wrangler, cf API token, Neon (Postgres) DB, AWS SES credentials

BOLD="\033[1m"
GREEN="\033[0;32m"
YELLOW="\033[0;33m"
RED="\033[0;31m"
RESET="\033[0m"

log()  { echo -e "${GREEN}➜${RESET} $1"; }
warn() { echo -e "${YELLOW}⚠${RESET}  $1"; }
err()  { echo -e "${RED}✖${RESET} $1"; exit 1; }
ask()  { read -rp "$(echo -e "${BOLD}?${RESET} $1 ")" "$2"; }

# ─── Preflight ────────────────────────────────────────
command -v bun     >/dev/null 2>&1 || err "bun is required: https://bun.sh"
command -v wrangler >/dev/null 2>&1 || err "wrangler is required: npm i -g wrangler"
command -v curl    >/dev/null 2>&1 || err "curl is required"

log "Preflight passed"

# verify wrangler is authenticated
wrangler whoami >/dev/null 2>&1 || err "Not logged into Cloudflare. Run: wrangler login"

log "Cloudflare auth verified"
echo ""

# ─── Collect configuration ────────────────────────────
echo -e "${BOLD}--- Pigeon Configuration ---${RESET}"
echo ""

ask "Cloudflare Account ID:" CF_ACCOUNT_ID
ask "Cloudflare Zone ID (for email domain):" CF_ZONE_ID
ask "Email domain (e.g. myshop.com):" EMAIL_DOMAIN
ask "API worker name [pigeon-api]:" API_NAME
API_NAME="${API_NAME:-pigeon-api}"
ask "Email worker name [pigeon-email-worker]:" EMAIL_WORKER_NAME
EMAIL_WORKER_NAME="${EMAIL_WORKER_NAME:-pigeon-email-worker}"
ask "Postgres DATABASE_URL (postgres://...):" DATABASE_URL
echo "(AWS SES credentials — leave blank to skip outbound email)"
ask "AWS Access Key ID:" AWS_ACCESS_KEY_ID
ask "AWS Secret Access Key:" AWS_SECRET_ACCESS_KEY
ask "AWS Region [us-east-1]:" AWS_REGION
AWS_REGION="${AWS_REGION:-us-east-1}"
echo ""

BETTER_AUTH_SECRET=$(openssl rand -hex 32)
log "Generated BETTER_AUTH_SECRET"

APP_URL="https://${API_NAME}.${CF_ACCOUNT_ID}.workers.dev"
log "API URL: $APP_URL"
echo ""

# ─── Create R2 bucket ─────────────────────────────────
log "Creating R2 bucket 'pigeon-storage'..."
wrangler r2 bucket create pigeon-storage 2>/dev/null || warn "R2 bucket may already exist (non-fatal)"
echo ""

# ─── Deploy API worker ────────────────────────────────
log "Deploying API worker..."
cd "$(dirname "$0")/../apps/api"

# update wrangler.toml with the correct APP_URL
cat > wrangler.toml <<EOF
name = "${API_NAME}"
main = "src/index.ts"
compatibility_date = "2024-12-18"
compatibility_flags = ["nodejs_compat"]

[vars]
APP_URL = "${APP_URL}"

[[r2_buckets]]
binding = "STORAGE"
bucket_name = "pigeon-storage"
EOF

# set secrets
echo "$DATABASE_URL"       | wrangler secret put DATABASE_URL --name "$API_NAME"
echo "$BETTER_AUTH_SECRET" | wrangler secret put BETTER_AUTH_SECRET --name "$API_NAME"
if [ -n "$AWS_ACCESS_KEY_ID" ]; then
  echo "$AWS_ACCESS_KEY_ID"     | wrangler secret put AWS_ACCESS_KEY_ID --name "$API_NAME"
  echo "$AWS_SECRET_ACCESS_KEY" | wrangler secret put AWS_SECRET_ACCESS_KEY --name "$API_NAME"
  echo "$AWS_REGION"            | wrangler secret put AWS_REGION --name "$API_NAME"
fi

wrangler deploy
log "API worker deployed: $APP_URL"
echo ""

# ─── Deploy Email worker ──────────────────────────────
log "Deploying Email worker..."
cd "$(dirname "$0")/../../email-worker"

cat > wrangler.toml <<EOF
name = "${EMAIL_WORKER_NAME}"
main = "src/index.ts"
compatibility_date = "2024-12-18"
compatibility_flags = ["nodejs_compat"]

[[r2_buckets]]
binding = "STORAGE"
bucket_name = "pigeon-storage"
EOF

echo "$DATABASE_URL" | wrangler secret put DATABASE_URL --name "$EMAIL_WORKER_NAME"

wrangler deploy
log "Email worker deployed"
echo ""

# ─── Configure Email Routing ──────────────────────────
log "Setting up Cloudflare Email Routing..."

CF_API="https://api.cloudflare.com/client/v4"

get_token() {
  # try to get a token from wrangler config
  CF_API_TOKEN="${CF_API_TOKEN:-}"
  if [ -z "$CF_API_TOKEN" ]; then
    # generate a quick token using wrangler
    CF_API_TOKEN=$(wrangler whoami 2>/dev/null | head -1 || true)
    if [ -z "$CF_API_TOKEN" ]; then
      ask "Cloudflare API Token (with Email Routing + Zone permissions):" CF_API_TOKEN
    fi
  fi
}
get_token

cf_get() {
  curl -s -H "Authorization: Bearer $CF_API_TOKEN" "$@"
}

cf_post() {
  curl -s -X POST -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" "$@"
}

# Enable Email Routing on the zone
log "Enabling Email Routing for zone $CF_ZONE_ID..."
cf_post "$CF_API/zones/$CF_ZONE_ID/email/routing/enable" | grep -q '"success":true' \
  && log "Email Routing enabled" \
  || warn "Could not enable Email Routing (may already be enabled)"

# Get or create destination address
log "Configuring email destination..."
DEST=$(cf_post "$CF_API/zones/$CF_ZONE_ID/email/routing/addresses" \
  -d "{\"email\":\"catch-all@${EMAIL_DOMAIN}\"}" 2>/dev/null)
DEST_OK=$(echo "$DEST" | grep -o '"success":true' || true)

if [ -z "$DEST_OK" ]; then
  # destination might already exist, list and find
  DEST_LIST=$(cf_get "$CF_API/zones/$CF_ZONE_ID/email/routing/addresses")
  DEST_OK=$(echo "$DEST_LIST" | grep -o '"success":true' || true)
fi

if [ -n "$DEST_OK" ]; then
  log "Email destination configured"
else
  warn "Could not verify email destination. You may need to set it up in the Cloudflare dashboard."
  warn "Go to: https://dash.cloudflare.com/$CF_ACCOUNT_ID/$EMAIL_DOMAIN/email/routing"
fi

# Create catch-all routing rule → worker
log "Creating catch-all email route → worker..."
ROUTE_RESULT=$(cf_post "$CF_API/zones/$CF_ZONE_ID/email/routing/rules" \
  -d "{
    \"matchers\": [{\"type\": \"all\"}],
    \"actions\": [{\"type\": \"worker\", \"value\": [\"${EMAIL_WORKER_NAME}\"]}],
    \"enabled\": true,
    \"name\": \"Pigeon catch-all\"
  }")

if echo "$ROUTE_RESULT" | grep -q '"success":true'; then
  log "Catch-all email route created"
else
  warn "Could not create email route via API. You may need to do it manually:"
  warn "  Cloudflare Dashboard → Email → Email Routing → Route Rules"
fi

echo ""
echo -e "${GREEN}${BOLD}═══════════════════════════════════════════${RESET}"
echo -e "${GREEN}${BOLD}  Pigeon Deployed!${RESET}"
echo -e "${GREEN}${BOLD}═══════════════════════════════════════════${RESET}"
echo ""
echo "  API:       ${APP_URL}"
echo "  Domain:    ${EMAIL_DOMAIN}"
echo "  Dashboard: https://dash.cloudflare.com/${CF_ACCOUNT_ID}/${EMAIL_DOMAIN}/email/routing"
echo ""
echo "  Next steps:"
echo "  1. Add your domain to Cloudflare DNS if not already"
echo "  2. Verify MX records are set (CF Email Routing does this automatically)"
echo "  3. Deploy the frontend and update APP_URL in its config"
echo "  4. Open the app and add your email in Settings"
echo "  5. Send a test email to any@${EMAIL_DOMAIN}"
echo ""
