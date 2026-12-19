#!/usr/bin/env bash
# Nightly database backup (run by .github/workflows/backup.yml).
#
# Dumps the Supabase database (roles, schema, data — orders, clients and
# their logins included) with the Supabase CLI, packs it into one .tar.gz
# and uploads it to a private R2 bucket. Keeps the last $KEEP backups.
#
# Needs: supabase CLI, Docker (used by "supabase db dump"), aws CLI.
# Environment:
#   SUPABASE_DB_URL        Postgres connection string (with the password)
#   R2_ACCOUNT_ID          Cloudflare account id (or R2_ENDPOINT for another S3 service)
#   AWS_ACCESS_KEY_ID      R2 token for the backup bucket only
#   AWS_SECRET_ACCESS_KEY
#   R2_BACKUP_BUCKET       default: shop-backups
#   KEEP                   default: 30
set -euo pipefail

: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is missing}"
: "${AWS_ACCESS_KEY_ID:?AWS_ACCESS_KEY_ID is missing}"
: "${AWS_SECRET_ACCESS_KEY:?AWS_SECRET_ACCESS_KEY is missing}"
ENDPOINT="${R2_ENDPOINT:-https://${R2_ACCOUNT_ID:?R2_ACCOUNT_ID is missing}.r2.cloudflarestorage.com}"
BUCKET="${R2_BACKUP_BUCKET:-shop-backups}"
KEEP="${KEEP:-30}"
SUPABASE="${SUPABASE_CLI:-supabase}"
export AWS_DEFAULT_REGION=auto
# R2 does not need the newer default checksums of the aws CLI
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
s3() { aws --endpoint-url "$ENDPOINT" "$@"; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
stamp="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
name="backup-$stamp.tar.gz"

echo "Dumping the database…"
$SUPABASE db dump --db-url "$SUPABASE_DB_URL" -f "$work/roles.sql" --role-only
$SUPABASE db dump --db-url "$SUPABASE_DB_URL" -f "$work/schema.sql"
$SUPABASE db dump --db-url "$SUPABASE_DB_URL" -f "$work/data.sql" --use-copy --data-only

# A dump without the shop's tables is not a backup
grep -q 'CREATE TABLE IF NOT EXISTS "public"."orders"' "$work/schema.sql" || { echo "schema.sql has no orders table" >&2; exit 1; }
grep -q 'COPY "public"."products"' "$work/data.sql" || { echo "data.sql has no products" >&2; exit 1; }

tar -C "$work" -czf "$work/$name" roles.sql schema.sql data.sql
echo "Uploading $name ($(du -h "$work/$name" | cut -f1))…"
s3 s3 cp "$work/$name" "s3://$BUCKET/db/$name" --only-show-errors

# Keep the newest $KEEP (names sort by date)
mapfile -t all < <(s3 s3api list-objects-v2 --bucket "$BUCKET" --prefix db/backup- --query 'Contents[].Key' --output text | tr '\t' '\n' | grep -v '^None$' | sort)
extra=$(( ${#all[@]} - KEEP ))
if (( extra > 0 )); then
  for key in "${all[@]:0:extra}"; do
    echo "Deleting old backup $key"
    s3 s3 rm "s3://$BUCKET/$key" --only-show-errors
  done
fi
echo "Done: ${#all[@]} backup(s) before cleanup, keeping $KEEP."
