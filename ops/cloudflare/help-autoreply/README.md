# help@timeway.co auto-reply (Cloudflare Email Worker)

Worker `timeway-help-autoreply` (account 02842ade..., zone timeway.co). Email Routing rule for `help@timeway.co`
action = worker. It forwards every message to md@awstreams.com, then sends ONE plain reply per sender per 24 h
(KV namespace `timeway-help-autoreply-seen`, binding `SEEN`).

Loop guard: no reply when Auto-Submitted != no, Precedence bulk/junk/list/auto_reply, List-Id/List-Unsubscribe,
X-Auto-Response-Suppress, system/noreply senders, self or md@ senders, or no Message-ID. Reply carries
Auto-Submitted: auto-replied. A failed reply never blocks forwarding.

Deploy: PUT accounts/<id>/workers/scripts/timeway-help-autoreply (module, KV binding SEEN); set the routing rule
action to {type: worker, value: [timeway-help-autoreply]}. No secrets in this file.
Proof: card t_ff84524b.
