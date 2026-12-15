#!/usr/bin/env bash
# Creates the RSA 2048 key pair for Azericard (ABB e-commerce).
#   - private.pem  stays on YOUR machine/server only (PKCS#8, mode 600): it signs every payment request. Never e-mail or paste it anywhere.
#   - public.pem   is what you send to Azericard (the "RSA Public Key 2048" of their e-mail).
# Usage: bash scripts/azericard-keys.sh [folder]      (default folder: ./azericard-keys)
set -euo pipefail
dir="${1:-azericard-keys}"
mkdir -p "$dir"
chmod 700 "$dir"
if [ -e "$dir/private.pem" ]; then
  echo "$dir/private.pem already exists: not overwritten. Remove it yourself if you really want a new pair." >&2
  exit 1
fi
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$dir/private.pem"
chmod 600 "$dir/private.pem"
openssl pkey -in "$dir/private.pem" -pubout -out "$dir/public.pem"
echo
echo "Public key (send THIS to Azericard):"
echo "------------------------------------"
cat "$dir/public.pem"
echo "------------------------------------"
echo "Private key saved to $dir/private.pem (keep it secret)."
echo
echo "To store the private key as a secret of the site (Cloudflare Workers):"
echo "  npx wrangler secret put AZERICARD_PRIVATE_KEY < $dir/private.pem"
