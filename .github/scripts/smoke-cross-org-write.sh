#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
#
# Checks tenant isolation on the organization-scoped routes with the
# sessions left by smoke-sign-in.sh. A user who is not a member of the
# organization calls each of them: the better-auth organization and API key
# endpoints (update, delete, invite, remove a member, change a role, cancel
# an invitation, list members and invitations, create a key) and the app
# routes of server/api/organization and server/api/stripe that take an
# organization id (API keys, seats, plan, portal, cancel, resume, invoices,
# credit balance, customer name). Each must answer the refusal listed in
# `refusals` below, and the organization's row, members, invitations, API
# keys and subscriptions must be unchanged in the database.
#
# Positive control, or the refusals above would prove nothing: the
# organization's owner creates an API key the non-member then fails to
# delete, lists it, syncs the Stripe customer name (200
# {"success": true}), renames the organization (the new name answered and
# stored, then the original name restored), invites a member and cancels
# the invitation, and deletes the key.
#
# Usage: smoke-cross-org-write.sh <non-member label> <owner label> <org id>
#
# Reads <label>-cookies.txt, writes cross-org-write-* files in the current
# directory. The SQL runs with the psql of the PostgreSQL container named
# in $POSTGRES_CONTAINER (`docker exec`), as $POSTGRES_USER on
# $POSTGRES_DB.
set -euo pipefail

if [ "$#" -ne 3 ]; then
  echo "usage: $0 <non-member label> <owner label> <org id>" >&2
  exit 2
fi
intruder_jar=$1-cookies.txt
owner_jar=$2-cookies.txt
org_id=$3
: "${NUXT_APP_URL:?NUXT_APP_URL must be set}"
: "${POSTGRES_CONTAINER:?POSTGRES_CONTAINER must be set}"
: "${POSTGRES_USER:?POSTGRES_USER must be set}"
: "${POSTGRES_DB:?POSTGRES_DB must be set}"
[[ $org_id =~ ^[0-9a-f-]+$ ]] || { echo "::error::not an organization id: $org_id"; exit 2; }

fail() {
  echo "::error::$1"
  exit 1
}

for jar in "$intruder_jar" "$owner_jar"; do
  grep -q 'better-auth\.session_token' "$jar" || fail "no session cookie in $jar"
done

# The organization row, its members, invitations, API keys and
# subscriptions, one line each.
snapshot() {
  docker exec -i "$POSTGRES_CONTAINER" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    -v ON_ERROR_STOP=1 -qtA <<SQL
SELECT 'organization ' || row_to_json(o)::text FROM organization o WHERE id = '$org_id';
SELECT 'member ' || row_to_json(m)::text FROM member m
  WHERE organization_id = '$org_id' ORDER BY id;
SELECT 'invitation ' || row_to_json(i)::text FROM invitation i
  WHERE organization_id = '$org_id' ORDER BY id;
SELECT 'api_key ' || row_to_json(k)::text FROM api_key k
  WHERE reference_id = '$org_id' ORDER BY id;
SELECT 'subscription ' || row_to_json(s)::text FROM subscription s
  WHERE reference_id = '$org_id' ORDER BY id;
SQL
}

# One id of the organization, from SQL.
query() {
  docker exec -i "$POSTGRES_CONTAINER" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    -v ON_ERROR_STOP=1 -qtA -c "$1"
}

# request <label> <jar> <method> <path> [JSON body]: prints the status,
# keeps the body in cross-org-write-<label>.json. better-auth checks Origin
# on a POST.
request() {
  curl -sS --max-time 30 -o "cross-org-write-$1.json" -w '%{http_code}' \
    -b "$2" -X "$3" "$NUXT_APP_URL$4" \
    -H 'Content-Type: application/json' -H "Origin: $NUXT_APP_URL" ${5:+-d "$5"}
}

post() {
  request "$1" "$2" POST "$3" "$4"
}

summary() {
  printf '%s\n' "$1" | awk '{ print $1 }' | sort | uniq -c | tr '\n' ' '
}

# A key of the organization for the non-member to delete.
status=$(post owner-key-create "$owner_jar" /api/auth/api-key/create \
  "$(jq -nc --arg id "$org_id" '{name: "smoke cross-org", organizationId: $id}')") \
  || fail "the owner API key creation request failed"
echo "owner API key creation status: $status"
[ "$status" = 200 ] || fail "the owner API key creation answered $status instead of 200"
key_id=$(jq -r '.id // empty' cross-org-write-owner-key-create.json)
[ -n "$key_id" ] || fail "the owner API key creation answered no id"

member_id=$(query "SELECT id FROM member WHERE organization_id = '$org_id' AND role NOT LIKE '%owner%' ORDER BY id LIMIT 1") \
  || fail "the member query failed"
invitation_id=$(query "SELECT id FROM invitation WHERE organization_id = '$org_id' AND status = 'pending' ORDER BY id LIMIT 1") \
  || fail "the invitation query failed"
[ -n "$member_id" ] || fail "organization $org_id has no member besides its owner: the check would prove nothing"
[ -n "$invitation_id" ] || fail "organization $org_id has no pending invitation: the check would prove nothing"

before=$(snapshot) || fail "the snapshot query failed before the writes"
grep -q '^organization ' <<<"$before" \
  || fail "organization $org_id not found: the check would prove nothing"
grep -q '^member ' <<<"$before" \
  || fail "organization $org_id has no member: the check would prove nothing"
echo "before: $(summary "$before")"

# label|method|path|expected status|expected better-auth code (or empty).
# Bodies are built below from the label. better-auth answers MEMBER_NOT_FOUND
# when it cannot find the caller's own membership. The app routes check the
# membership before the input they act on, so the Stripe bodies only need
# the fields each route requires before its guard.
refusals=(
  "update|POST|/api/auth/organization/update|400|USER_IS_NOT_A_MEMBER_OF_THE_ORGANIZATION"
  "delete|POST|/api/auth/organization/delete|400|USER_IS_NOT_A_MEMBER_OF_THE_ORGANIZATION"
  "invite-member|POST|/api/auth/organization/invite-member|400|MEMBER_NOT_FOUND"
  "remove-member|POST|/api/auth/organization/remove-member|400|MEMBER_NOT_FOUND"
  "update-member-role|POST|/api/auth/organization/update-member-role|400|MEMBER_NOT_FOUND"
  "cancel-invitation|POST|/api/auth/organization/cancel-invitation|400|MEMBER_NOT_FOUND"
  "list-members|GET|/api/auth/organization/list-members?organizationId=$org_id|403|YOU_ARE_NOT_A_MEMBER_OF_THIS_ORGANIZATION"
  "list-invitations|GET|/api/auth/organization/list-invitations?organizationId=$org_id|403|"
  "api-key-create|POST|/api/auth/api-key/create|403|USER_NOT_MEMBER_OF_ORGANIZATION"
  "api-keys-list|GET|/api/organization/api-keys?organizationId=$org_id|403|"
  "api-key-delete|DELETE|/api/organization/api-keys/$key_id|404|"
  "sync-intruder|POST|/api/stripe/sync-customer-name|403|"
  "update-seats|POST|/api/stripe/update-seats|403|"
  "change-plan|POST|/api/stripe/change-plan|403|"
  "preview-seat-change|POST|/api/stripe/preview-seat-change|403|"
  "preview-tier-change|POST|/api/stripe/preview-tier-change|403|"
  "portal|POST|/api/stripe/portal|403|"
  "cancel|POST|/api/stripe/cancel|403|"
  "resume|POST|/api/stripe/resume|403|"
  "invoices|GET|/api/stripe/invoices?organizationId=$org_id|403|"
  "credit-balance|GET|/api/stripe/credit-balance?organizationId=$org_id|403|"
)

body_of() {
  local id=$org_id
  case $1 in
    update) jq -nc --arg id "$id" '{organizationId: $id, data: {name: "Taken over"}}' ;;
    delete) jq -nc --arg id "$id" '{organizationId: $id}' ;;
    invite-member) jq -nc --arg id "$id" '{organizationId: $id, email: "intruder-invitee@example.com", role: "admin"}' ;;
    remove-member) jq -nc --arg id "$id" --arg m "$member_id" '{organizationId: $id, memberIdOrEmail: $m}' ;;
    update-member-role) jq -nc --arg id "$id" --arg m "$member_id" '{organizationId: $id, memberId: $m, role: "admin"}' ;;
    cancel-invitation) jq -nc --arg i "$invitation_id" '{invitationId: $i}' ;;
    api-key-create) jq -nc --arg id "$id" '{name: "intruder", organizationId: $id}' ;;
    sync-intruder) jq -nc --arg id "$id" '{organizationId: $id, name: "Taken over"}' ;;
    update-seats | change-plan | preview-seat-change | preview-tier-change | portal | cancel | resume)
      jq -nc --arg id "$id" '{organizationId: $id, referenceId: $id, subscriptionId: "sub_intruder", seats: 50,
        newPlan: "pro", newTierKey: "pro", newInterval: "month"}' ;;
    *) echo '' ;;
  esac
}

for entry in "${refusals[@]}"; do
  IFS='|' read -r label method path expected expected_code <<<"$entry"
  body=$(body_of "$label")
  status=$(request "$label" "$intruder_jar" "$method" "$path" "$body") \
    || fail "the non-member $label request failed"
  code=$(jq -r '.code // empty' "cross-org-write-$label.json" 2>/dev/null || true)
  echo "non-member $label status: $status${code:+, code: $code}"
  [ "$status" = "$expected" ] \
    || fail "the non-member $label answered $status instead of $expected"
  if [ -n "$expected_code" ]; then
    [ "$code" = "$expected_code" ] \
      || fail "the non-member $label answered the code $code instead of $expected_code"
  fi
done

after=$(snapshot) || fail "the snapshot query failed after the writes"
echo "after: $(summary "$after")"
if [ "$after" != "$before" ]; then
  diff <(printf '%s\n' "$before") <(printf '%s\n' "$after") || true
  fail "organization $org_id changed after the non-member writes"
fi

# The organization has no Stripe customer, so once past the guard the
# route answers {"success": true} without calling Stripe: anything else
# means the owner's legitimate call is broken.
status=$(post sync-owner "$owner_jar" /api/stripe/sync-customer-name "$(body_of sync-intruder)") \
  || fail "the owner sync-customer-name request failed"
echo "owner sync-customer-name status: $status"
[ "$status" = 200 ] || fail "the owner sync-customer-name answered $status instead of 200"
jq -e '.success == true' cross-org-write-sync-owner.json >/dev/null \
  || fail "the owner sync-customer-name answered 200 without {\"success\": true}"

# better-auth answers the updated organization row. The rename must reach
# the database; the second update puts the original name back.
org_name() {
  docker exec -i "$POSTGRES_CONTAINER" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    -v ON_ERROR_STOP=1 -qtA -c "SELECT name FROM organization WHERE id = '$org_id'"
}
owner_update() {
  local body status
  body=$(jq -nc --arg id "$org_id" --arg name "$2" '{organizationId: $id, data: {name: $name}}')
  status=$(post "$1" "$owner_jar" /api/auth/organization/update "$body") \
    || fail "the owner organization update request failed"
  echo "owner organization update ($1) status: $status"
  [ "$status" = 200 ] || fail "the owner organization update ($1) answered $status instead of 200"
  jq -e --arg name "$2" '.name == $name' "cross-org-write-$1.json" >/dev/null \
    || fail "the owner organization update ($1) did not answer the name $2"
  [ "$(org_name)" = "$2" ] || fail "the owner organization update ($1) did not store the name $2"
}
original_name=$(org_name) || fail "the organization name query failed"
[ -n "$original_name" ] || fail "organization $org_id has an empty name"
owner_update owner-rename "$original_name (smoke)"
owner_update owner-restore "$original_name"

status=$(request owner-keys-list "$owner_jar" GET "/api/organization/api-keys?organizationId=$org_id") \
  || fail "the owner API key listing request failed"
echo "owner API key listing status: $status"
[ "$status" = 200 ] || fail "the owner API key listing answered $status instead of 200"
jq -e --arg k "$key_id" 'any(.[]; .id == $k)' cross-org-write-owner-keys-list.json >/dev/null \
  || fail "the owner API key listing does not hold the key $key_id"

invite=$(jq -nc --arg id "$org_id" '{organizationId: $id, email: "smoke-invitee@example.com", role: "member"}')
status=$(post owner-invite "$owner_jar" /api/auth/organization/invite-member "$invite") \
  || fail "the owner invitation request failed"
echo "owner invitation status: $status"
[ "$status" = 200 ] || fail "the owner invitation answered $status instead of 200"
owner_invitation_id=$(jq -r '.id // empty' cross-org-write-owner-invite.json)
[ -n "$owner_invitation_id" ] || fail "the owner invitation answered no id"
status=$(post owner-cancel-invitation "$owner_jar" /api/auth/organization/cancel-invitation \
  "$(jq -nc --arg i "$owner_invitation_id" '{invitationId: $i}')") \
  || fail "the owner invitation cancel request failed"
echo "owner invitation cancel status: $status"
[ "$status" = 200 ] || fail "the owner invitation cancel answered $status instead of 200"
[ "$(query "SELECT status FROM invitation WHERE id = '$owner_invitation_id'")" = canceled ] \
  || fail "the owner invitation cancel did not store the canceled status"

status=$(request owner-key-delete "$owner_jar" DELETE "/api/organization/api-keys/$key_id") \
  || fail "the owner API key deletion request failed"
echo "owner API key deletion status: $status"
[ "$status" = 200 ] || fail "the owner API key deletion answered $status instead of 200"
[ -z "$(query "SELECT id FROM api_key WHERE id = '$key_id'")" ] \
  || fail "the owner API key deletion left the key $key_id in the database"

echo "A non-member could not act on organization $org_id"
