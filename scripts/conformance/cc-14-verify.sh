#!/bin/bash
# CC-14 (Provisioning): POST /api/v2/orgs idempotency (same external_ref twice -> one org), crash-resume.
# Live. Run from anywhere with curl. Writes ONE org (external_ref cc14-<runid>) only if step 1 passes.
#
#   TIMEWAY_BASE=https://timeway.co TIMEWAY_PROVISION_KEY=<key> scripts/conformance/cc-14-verify.sh [run_id]
#
# Steps: 1) route exists (not 404/405-less)  2) first POST creates an org  3) replay with same external_ref
#        returns the SAME org id, 200/201, no second org  4) a different external_ref gives a different org.
# Crash-resume (full-default-resources) needs the server-side fault hook; reported as NOT RUN until it lands.
# Exit 0 = pass; 1 = a check failed; 2 = usage/infra error.
set -u
BASE=${TIMEWAY_BASE:-https://timeway.co}
RUN=${1:-$(date -u +%Y%m%dT%H%M%SZ)}
KEY=${TIMEWAY_PROVISION_KEY:-}
fail=0; pass() { echo "PASS $1"; }; bad() { echo "FAIL $1"; fail=1; }
post() { # $1 external_ref -> sets CODE, BODY
  local out; out=$(curl -s -m 30 -w '\n%{http_code}' -X POST "$BASE/api/v2/orgs" \
    -H 'content-type: application/json' ${KEY:+-H "authorization: Bearer $KEY"} \
    -d "{\"external_ref\":\"$1\",\"name\":\"CC-14 drill $RUN\",\"slug\":\"cc14-$RUN\"}") || { echo "infra error"; exit 2; }
  CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
oid() { printf '%s' "$BODY" | python3 -c 'import sys,json
try:
  d=json.load(sys.stdin); d=d.get("data",d); print(d.get("id") or d.get("orgId") or "")
except Exception: print("")'; }
echo "cc-14-verify run=$RUN base=$BASE at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
curl -s -m 15 -o /dev/null -w '%{http_code}' "$BASE/api/health" | grep -q 200 || { echo "health not 200"; exit 2; }
echo "=== 1) route exists"
post "cc14-$RUN-a"
echo "first POST -> HTTP $CODE"
case $CODE in 404) bad "1) POST /api/v2/orgs is 404 (route not deployed)"; echo "RESULT: FAIL"; exit 1;; esac
[ -z "$KEY" ] && [ "$CODE" = 401 -o "$CODE" = 403 ] && { bad "1) auth required: set TIMEWAY_PROVISION_KEY"; echo "RESULT: FAIL"; exit 2; }
echo "=== 2) first POST creates"
A=$(oid); { [ "$CODE" = 200 -o "$CODE" = 201 ] && [ -n "$A" ]; } && pass "2) created org $A" || bad "2) HTTP $CODE id='$A'"
echo "=== 3) replay same external_ref -> same org"
post "cc14-$RUN-a"; A2=$(oid)
{ [ "$CODE" = 200 -o "$CODE" = 201 ] && [ "$A" = "$A2" ] && [ -n "$A" ]; } && pass "3) replay returned the same org $A2" || bad "3) replay HTTP $CODE id='$A2' (first '$A')"
echo "=== 4) different external_ref -> different org"
post "cc14-$RUN-b"; B=$(oid)
{ [ -n "$B" ] && [ "$B" != "$A" ]; } && pass "4) distinct org $B" || bad "4) HTTP $CODE id='$B'"
echo "=== crash-resume / default resources: NOT RUN (no fault hook in the deployed build)"
[ $fail -eq 0 ] && echo "RESULT: PASS (steps 1-4 only)" || echo "RESULT: FAIL"
exit $fail
