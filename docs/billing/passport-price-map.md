# Stripe price map — CM-T9 (Bible v11.9.1 CM.8) · cents/interval/usage_type/tax_behavior/active columns added 2026-09-23

Source of truth chain: Bible PART CM → this file → Stripe → Passport `Plan` table → landing pages.

**2026-10-19 price books (WC-GT-1b, kanban `t_9a850d9f`; Bible v12.6 WC-40 WC-GT-1, WC-41 R3-48 default (a)):** books selected by `Organization.country` (SA → `SAR`, everything else incl. AE, EG and null → `AED_USD`). **R-129/R-130 (Ahmed 2026-11-10, kanban `t_124c2a31`): no Egyptian-pound book; Egypt pays in USD.** The former EGP book is retired: its 43 `plan_prices` rows stay in the table as history but are inactive (migration `20261110190000_t_124c2a31_retire_egp_book`, an UPDATE of `active` only, nothing deleted), it is not selectable, and `src/billing/no-egp.spec.ts` fails if an EGP row or book comes back. The SAR numbers are CM numbers committed first in awasfie/salesos `docs/billing/regional-price-books.md` (D-R40/D-R41); the "## Regional price books" section below mirrors them and Passport `plan_prices` is seeded from it. Derivation from the USD list (the "## Prices" table, book `AED_USD`), all amounts tax inclusive:
- `SAR` = USD list × **3.75** (fixed peg, pppFactor 1).
- Licensed rows round **up** to the next whole currency unit ending in 9 (x9 point); metered rows round **up** to a whole minor unit (4 dp for decimal rows); `spenai_meta_message_fee` is at cost, so FX only (no pppFactor). Implemented once in `scripts/price-book-derive.mjs`; `src/billing/plan-seed.spec.ts` and CC-40 (`scripts/cc40-plan-table-check.mjs`) fail on any disagreement between CM, this file, the migration and the live table.
- SAR rows have no provider price (`providerPriceId` NULL): previewable, not purchasable (409 `book_not_purchasable`) until WC-GT-2. No Stripe object exists for them.

**2026-09-23 update (per Gosi's #57 finding at 11:07Z, D-R44-4/CH-24/PART CM line 1208/D-R50-5):** the Prices table below now carries `unit_amount`, `interval`, `usage_type`, `tax_behavior` and `active` for every row — previously it was `lookup_key`/`Stripe Price ID`/`Trial` only, which meant CC-40 (`scripts/reconcile-prices.ts`, still not built — `docs/cc-status.md` line 8) had no cents column to diff against and would exit 0 on a live mispricing. Values are a live read against Stripe 2026-09-23 via each product's key. **Exception:** `spenai_rr_meeting_starter/growth/scale` assert the PART-CM-**required** cents (5500/4000/2500) rather than the live (wrong) value (55/40/25) — this is deliberate per Gosi's disposition, so a future CC-40 run fails loudly on CM-T9b until that P1 (still open, live Stripe writes, blocked on T5 — Wasfie/Simon-authorized live-money change, not a docs-only action) is actually fixed. The two missing Callya yearly Prices (`callya_growth_yearly` 149000, `callya_scale_yearly` 449000 — CM.8 lists 42 keys, only 40 exist live) are recorded as **NOT YET CREATED** rows for the same reason: doc = CM.8 aspiration, Stripe = current live truth, and the gap between them is what CC-40 exists to catch.

All 5 products use their own FULL-ACCESS Stripe secret key (D-R36 withdrawal of the restricted-key requirement; keys stored in Coolify env vars `STRIPE_SECRET_KEY_<PRODUCT>` on the `passport` app, never re-quoted). Account: AWSTREAMS DMCC (`acct_1IlK4S...`). Webhook: one account-level endpoint `https://p.spenai.net/billing/webhook`.

## Products

| productCode | Stripe Product ID | Active |
|---|---|---|
| TIMEWAY | `prod_VIp3ckhNLXRgCW` | yes |
| CAMV | `prod_VIp3dbAX7yoJPn` | yes |
| SPENAI | `prod_VIp3Vg39sPjek8` | yes |
| RS_CRM | `prod_VIp4Z1UO0pVZIy` | yes |
| CALLYA | `prod_VIp4U1BicCRQRP` | no (Phase 3 waitlist) |
| WHATSAFF | `prod_VV3IspMk0Iku0S` | yes |
| LINK | `prod_VZLO3t2TkwM6tQ` | yes |

Whatsaff: **2026-10-24 CM-T10b (kanban `t_dac7bffc`, CM.6b approved by Ahmed 2026-10-01, CM-T10 step 2 of 4):** one Product `WHATSAFF` (`metadata.productCode=whatsaff`, `tax_code` `txcd_10103001`) carries the eight CM.6b Prices below (`whatsaff_*` rows; `metadata.planCode` = lookup_key, `tax_behavior=inclusive`, 14-day trial on `whatsaff_starter_monthly` only). Created through `scripts/reconcile-prices-apply.mjs --card t_dac7bffc` (Idempotency-Key per object). Applied live 2026-10-24 after a test-mode run (test Product `prod_VV3GjilyfJF1Xe`, re-run 0 writes) and a live dry-run of the 9-line plan: 1 Product + 8 Prices created, 0 archived, 0 existing objects touched, read-back PASS; manifests `docs/billing/manifests/2026-10-24-cm-t10b-*.json`. Live Stripe = this map at **58 lookup keys + 12 Meters**. The legacy Whatsaff catalog (per-plan Products with `metadata.plan_id`, duplicates named by CM-T15) is untouched here: existing subscriptions stay on their current Prices (CM.0-11, grandfathered); archive-only of the duplicates is CM-T10c, the signup-page move to these keys is CM-T10 step 4.

## Prices (lookup_key is the canonical ID Passport's Plan table uses)

**2026-11-08 R-112 (Ahmed, market rates): `spenai_conversation_overage` is $0.15 per extra AI conversation (15 cents; SAR 57 by the x9/whole-minor-unit rule: 15 x 3.75 = 56.25 -> 57). The R-109 (b) Price at 10 cents (`price_1UZ5HzEzST5QKVl2GhVItgYt`) is superseded; the new metered Price `price_1UZbS4EzST5QKVl2lRQcOOpF` (15 USD cents, metered on `mtr_61VZT4FVk6xKMXAis41EzST5QKVl2AUq`, `tax_behavior=inclusive`, lookup_key transferred) was created live 2026-11-08T19:08:28Z by `scripts/reconcile-prices-apply.mjs --apply --confirm-live` and read back by id (PASS); the old Price was archived in the same run, nothing deleted (R-109-B-3, kanban `t_5330a90e`; manifest `docs/billing/manifests/2026-11-08-r112-overage-15-live-apply.json`). Meta per-message fees stay a pass-through (`spenai_meta_message_fee`). This map is the only source of the figure; `price-table.generated.ts` is regenerated from it.**

**2026-11-07 R-105 / R-109 (a) (Gosi, PART CM #632, ledger R-105/R-106):** this table states the R-105 target: 25 live rows unchanged, 56 `NOT YET CREATED` rows (28 re-priced keys keep their lookup_key and move to a new Price; 28 new keys, 15 of them the seat/host/agent/number add-ons Ahmed ruled in R-109 follow-up 12:50). 26 retired keys (the four R-105 extras Camv Embed API, Ligy Starter, Callya per-outcome and Revenue Rescue, plus the old tier keys) are absent here and listed in `## R-105 retirements and supersessions` with their live Price ids. Annual = 10 x monthly; SAR rows re-derived by `scripts/price-book-derive.mjs`. Stripe is written by the Simon apply card (R-109 (b)), never by Gosi; the Price ids come back into this file in that card.

**2026-09-24 update (CM-T9b done):** the three `spenai_rr_meeting_*` Prices were replaced at the correct cents (5500/4000/2500) with `transfer_lookup_key=true`; the wrong 55/40/25 objects (`price_1UIDPe…`, `price_1UIDPf…`, `price_1UIDPg…`) are archived (`active=false`, nickname `WRONG-CENTS 2026-09-21`, no lookup key). `callya_growth_yearly` (149000) and `callya_scale_yearly` (449000) now exist, inactive like the rest of Callya. Live Stripe = CM.8 = this map at **42 lookup keys**. The rows above are a live read, no longer an asserted target.

**2026-09-24 tax_behavior (CM-T11, Ahmed's decision):** all 42 Prices are `tax_behavior=inclusive`: UAE VAT is already inside the list price. Account Tax defaults are `inclusive` + `txcd_10103001`. Stripe Tax calculation on the 12900 Spenai starter plan: AE customer pays 129.00 (6.14 VAT inside, net 122.86); US and GB customers pay 129.00 with 0 VAT. Stripe does not allow `tax_behavior` to change once set.

| lookup_key | Stripe Price ID | unit_amount (cents) | interval | usage_type | Trial (days) | tax_behavior | active |
|---|---|---|---|---|---|---|---|
| `callya_number_monthly` | `price_1UZ5HwEzST5QKVl21vZRAVj6` | `1000` | `month` | `licensed` | — | `inclusive` | False |
| `callya_payg_minute` | `price_1UZ5HxEzST5QKVl226aaZajj` | `25` | `month` | `metered` | — | `inclusive` | False |
| `camv_pro_monthly` | `price_1UZ5HyEzST5QKVl2Mr1chfEz` | `1500` | `month` | `licensed` | 14 | `inclusive` | True |
| `camv_pro_yearly` | `price_1UZ5HzEzST5QKVl2yPn731vI` | `15000` | `year` | `licensed` | — | `inclusive` | True |
| `rscrm_business_monthly` | `price_1UIDQ1EzST5QKVl2gdWZ5fDU` | `2200` | `month` | `licensed` | — | `inclusive` | True |
| `rscrm_business_yearly` | `price_1UIDQ2EzST5QKVl2AWaMrzyx` | `22000` | `year` | `licensed` | — | `inclusive` | True |
| `rscrm_pro_monthly` | `price_1UIDQ0EzST5QKVl2vXA3Rtth` | `1400` | `month` | `licensed` | — | `inclusive` | True |
| `rscrm_pro_yearly` | `price_1UIDQ1EzST5QKVl2gNkhUOIN` | `14000` | `year` | `licensed` | — | `inclusive` | True |
| `rscrm_starter_monthly` | `price_1UIDPyEzST5QKVl2itRjq4tP` | `800` | `month` | `licensed` | 14 | `inclusive` | True |
| `rscrm_starter_yearly` | `price_1UIDPzEzST5QKVl260AWqQZw` | `8000` | `year` | `licensed` | — | `inclusive` | True |
| `spenai_conversation_overage` | `price_1UZbS4EzST5QKVl2lRQcOOpF` | `15` | `month` | `metered` | — | `inclusive` | True |
| `spenai_growth_monthly` | `price_1UIDPZEzST5QKVl2JHMCqFZO` | `34900` | `month` | `licensed` | — | `inclusive` | True |
| `spenai_growth_yearly` | `price_1UIDPaEzST5QKVl2s2qJMmeV` | `349000` | `year` | `licensed` | — | `inclusive` | True |
| `spenai_rep_seat_monthly` | `price_1UIDPdEzST5QKVl2Mc22LcEG` | `1200` | `month` | `licensed` | — | `inclusive` | True |
| `spenai_scale_monthly` | `price_1UIDPbEzST5QKVl2SMVkTVgZ` | `89900` | `month` | `licensed` | — | `inclusive` | True |
| `spenai_scale_yearly` | `price_1UIDPbEzST5QKVl2BbUEuNtN` | `899000` | `year` | `licensed` | — | `inclusive` | True |
| `spenai_starter_monthly` | `price_1UIDPYEzST5QKVl2GHJl2nx1` | `12900` | `month` | `licensed` | 14 | `inclusive` | True |
| `spenai_starter_yearly` | `price_1UIDPZEzST5QKVl2FcYlBTCp` | `129000` | `year` | `licensed` | — | `inclusive` | True |
| `spenai_wa_number_monthly` | `price_1UIDPeEzST5QKVl2gLquRZHV` | `1500` | `month` | `licensed` | — | `inclusive` | True |
| `timeway_pro_monthly` | `price_1UZ5I0EzST5QKVl25pxfqYWV` | `2900` | `month` | `licensed` | 14 | `inclusive` | True |
| `timeway_pro_yearly` | `price_1UZ5I1EzST5QKVl2rNjv2Y11` | `29000` | `year` | `licensed` | — | `inclusive` | True |
| `spenai_meta_message_fee` | `price_1UQ56uEzST5QKVl2rcm78Bjp` | `0.0001` (decimal) | `month` | `metered` | — | `inclusive` | True |
| `timeway_api_managed_user` | `price_1USLU4EzST5QKVl29EihROmp` | `200` (graduated, first `25` free) | `month` | `metered` | — | `inclusive` | True |
| `timeway_agency_monthly` | `price_1USLU4EzST5QKVl2dVdQmKga` | `4900` | `month` | `licensed` | — | `inclusive` | True |
| `timeway_agency_yearly` | `price_1USLU5EzST5QKVl2nhb9yP23` | `49000` | `year` | `licensed` | — | `inclusive` | True |
| `timeway_agency_seat_monthly` | `price_1USLU5EzST5QKVl2v0AxSwIA` | `1330` | `month` | `licensed` | — | `inclusive` | True |
| `timeway_agency_seat_yearly` | `price_1USLU5EzST5QKVl2dCRvy8RU` | `13300` | `year` | `licensed` | — | `inclusive` | True |
| `camv_stt_minute` | `price_1USM1VEzST5QKVl2Wz2sgQma` | `1.5` (decimal) | `month` | `metered` | — | `inclusive` | True |
| `camv_storage_gb_month` | `price_1USM1WEzST5QKVl2ooVXyAXs` | `0.003` (decimal) | `month` | `metered` | — | `inclusive` | True |
| `whatsaff_starter_monthly` | `price_1UZ5I2EzST5QKVl29DuHVmpF` | `2900` | `month` | `licensed` | 14 | `inclusive` | True |
| `whatsaff_starter_yearly` | `price_1UZ5I3EzST5QKVl2A7UpaHqA` | `29000` | `year` | `licensed` | — | `inclusive` | True |
| `whatsaff_business_monthly` | `price_1UZ5I3EzST5QKVl2MsyqlsoW` | `19900` | `month` | `licensed` | — | `inclusive` | True |
| `whatsaff_business_yearly` | `price_1UZ5I4EzST5QKVl2yDpa311U` | `199000` | `year` | `licensed` | — | `inclusive` | True |
| `whatsaff_number_monthly` | `price_1UZ5I5EzST5QKVl2DwC2Mn1O` | `1500` | `month` | `licensed` | — | `inclusive` | True |
| `rscrm_office_starter_monthly` | `price_1UZ5I6EzST5QKVl2FSs67Qya` | `4900` | `month` | `licensed` | 14 | `inclusive` | True |
| `rscrm_office_starter_yearly` | `price_1UZ5I6EzST5QKVl2VjQCL5zs` | `49000` | `year` | `licensed` | — | `inclusive` | True |
| `rscrm_office_pro_monthly` | `price_1UZ5I7EzST5QKVl296IPlhuX` | `12900` | `month` | `licensed` | — | `inclusive` | True |
| `rscrm_office_pro_yearly` | `price_1UZ5I8EzST5QKVl2csmKonNQ` | `129000` | `year` | `licensed` | — | `inclusive` | True |
| `rscrm_office_business_monthly` | `price_1UZ5I9EzST5QKVl2UrhTyqVN` | `34900` | `month` | `licensed` | — | `inclusive` | True |
| `rscrm_office_business_yearly` | `price_1UZ5IAEzST5QKVl2Q7qvjA69` | `349000` | `year` | `licensed` | — | `inclusive` | True |
| `rscrm_office_seat_starter_monthly` | `price_1UZ5IAEzST5QKVl21g7uYELh` | `1000` | `month` | `licensed` | — | `inclusive` | True |
| `rscrm_office_seat_starter_yearly` | `price_1UZ5IBEzST5QKVl2CIehOzEW` | `10000` | `year` | `licensed` | — | `inclusive` | True |
| `rscrm_office_seat_pro_monthly` | `price_1UZ5ICEzST5QKVl28nypM48C` | `900` | `month` | `licensed` | — | `inclusive` | True |
| `rscrm_office_seat_pro_yearly` | `price_1UZ5IDEzST5QKVl26g1vezVj` | `9000` | `year` | `licensed` | — | `inclusive` | True |
| `rscrm_office_seat_business_monthly` | `price_1UZ5IDEzST5QKVl2BBNzXfiZ` | `800` | `month` | `licensed` | — | `inclusive` | True |
| `rscrm_office_seat_business_yearly` | `price_1UZ5IEEzST5QKVl2ZTHL8UGC` | `8000` | `year` | `licensed` | — | `inclusive` | True |
| `timeway_whatsapp_reminder_overage` | `price_1UWBS5EzST5QKVl2Tgc4WYkR` | `2` | `month` | `metered` | — | `inclusive` | True |
| `link_pro_monthly` | `price_1UZ5IFEzST5QKVl2I6d0bID0` | `1900` | `month` | `licensed` | 14 | `inclusive` | True |
| `link_pro_yearly` | `price_1UZ5IGEzST5QKVl2vWXQWdvu` | `19000` | `year` | `licensed` | — | `inclusive` | True |
| `link_business_monthly` | `price_1UZ5IHEzST5QKVl2oLkTSL2W` | `5900` | `month` | `licensed` | — | `inclusive` | True |
| `link_business_yearly` | `price_1UZ5IHEzST5QKVl2jvU2VZHt` | `59000` | `year` | `licensed` | — | `inclusive` | True |
| `link_click_overage` | `price_1UYChWEzST5QKVl2SXKj1qXE` | `10` (transform_quantity divide_by `1000` round up) | `month` | `metered` | — | `inclusive` | True |
| `timeway_team_monthly` | `price_1UZ5IIEzST5QKVl2rlcKKvMS` | `8900` | `month` | `licensed` | — | `inclusive` | True |
| `timeway_team_yearly` | `price_1UZ5IIEzST5QKVl2qhJAaJge` | `89000` | `year` | `licensed` | — | `inclusive` | True |
| `camv_team_monthly` | `price_1UZ5IJEzST5QKVl2CobghWXm` | `4900` | `month` | `licensed` | — | `inclusive` | True |
| `camv_team_yearly` | `price_1UZ5IJEzST5QKVl2ylwppF67` | `49000` | `year` | `licensed` | — | `inclusive` | True |
| `whatsaff_growth_monthly` | `price_1UZ5IKEzST5QKVl29dQIlSa8` | `7900` | `month` | `licensed` | — | `inclusive` | True |
| `whatsaff_growth_yearly` | `price_1UZ5IKEzST5QKVl2gnUIPv0L` | `79000` | `year` | `licensed` | — | `inclusive` | True |
| `callya_pro_monthly` | `price_1UZ5IKEzST5QKVl2PcINnOKQ` | `9900` | `month` | `licensed` | 14 | `inclusive` | False |
| `callya_pro_yearly` | `price_1UZ5ILEzST5QKVl2rr3koEa4` | `99000` | `year` | `licensed` | — | `inclusive` | False |
| `callya_business_monthly` | `price_1UZ5ILEzST5QKVl2vAeUb11q` | `34900` | `month` | `licensed` | — | `inclusive` | False |
| `callya_business_yearly` | `price_1UZ5ILEzST5QKVl2IrfPVG9O` | `349000` | `year` | `licensed` | — | `inclusive` | False |
| `callya_minute_overage_pro` | `price_1UZ5IMEzST5QKVl2fBym2bHR` | `18` | `month` | `metered` | — | `inclusive` | False |
| `callya_minute_overage_business` | `price_1UZ5IMEzST5QKVl22jZhvKDY` | `14` | `month` | `metered` | — | `inclusive` | False |
| `rscrm_whatsapp_ue_overage` | `price_1UZ5INEzST5QKVl2yzdRlukE` | `2` | `month` | `metered` | — | `inclusive` | True |
| `timeway_seat_pro_monthly` | `price_1UZaOIEzST5QKVl2dt1EdbHI` | `800` | `month` | `licensed` | — | `inclusive` | True |
| `timeway_seat_pro_yearly` | `price_1UZaOIEzST5QKVl2XBOoNKZT` | `8000` | `year` | `licensed` | — | `inclusive` | True |
| `timeway_seat_team_monthly` | `price_1UZaOJEzST5QKVl2UHlBW89a` | `700` | `month` | `licensed` | — | `inclusive` | True |
| `timeway_seat_team_yearly` | `price_1UZaOJEzST5QKVl2WqvEi1k6` | `7000` | `year` | `licensed` | — | `inclusive` | True |
| `camv_host_pro_monthly` | `price_1UZaOKEzST5QKVl2iW2crUia` | `1500` | `month` | `licensed` | — | `inclusive` | True |
| `camv_host_pro_yearly` | `price_1UZaOKEzST5QKVl2bigGhnZf` | `15000` | `year` | `licensed` | — | `inclusive` | True |
| `camv_host_team_monthly` | `price_1UZaOKEzST5QKVl2hf0Yfm2d` | `900` | `month` | `licensed` | — | `inclusive` | True |
| `camv_host_team_yearly` | `price_1UZaOLEzST5QKVl2OXxeq3mf` | `9000` | `year` | `licensed` | — | `inclusive` | True |
| `whatsaff_agent_starter_monthly` | `price_1UZaOLEzST5QKVl2nv1bVTJ8` | `800` | `month` | `licensed` | — | `inclusive` | True |
| `whatsaff_agent_starter_yearly` | `price_1UZaOMEzST5QKVl2flqLiyFR` | `8000` | `year` | `licensed` | — | `inclusive` | True |
| `whatsaff_agent_growth_monthly` | `price_1UZaOMEzST5QKVl28cR09Fpt` | `700` | `month` | `licensed` | — | `inclusive` | True |
| `whatsaff_agent_growth_yearly` | `price_1UZaONEzST5QKVl2hqD2S38H` | `7000` | `year` | `licensed` | — | `inclusive` | True |
| `whatsaff_agent_business_monthly` | `price_1UZaONEzST5QKVl2qAHOQoom` | `600` | `month` | `licensed` | — | `inclusive` | True |
| `whatsaff_agent_business_yearly` | `price_1UZaONEzST5QKVl2e5lqqOgz` | `6000` | `year` | `licensed` | — | `inclusive` | True |
| `whatsaff_number_yearly` | `price_1UZaOOEzST5QKVl2z59FId1Q` | `15000` | `year` | `licensed` | — | `inclusive` | True |

All monthly/yearly pairs use `payment_method_collection: always`. Metered prices (`*_overage`, `*_participant_minute`, `*_recording_minute`, `*_rr_meeting_*`, `*_payg_minute`, `*_meta_message_fee`, `*_api_managed_user`, `*_stt_minute`, `*_storage_gb_month`) bill in arrears via usage pushed from `POST /v1/usage`.

**2026-10-13 WC-SP-3b (kanban `t_ae2fed7b`, R3-21 default (a), law since 2026-10-12 per Bible R-3 / WC.1.6):** `spenai_conversation_overage` re-priced 10 → **35** cents ($0.35 per conversation unit of ≤ 12 business turns in 24 h, beyond the plan's included quota; included quotas and tier list prices unchanged). New `spenai_meta_message_fee`: Meta per-message fees passed through **at cost**, itemized; usage quantity is integer **micro-USD**, so `unit_amount_decimal = 0.0001` cents per unit (1,000,000 units = $1.00). Both Prices are attached to the Billing Meters below. The old 10-cent Price `price_1UIDPcEzST5QKVl2Y4tClbVF` is archived (`active=false`, no lookup key, nickname `SUPERSEDED t_ae2fed7b`), never deleted; it had 0 subscription items when replaced (live read of every open subscription, 2026-10-13). Applied 2026-10-13T12:47:14Z; D-R64 manifest `docs/billing/manifests/2026-10-13-wc-sp-3b-apply.json`. Live Stripe = this map at **43 lookup keys + 2 Meters**. Writes go through `scripts/reconcile-prices-apply.mjs` (dry-run by default; `--apply --confirm-live` sends an Idempotency-Key on every write, reads every object back and rolls back on any mismatch); `scripts/reconcile-prices.mjs` stays read-only.

**2026-10-19 WC-TW-14d (kanban `t_38a33673`, R3-27 default (b)+(c), law since 2026-10-12 per Bible R-3 / WC-10, precedent R3-21 / WC-SP-3b):** Timeway embedded-API tier and Agency SKU, at the recommended numbers exactly as WC-10 states them; every Price `tax_behavior=inclusive` (D-R60), no trial (the CM.0-4 trial stays on `timeway_pro_monthly`), yearly = 10x monthly (CM.0-3).
- `timeway_api_managed_user` (R3-27 (b), "$2/managed user/mo, first 25 free"): metered on Meter `timeway_api_managed_user` (aggregation `last`), `billing_scheme=tiered`, `tiers_mode=graduated`, tiers `[up_to 25: 0] [inf: 200]` cents. The amount cell reads `200` (the per-unit price above the free tier, the value Passport's Plan table stores); the free tier is the backticked number in "first `25` free" and CC-40 asserts both tiers. Monthly quantity = the last daily snapshot in the period = managed users across the billing org (an agency parent and every client org it bills for, WC-TW-14 E5), so 25 are free per billing org.
- `timeway_agency_monthly` / `_yearly` (R3-27 (c), "Agency parent-org plan $49/mo"): 4900 / 49000, licensed, flat (quantity 1).
- `timeway_agency_seat_monthly` / `_yearly` (R3-27 (c), "wholesale seats at Business -30%"): Business 1900 x 0.7 = **1330**; yearly 19000 x 0.7 = **13300** (= 10 x 1330, so CM.0-3 holds both ways). Licensed, quantity = seats, sold only beside an Agency plan.
- `timeway_api_booking` gets its Meter only (aggregation `sum`): R3-27 prices managed users, not bookings, so no Price exists for it (D-R40: no invented number); its usage is recorded and itemized and bills nothing until PART CM prices it.
Usage reaches both Meters through `POST /v1/usage` with a TIMEWAY service key. Lines carry `ref` instead of `seq` (`mu:<billingOrgId>` daily on a `YYYY-MM-DD` period, `bk:<bookingUid>` on a `YYYY-MM` period), so a line rebuilt from the same fact has the same identifier and counts once; `clientOrgId` (the originating org under an agency) is forwarded as `payload.client_org_id` for itemization and never changes who is billed. On the `last` meter `timeway_api_managed_user` the only accepted ref is `mu:<organizationId>` and `clientOrgId` is refused (400 `USAGE_SNAPSHOT_NOT_BILLING_ORG`): Stripe keeps one `last` value per customer per period, so Timeway sends one snapshot per billing org per day, summed across its client orgs (Gosi 5565917298, t_901c63b3). Writes go through `scripts/reconcile-prices-apply.mjs --card t_38a33673` (tiered Prices supported from this card); test mode first, live after Gosi's audit. Applied live 2026-10-19T18:40:31Z (kanban `t_382880ae`) after Gosi's audit of the 7-line plan (review 5571257042): 2 Meters and 5 Prices created on `prod_VIp3ckhNLXRgCW`, 0 archived, read-back PASS; manifest `docs/billing/manifests/2026-10-19-wc-tw-14d-live-apply.json`. Live Stripe = this map at **48 lookup keys + 9 Meters**.

**2026-10-19 WC-CV-10a (kanban `t_c83478d7`, R3-28 default (c), law since 2026-10-12 per Bible R-3 / WC-13 WC-CV-10, precedents R3-21 / WC-SP-3b and R3-27 / WC-TW-14d):** Camv Embed STT and recording storage, at the R3-28 numbers exactly; both Prices metered, `tax_behavior=inclusive` (D-R60), on Product `prod_VIp3dbAX7yoJPn`, each bound to its own `sum` Meter (event_name = lookup_key).
- `camv_stt_minute` (R3-28 (c), "STT $0.015/min"): one unit = one unmuted participant-minute transcribed, so `unit_amount_decimal = 1.5` cents. The 10 h (Pro) / 40 h (Business) allowances belong to the licensed seat plans and never reach this Meter: only Embed orgs report STT usage (WC-CV-10 G4) and Embed has no allowance, so every unit is billed.
- `camv_storage_gb_month` (R3-28 (c), "storage $0.03/GB-month"): the usage value is an integer number of **milli-GB-months** (Meter values are integers; Camv sends a daily share, WC-CV-10 G6), so `unit_amount_decimal = 0.003` cents per unit: 1,000 units = 1 GB-month = 3 cents.
Usage reaches both Meters through `POST /v1/usage` with a CAMV service key (Bible event names map 1:1: `stt_unmuted_participant_minute` -> `camv_stt_minute`, `storage_gb_month` -> `camv_storage_gb_month`). Writes go through `scripts/reconcile-prices-apply.mjs --card t_c83478d7`; test mode first, live after Gosi's audit. Applied live 2026-10-19T19:15:04Z (kanban `t_a20db819`) after Gosi's audit of the 4-line plan (review 5572091065); the live dry-run re-run just before the apply equalled `2026-10-19-wc-cv-10a-dry-run.json` line for line: 2 Meters and 2 Prices created on `prod_VIp3dbAX7yoJPn`, 0 archived, read-back PASS; manifest `docs/billing/manifests/2026-10-19-wc-cv-10a-live-apply.json`. Live Stripe = this map at **50 lookup keys + 11 Meters**.
**2026-10-27 WC-RS-13a (kanban `t_f08a9831`, Bible WC-24 / CM-13 / CM-8, errata v12.7 E-7, ledger R-82; prices confirmed by Ahmed 2026-10-27):** RS CRM per-office plans, tax inclusive, on the existing Product `prod_VIp4Z1UO0pVZIy` (`RS_CRM`). Base plan per office per month: Starter (5 seats included) **$40**, Pro (15 seats) **$140**, Business (40 seats) **$440**; extra seats beyond the included ones **$8 / $14 / $22** per seat per month. Office base quantity = 1 per office; the `office_seat_*` item quantity = extra seats only. **Yearly = 12 x monthly x 0.90** (R-82 "annual prepay -10%"): R-82 is later and specific, so for these twelve rows it overrides CM.8 "yearly = 10x monthly"; every other row keeps 10x. No trial on any office row (CM.8: the 14-day trial stays on `rscrm_starter_monthly`, the lowest paid monthly Price). planCode = lookup key minus `rscrm_` and the interval (`office_starter`, `office_pro`, `office_business`, `office_seat_starter`, `office_seat_pro`, `office_seat_business`). The standalone per-seat `rscrm_starter/pro/business_*` Prices are unchanged, and the 14 current RS CRM tenants keep their plan and price until they choose to move (CM.0-11, grandfathered). AED_USD book rows only; no SAR row until CM prices the office plans per book (D-R40). The twelve rows read `NOT YET CREATED` until WC-RS-13b (`t_5cd5af0a`) creates them live through `scripts/reconcile-prices-apply.mjs` and fills the ids; their Plan rows and AED_USD `plan_prices` rows land in WC-RS-13b's migration, after the ids exist (`plans.stripePriceId` is NOT NULL UNIQUE). Live dry-run (GET only) 2026-10-27: 12 Price creates, 0 archives; manifest `docs/billing/manifests/2026-10-27-wc-rs-13a-dry-run.json`. **Applied live 2026-10-28T04:35:34Z (WC-RS-13b, kanban `t_5cd5af0a`)**: catalog backup taken first (6 Prices on the Product, 0 `rscrm_office_*`), dry-run re-run 12 creates / 0 archives, then `--apply --confirm-live`: 12 Prices created on `prod_VIp4Z1UO0pVZIy`, 0 archived, read-back PASS, exit 0; manifest `docs/billing/manifests/2026-10-28-wc-rs-13b-live-apply.json`. Plan rows + AED_USD `plan_prices` rows: migration `20261028090000_wc_rs_13b_rscrm_office_plan_rows`. No subscription touched (D5). Live Stripe = this map at **70 lookup keys + 12 Meters**.
## Regional price books (book × lookup_key; WC-GT-1b)

One `AED_USD` row per lookup_key in "## Prices" (78, USD, Stripe Price IDs) plus one `SAR` row for each of the 43 lookup keys the CM table in awasfie/salesos `docs/billing/regional-price-books.md` prices: 78 + 43 = 121 rows. (R-129/R-130: the 43 former EGP rows are retired; Passport keeps them inactive, so `plan_prices` holds 164 rows of which these 121 are the live map.) The eight `whatsaff_*` keys (CM-T10b), the twelve `rscrm_office_*` keys (WC-RS-13a/13b) `timeway_whatsapp_reminder_overage` (WC-TW-10d) and the seven `link_*` keys (WC-LK-8-1) are AED_USD only, like the WC-TW-14d/WC-CV-10a keys below. SAR rows carry no provider price id yet. The 7 keys added to "## Prices" after that CM table (WC-TW-14d: `timeway_api_managed_user`, `timeway_agency_*`; WC-CV-10a: `camv_stt_minute`, `camv_storage_gb_month`) have no SAR row until CM prices them (D-R40, no invented number): for an SA org they resolve no price in its book. `unit_amount_minor` is cents / halalas; `(decimal)` marks fractional minor units per usage unit. Tax inclusive on every row. CC-40 P4 asserts Passport `plan_prices` == this table.

| lookup_key | book | currency | unit_amount_minor | provider price id | active |
|---|---|---|---|---|---|
| `callya_number_monthly` | `AED_USD` | `USD` | `1000` | `price_1UZ5HwEzST5QKVl21vZRAVj6` | False |
| `callya_number_monthly` | `SAR` | `SAR` | `3900` | — | False |
| `callya_payg_minute` | `AED_USD` | `USD` | `25` | `price_1UZ5HxEzST5QKVl226aaZajj` | False |
| `callya_payg_minute` | `SAR` | `SAR` | `94` | — | False |
| `camv_pro_monthly` | `AED_USD` | `USD` | `1500` | `price_1UZ5HyEzST5QKVl2Mr1chfEz` | True |
| `camv_pro_monthly` | `SAR` | `SAR` | `5900` | — | True |
| `camv_pro_yearly` | `AED_USD` | `USD` | `15000` | `price_1UZ5HzEzST5QKVl2yPn731vI` | True |
| `camv_pro_yearly` | `SAR` | `SAR` | `56900` | — | True |
| `camv_storage_gb_month` | `AED_USD` | `USD` | `0.003` (decimal) | `price_1USM1WEzST5QKVl2ooVXyAXs` | True |
| `camv_stt_minute` | `AED_USD` | `USD` | `1.5` (decimal) | `price_1USM1VEzST5QKVl2Wz2sgQma` | True |
| `rscrm_business_monthly` | `AED_USD` | `USD` | `2200` | `price_1UIDQ1EzST5QKVl2gdWZ5fDU` | True |
| `rscrm_business_monthly` | `SAR` | `SAR` | `8900` | — | True |
| `rscrm_business_yearly` | `AED_USD` | `USD` | `22000` | `price_1UIDQ2EzST5QKVl2AWaMrzyx` | True |
| `rscrm_business_yearly` | `SAR` | `SAR` | `82900` | — | True |
| `rscrm_pro_monthly` | `AED_USD` | `USD` | `1400` | `price_1UIDQ0EzST5QKVl2vXA3Rtth` | True |
| `rscrm_pro_monthly` | `SAR` | `SAR` | `5900` | — | True |
| `rscrm_pro_yearly` | `AED_USD` | `USD` | `14000` | `price_1UIDQ1EzST5QKVl2gNkhUOIN` | True |
| `rscrm_pro_yearly` | `SAR` | `SAR` | `52900` | — | True |
| `rscrm_starter_monthly` | `AED_USD` | `USD` | `800` | `price_1UIDPyEzST5QKVl2itRjq4tP` | True |
| `rscrm_starter_monthly` | `SAR` | `SAR` | `3900` | — | True |
| `rscrm_starter_yearly` | `AED_USD` | `USD` | `8000` | `price_1UIDPzEzST5QKVl260AWqQZw` | True |
| `rscrm_starter_yearly` | `SAR` | `SAR` | `30900` | — | True |
| `spenai_conversation_overage` | `AED_USD` | `USD` | `15` | `price_1UZbS4EzST5QKVl2lRQcOOpF` | True |
| `spenai_conversation_overage` | `SAR` | `SAR` | `57` | — | True |
| `spenai_growth_monthly` | `AED_USD` | `USD` | `34900` | `price_1UIDPZEzST5QKVl2JHMCqFZO` | True |
| `spenai_growth_monthly` | `SAR` | `SAR` | `130900` | — | True |
| `spenai_growth_yearly` | `AED_USD` | `USD` | `349000` | `price_1UIDPaEzST5QKVl2s2qJMmeV` | True |
| `spenai_growth_yearly` | `SAR` | `SAR` | `1308900` | — | True |
| `spenai_meta_message_fee` | `AED_USD` | `USD` | `0.0001` (decimal) | `price_1UQ56uEzST5QKVl2rcm78Bjp` | True |
| `spenai_meta_message_fee` | `SAR` | `SAR` | `0.0004` (decimal) | — | True |
| `spenai_rep_seat_monthly` | `AED_USD` | `USD` | `1200` | `price_1UIDPdEzST5QKVl2Mc22LcEG` | True |
| `spenai_rep_seat_monthly` | `SAR` | `SAR` | `4900` | — | True |
| `spenai_scale_monthly` | `AED_USD` | `USD` | `89900` | `price_1UIDPbEzST5QKVl2SMVkTVgZ` | True |
| `spenai_scale_monthly` | `SAR` | `SAR` | `337900` | — | True |
| `spenai_scale_yearly` | `AED_USD` | `USD` | `899000` | `price_1UIDPbEzST5QKVl2BbUEuNtN` | True |
| `spenai_scale_yearly` | `SAR` | `SAR` | `3371900` | — | True |
| `spenai_starter_monthly` | `AED_USD` | `USD` | `12900` | `price_1UIDPYEzST5QKVl2GHJl2nx1` | True |
| `spenai_starter_monthly` | `SAR` | `SAR` | `48900` | — | True |
| `spenai_starter_yearly` | `AED_USD` | `USD` | `129000` | `price_1UIDPZEzST5QKVl2FcYlBTCp` | True |
| `spenai_starter_yearly` | `SAR` | `SAR` | `483900` | — | True |
| `spenai_wa_number_monthly` | `AED_USD` | `USD` | `1500` | `price_1UIDPeEzST5QKVl2gLquRZHV` | True |
| `spenai_wa_number_monthly` | `SAR` | `SAR` | `5900` | — | True |
| `timeway_agency_monthly` | `AED_USD` | `USD` | `4900` | `price_1USLU4EzST5QKVl2dVdQmKga` | True |
| `timeway_agency_seat_monthly` | `AED_USD` | `USD` | `1330` | `price_1USLU5EzST5QKVl2v0AxSwIA` | True |
| `timeway_agency_seat_yearly` | `AED_USD` | `USD` | `13300` | `price_1USLU5EzST5QKVl2dCRvy8RU` | True |
| `timeway_agency_yearly` | `AED_USD` | `USD` | `49000` | `price_1USLU5EzST5QKVl2nhb9yP23` | True |
| `timeway_api_managed_user` | `AED_USD` | `USD` | `200` | `price_1USLU4EzST5QKVl29EihROmp` | True |
| `timeway_pro_monthly` | `AED_USD` | `USD` | `2900` | `price_1UZ5I0EzST5QKVl25pxfqYWV` | True |
| `timeway_pro_monthly` | `SAR` | `SAR` | `10900` | — | True |
| `timeway_pro_yearly` | `AED_USD` | `USD` | `29000` | `price_1UZ5I1EzST5QKVl2rNjv2Y11` | True |
| `timeway_pro_yearly` | `SAR` | `SAR` | `108900` | — | True |
| `whatsaff_starter_monthly` | `AED_USD` | `USD` | `2900` | `price_1UZ5I2EzST5QKVl29DuHVmpF` | True |
| `whatsaff_starter_yearly` | `AED_USD` | `USD` | `29000` | `price_1UZ5I3EzST5QKVl2A7UpaHqA` | True |
| `whatsaff_business_monthly` | `AED_USD` | `USD` | `19900` | `price_1UZ5I3EzST5QKVl2MsyqlsoW` | True |
| `whatsaff_business_yearly` | `AED_USD` | `USD` | `199000` | `price_1UZ5I4EzST5QKVl2yDpa311U` | True |
| `whatsaff_number_monthly` | `AED_USD` | `USD` | `1500` | `price_1UZ5I5EzST5QKVl2DwC2Mn1O` | True |
| `rscrm_office_starter_monthly` | `AED_USD` | `USD` | `4900` | `price_1UZ5I6EzST5QKVl2FSs67Qya` | True |
| `rscrm_office_starter_yearly` | `AED_USD` | `USD` | `49000` | `price_1UZ5I6EzST5QKVl2VjQCL5zs` | True |
| `rscrm_office_pro_monthly` | `AED_USD` | `USD` | `12900` | `price_1UZ5I7EzST5QKVl296IPlhuX` | True |
| `rscrm_office_pro_yearly` | `AED_USD` | `USD` | `129000` | `price_1UZ5I8EzST5QKVl2csmKonNQ` | True |
| `rscrm_office_business_monthly` | `AED_USD` | `USD` | `34900` | `price_1UZ5I9EzST5QKVl2UrhTyqVN` | True |
| `rscrm_office_business_yearly` | `AED_USD` | `USD` | `349000` | `price_1UZ5IAEzST5QKVl2Q7qvjA69` | True |
| `rscrm_office_seat_starter_monthly` | `AED_USD` | `USD` | `1000` | `price_1UZ5IAEzST5QKVl21g7uYELh` | True |
| `rscrm_office_seat_starter_yearly` | `AED_USD` | `USD` | `10000` | `price_1UZ5IBEzST5QKVl2CIehOzEW` | True |
| `rscrm_office_seat_pro_monthly` | `AED_USD` | `USD` | `900` | `price_1UZ5ICEzST5QKVl28nypM48C` | True |
| `rscrm_office_seat_pro_yearly` | `AED_USD` | `USD` | `9000` | `price_1UZ5IDEzST5QKVl26g1vezVj` | True |
| `rscrm_office_seat_business_monthly` | `AED_USD` | `USD` | `800` | `price_1UZ5IDEzST5QKVl2BBNzXfiZ` | True |
| `rscrm_office_seat_business_yearly` | `AED_USD` | `USD` | `8000` | `price_1UZ5IEEzST5QKVl2ZTHL8UGC` | True |
| `timeway_whatsapp_reminder_overage` | `AED_USD` | `USD` | `2` | `price_1UWBS5EzST5QKVl2Tgc4WYkR` | True |
| `link_pro_monthly` | `AED_USD` | `USD` | `1900` | `price_1UZ5IFEzST5QKVl2I6d0bID0` | True |
| `link_pro_yearly` | `AED_USD` | `USD` | `19000` | `price_1UZ5IGEzST5QKVl2vWXQWdvu` | True |
| `link_business_monthly` | `AED_USD` | `USD` | `5900` | `price_1UZ5IHEzST5QKVl2oLkTSL2W` | True |
| `link_business_yearly` | `AED_USD` | `USD` | `59000` | `price_1UZ5IHEzST5QKVl2jvU2VZHt` | True |
| `link_click_overage` | `AED_USD` | `USD` | `10` | `price_1UYChWEzST5QKVl2SXKj1qXE` | True |
| `timeway_team_monthly` | `AED_USD` | `USD` | `8900` | `price_1UZ5IIEzST5QKVl2rlcKKvMS` | True |
| `timeway_team_monthly` | `SAR` | `SAR` | `33900` | — | True |
| `timeway_team_yearly` | `AED_USD` | `USD` | `89000` | `price_1UZ5IIEzST5QKVl2qhJAaJge` | True |
| `timeway_team_yearly` | `SAR` | `SAR` | `333900` | — | True |
| `camv_team_monthly` | `AED_USD` | `USD` | `4900` | `price_1UZ5IJEzST5QKVl2CobghWXm` | True |
| `camv_team_monthly` | `SAR` | `SAR` | `18900` | — | True |
| `camv_team_yearly` | `AED_USD` | `USD` | `49000` | `price_1UZ5IJEzST5QKVl2ylwppF67` | True |
| `camv_team_yearly` | `SAR` | `SAR` | `183900` | — | True |
| `whatsaff_growth_monthly` | `AED_USD` | `USD` | `7900` | `price_1UZ5IKEzST5QKVl29dQIlSa8` | True |
| `whatsaff_growth_monthly` | `SAR` | `SAR` | `29900` | — | True |
| `whatsaff_growth_yearly` | `AED_USD` | `USD` | `79000` | `price_1UZ5IKEzST5QKVl2gnUIPv0L` | True |
| `whatsaff_growth_yearly` | `SAR` | `SAR` | `296900` | — | True |
| `callya_pro_monthly` | `AED_USD` | `USD` | `9900` | `price_1UZ5IKEzST5QKVl2PcINnOKQ` | False |
| `callya_pro_monthly` | `SAR` | `SAR` | `37900` | — | False |
| `callya_pro_yearly` | `AED_USD` | `USD` | `99000` | `price_1UZ5ILEzST5QKVl2rr3koEa4` | False |
| `callya_pro_yearly` | `SAR` | `SAR` | `371900` | — | False |
| `callya_business_monthly` | `AED_USD` | `USD` | `34900` | `price_1UZ5ILEzST5QKVl2vAeUb11q` | False |
| `callya_business_monthly` | `SAR` | `SAR` | `130900` | — | False |
| `callya_business_yearly` | `AED_USD` | `USD` | `349000` | `price_1UZ5ILEzST5QKVl2IrfPVG9O` | False |
| `callya_business_yearly` | `SAR` | `SAR` | `1308900` | — | False |
| `callya_minute_overage_pro` | `AED_USD` | `USD` | `18` | `price_1UZ5IMEzST5QKVl2fBym2bHR` | False |
| `callya_minute_overage_pro` | `SAR` | `SAR` | `68` | — | False |
| `callya_minute_overage_business` | `AED_USD` | `USD` | `14` | `price_1UZ5IMEzST5QKVl22jZhvKDY` | False |
| `callya_minute_overage_business` | `SAR` | `SAR` | `53` | — | False |
| `rscrm_whatsapp_ue_overage` | `AED_USD` | `USD` | `2` | `price_1UZ5INEzST5QKVl2yzdRlukE` | True |
| `rscrm_whatsapp_ue_overage` | `SAR` | `SAR` | `8` | — | True |
| `timeway_seat_pro_monthly` | `AED_USD` | `USD` | `800` | `price_1UZaOIEzST5QKVl2dt1EdbHI` | True |
| `timeway_seat_pro_monthly` | `SAR` | `SAR` | `3900` | — | True |
| `timeway_seat_pro_yearly` | `AED_USD` | `USD` | `8000` | `price_1UZaOIEzST5QKVl2XBOoNKZT` | True |
| `timeway_seat_pro_yearly` | `SAR` | `SAR` | `30900` | — | True |
| `timeway_seat_team_monthly` | `AED_USD` | `USD` | `700` | `price_1UZaOJEzST5QKVl2UHlBW89a` | True |
| `timeway_seat_team_monthly` | `SAR` | `SAR` | `2900` | — | True |
| `timeway_seat_team_yearly` | `AED_USD` | `USD` | `7000` | `price_1UZaOJEzST5QKVl2WqvEi1k6` | True |
| `timeway_seat_team_yearly` | `SAR` | `SAR` | `26900` | — | True |
| `camv_host_pro_monthly` | `AED_USD` | `USD` | `1500` | `price_1UZaOKEzST5QKVl2iW2crUia` | True |
| `camv_host_pro_monthly` | `SAR` | `SAR` | `5900` | — | True |
| `camv_host_pro_yearly` | `AED_USD` | `USD` | `15000` | `price_1UZaOKEzST5QKVl2bigGhnZf` | True |
| `camv_host_pro_yearly` | `SAR` | `SAR` | `56900` | — | True |
| `camv_host_team_monthly` | `AED_USD` | `USD` | `900` | `price_1UZaOKEzST5QKVl2hf0Yfm2d` | True |
| `camv_host_team_monthly` | `SAR` | `SAR` | `3900` | — | True |
| `camv_host_team_yearly` | `AED_USD` | `USD` | `9000` | `price_1UZaOLEzST5QKVl2OXxeq3mf` | True |
| `camv_host_team_yearly` | `SAR` | `SAR` | `33900` | — | True |
| `whatsaff_agent_starter_monthly` | `AED_USD` | `USD` | `800` | `price_1UZaOLEzST5QKVl2nv1bVTJ8` | True |
| `whatsaff_agent_starter_monthly` | `SAR` | `SAR` | `3900` | — | True |
| `whatsaff_agent_starter_yearly` | `AED_USD` | `USD` | `8000` | `price_1UZaOMEzST5QKVl2flqLiyFR` | True |
| `whatsaff_agent_starter_yearly` | `SAR` | `SAR` | `30900` | — | True |
| `whatsaff_agent_growth_monthly` | `AED_USD` | `USD` | `700` | `price_1UZaOMEzST5QKVl28cR09Fpt` | True |
| `whatsaff_agent_growth_monthly` | `SAR` | `SAR` | `2900` | — | True |
| `whatsaff_agent_growth_yearly` | `AED_USD` | `USD` | `7000` | `price_1UZaONEzST5QKVl2hqD2S38H` | True |
| `whatsaff_agent_growth_yearly` | `SAR` | `SAR` | `26900` | — | True |
| `whatsaff_agent_business_monthly` | `AED_USD` | `USD` | `600` | `price_1UZaONEzST5QKVl2qAHOQoom` | True |
| `whatsaff_agent_business_monthly` | `SAR` | `SAR` | `2900` | — | True |
| `whatsaff_agent_business_yearly` | `AED_USD` | `USD` | `6000` | `price_1UZaONEzST5QKVl2e5lqqOgz` | True |
| `whatsaff_agent_business_yearly` | `SAR` | `SAR` | `22900` | — | True |
| `whatsaff_number_yearly` | `AED_USD` | `USD` | `15000` | `price_1UZaOOEzST5QKVl2z59FId1Q` | True |
| `whatsaff_number_yearly` | `SAR` | `SAR` | `56900` | — | True |

## Meters

Stripe Billing Meters (rule: `event_name` = the lookup_key of the one Price it feeds; a meter that feeds several tier Prices of one unit, or none yet, is named for its unit). Passport `POST /v1/usage` (WC-PE-14) sends `billing/meter_events` with `event_name` from this table, `payload.stripe_customer_id`, `payload.value` and `identifier` = the usage line's idempotency identifier. `spenai_conversation_overage` receives only the units beyond the plan's included quota (Passport computes the overage; the Price has no free tier because quotas differ per plan). CC-40 asserts each listed Price's `recurring.meter` equals the Meter ID here.

| event_name | Stripe Meter ID | display_name | aggregation | customer key | value key | prices |
|---|---|---|---|---|---|---|
| `spenai_meta_message_fee` | `mtr_61VZT4ErxLwZpjHbN41EzST5QKVl204O` | Meta message fees (pass-through at cost) | `sum` | `stripe_customer_id` | `value` | `spenai_meta_message_fee` |
| `spenai_conversation_overage` | `mtr_61VZT4FVk6xKMXAis41EzST5QKVl2AUq` | Conversation overage | `sum` | `stripe_customer_id` | `value` | `spenai_conversation_overage` |
| `link_click_overage` | `mtr_61Vb1G5O0U7uzmXvw41EzST5QKVl2BmK` | Link tracked clicks | `sum` | `stripe_customer_id` | `value` | `link_click_overage` |
| `camv_embed_participant_minute` | `mtr_61Vb1G5oR5DMpbpfC41EzST5QKVl2NX6` | Camv embed participant-minutes | `sum` | `stripe_customer_id` | `value` | — |
| `camv_recording_minute` | `mtr_61Vb1G6HvFLPzq2mH41EzST5QKVl2Gv2` | Camv recording minutes | `sum` | `stripe_customer_id` | `value` | — |
| `callya_minutes` | `mtr_61Vb1G6PLKHLUJoXk41EzST5QKVl2PfU` | Callya call minutes | `sum` | `stripe_customer_id` | `value` | `callya_minute_overage_pro`, `callya_minute_overage_business`, `callya_payg_minute` |
| `whatsaff_messages` | `mtr_61Vb1G6yUw2QOMuwf41EzST5QKVl2ODo` | Whatsaff messages | `sum` | `stripe_customer_id` | `value` | — |
| `timeway_api_managed_user` | `mtr_61VbjRP8Jq2P8UtcH41EzST5QKVl2AqW` | Timeway API managed users | `last` | `stripe_customer_id` | `value` | `timeway_api_managed_user` |
| `timeway_api_booking` | `mtr_61VbjRPgDpE44SCR641EzST5QKVl2Coy` | Timeway API bookings | `sum` | `stripe_customer_id` | `value` | — |
| `camv_stt_minute` | `mtr_61VbjyrnkpGsKI0qU41EzST5QKVl2EAC` | Camv STT unmuted participant-minutes | `sum` | `stripe_customer_id` | `value` | `camv_stt_minute` |
| `camv_storage_gb_month` | `mtr_61VbjyrwSkZGFB9PL41EzST5QKVl2Eca` | Camv recording storage (milli-GB-months) | `sum` | `stripe_customer_id` | `value` | `camv_storage_gb_month` |
| `timeway_paid_booking_volume` | `mtr_61Vbvj69bbi6i9Yfr41EzST5QKVl2FEO` | Timeway paid booking volume (micro-USD) | `sum` | `stripe_customer_id` | `value` | — |
| `timeway_whatsapp_reminder_overage` | `mtr_61VfZPRmNpTZT3JHM41EzST5QKVl2SVc` | Timeway WhatsApp reminders beyond the plan allowance | `sum` | `stripe_customer_id` | `value` | `timeway_whatsapp_reminder_overage` |
| `rscrm_whatsapp_ue_overage` | `mtr_61VhzOuu4NtClBa2U41EzST5QKVl2Evo` | RS CRM WhatsApp utility-equivalents beyond the office allowance | `sum` | `stripe_customer_id` | `value` | `rscrm_whatsapp_ue_overage` |

**2026-10-15 WC-PE-14a (kanban `t_9f6a9cc1`, WC-31 WC-PE-14 step 1):** the six usage meters are conversation (`spenai_conversation_overage`, WC-SP-3b), click, participant-minute, recording-minute, Callya minutes and Whatsaff messages; `spenai_meta_message_fee` stays as the seventh (pass-through). Stripe cannot change `recurring.meter` on an existing Price, so the four Callya and two Camv metered Prices are **re-pointed**: one new Price each with the same `unit_amount`, interval, `tax_behavior=inclusive` and `active` flag, `transfer_lookup_key=true` (lookup keys unchanged, CC-40 stays green), the old Price archived (`active=false`, never deleted); every one had 0 subscriptions (live read 2026-10-15). `link_click_overage` and `whatsaff_messages` get their meter only: Link has no Product/Prices yet (CM-T9d) and Whatsaff's CM.6b table is not created yet (CM-T10); those cards attach their Prices to these meters. Usage arrives at `POST /v1/usage` from the product that owns the meter (Link has no ProductCode yet, so its meter answers 422 `meter_not_routable` until it does). `identifier = orgId:PRODUCT:YYYY-MM:seq`, sent as both the meter-event identifier and the Idempotency-Key, so a re-sent line counts once (CC-95 clause 2). Writes go through `scripts/reconcile-prices-apply.mjs --card t_9f6a9cc1`. Applied live 2026-10-17 after Gosi's audit of the 17-line plan (review 5559641189): 5 meters created, 6 Prices re-pointed, 6 old Prices archived, read-back PASS; manifest `docs/billing/manifests/2026-10-17-wc-pe-14a-live-apply.json`. `timestamp` on `POST /v1/usage` is required (the caller's time, re-sent as-is), so an identical retry replays.

**2026-10-20 WC-PE-14x (kanban `t_c440f1ba`, WC-9 WC-TW-13 step 3, G6 on `t_d7f6512d`):** `timeway_paid_booking_volume` is the base of the Timeway platform fee (paid bookings collected on the org's own gateway). Meter only, no Price: the fee percentage is R3-25 (pending; R3-17 default 1%), and its Price is added by a CM card, never invented here (D-R40). Timeway sends `value` = booking amount in **minor units of the booking currency** plus `currency` (ISO 4217); Passport converts to integer **micro-USD** before Stripe (one meter for every currency, same unit as `spenai_meta_message_fee`), so 1% = `unit_amount_decimal 0.0001` cents per unit. Rates: fixed central-bank USD pegs in `src/usage/usage-meters.ts` `USAGE_FX` (USD, AED 3.6725, SAR 3.75, QAR 3.64, BHD 0.376, OMR 0.3845, JOD 0.709); a floating currency uses the `referenceRate` of its Passport `price_books` row (the retired EGP book row is kept for this FX only, R-129/R-130 `t_124c2a31`: it converts a reported amount and prices nothing); any other code (e.g. KWD, basket-pegged) is 422 `USAGE_CURRENCY_UNSUPPORTED`, so the Timeway outbox keeps the line until a card adds the rate. A refund is the **negative correction** of the same amount on the same meter (Stripe sums negatives and floors a negative cycle at 0); this meter alone accepts `value < 0` (every other meter answers 400 `USAGE_NEGATIVE_VALUE`) and requires `currency` (other meters refuse it). The charge and its refund convert at the same rate with symmetric rounding, so they net to exactly 0. Identifier `orgId:TIMEWAY:YYYY-MM:<seq>`, seq = Payment.id x 2 (+1 for the refund), from Timeway `platformFee.ts`. Timeway's `TW_PLATFORM_FEE_USAGE_ENABLED` stays false until this Meter is created live and CM carries the fee Price. Applied live 2026-10-20T07:47:35Z (kanban `t_50e176e0`) after Gosi's audit of the 1-line plan (review 5582136032, `t_08479ecf`); the live dry-run re-run just before the apply equalled `2026-10-20-wc-pe-14x-dry-run.json` line for line: 1 Meter created, 0 Prices, 0 archived, read-back PASS; manifest `docs/billing/manifests/2026-10-20-wc-pe-14x-live-apply.json`. Live Stripe = this map at **50 lookup keys + 12 Meters**. `TW_PLATFORM_FEE_USAGE_ENABLED` stays false (the fee Price is still pending R3-25 / CM).

**2026-10-30 WC-TW-10c (kanban `t_cc4eeaf1`, WC-9 WC-TW-10 step 3, INT-8, CM.3):** `timeway_whatsapp_reminder_overage` counts Timeway WhatsApp reminders past the per-org/month allowance in Bible PART CM.3 TIMEWAY (Teams 200/mo, Business 1,000/mo; Free and Pro send none). Timeway owns the count and sends one line (`value` 1, `ref` `wr:<bookingUid>-<windowMin>` on a `YYYY-MM` period, Idempotency-Key booking uid + Whatsaff message id) only for reminders past the allowance; reminders inside it never reach Passport. Meter only, no Price in this change: the CM.3 overage Price ("then $0.02 each", tax inclusive) is a separate catalog card through reconcile-prices-apply.mjs, so until it lands the lines are recorded and itemised and bill nothing (precedent `timeway_api_booking`, D-R40).

**2026-10-30 WC-TW-10d (kanban `t_fe9d88d2`, WC-TW-10 step 4, CM.3 / CM-5, INT-8):** the CM.3 TIMEWAY Confirmations row prices the overage: Teams "WhatsApp confirmations/reminders (via Whatsaff; 200/mo included, then $0.02 each)", Business "+ WhatsApp 1,000/mo included" (same overage rate, inherited). So `timeway_whatsapp_reminder_overage` gets one metered Price at **2 cents** per reminder past the allowance, `tax_behavior=inclusive` (D-R60), monthly, on Product `prod_VIp3ckhNLXRgCW`, bound to the Meter of the same name (event_name = lookup_key; the allowance never reaches Stripe, Timeway sends only the excess, so the Price has no free tier). No SAR row until CM prices it per book (D-R40). Writes go through `scripts/reconcile-prices-apply.mjs --card t_fe9d88d2`; live dry-run 2026-10-30T08:29:56Z = 2 writes (1 Meter + 1 Price, 0 archived, 0 existing objects touched), manifest `docs/billing/manifests/2026-10-30-wc-tw-10d-dry-run.json`. **Applied live 2026-10-30T08:46:20Z** after Gosi's audit of the 2-line plan (kanban `t_e239c6b3`, review 5709941497): dry-run re-run first (plan identical to the audited manifest), then `--apply --confirm-live`: Meter `mtr_61VfZPRmNpTZT3JHM41EzST5QKVl2SVc` and Price `price_1UWBS5EzST5QKVl2Tgc4WYkR` (lookup key `timeway_whatsapp_reminder_overage`, 2 cents, metered on that Meter, inclusive) created on `prod_VIp3ckhNLXRgCW`, 0 archived, read-back PASS, exit 0; manifest `docs/billing/manifests/2026-10-30-wc-tw-10d-live-apply.json`. Plan row + AED_USD `plan_prices` row: migration `20261030090000_wc_tw_10d_whatsapp_overage_plan_row` (planCode `whatsapp_reminder_overage`). Live Stripe = this map at **71 lookup keys + 13 Meters**. Timeway keeps `TW_WA_METERING_ENABLED=false` until this merges and deploys.

**2026-11-05 WC-RS-7f-2 (kanban `t_0417ff16`, WC-24 / CM-13 / Q-9, R-82):** `rscrm_whatsapp_ue_overage` counts RS CRM WhatsApp utility-equivalents past the per-office monthly allowance (R-82: Starter 200, Pro 1,000, Business 4,000 per office; a marketing message counts as 4). rsdeals-re (`packages/rsdeals-re/src/wa_allowance.js` `passportUsageLine()`) owns the count and sends one line per org and month with `value` = utility-equivalents over the allowance, `ref` `wa:YYYY-MM` on a `YYYY-MM` period, identifier `orgId:RS_CRM:YYYY-MM:wa:YYYY-MM`, Idempotency-Key `rscrm-wa-overage:<orgId>:<period>`; usage inside the allowance never reaches Passport. Until this row existed Passport answered 422 `meter_not_routable`. Meter only, no Price in this change (WC-TW-10c precedent): the overage Price (R-95 / CM.5b, $0.02 per utility-equivalent, tax inclusive) is a separate catalog card through reconcile-prices-apply.mjs after the CM row lands, so until then the lines are recorded and itemised and bill nothing (D-R40). The Meter is created only through `scripts/reconcile-prices-apply.mjs --card t_0417ff16` (dry-run manifest, Gosi audit, then `--apply --confirm-live`); the Meter ID cell reads `NOT YET CREATED` until that apply fills it. Live dry-run (GET only) 2026-11-05T19:30:14Z = 1 write (1 Meter create, 0 Prices, 0 archived, 0 existing objects touched), manifest `docs/billing/manifests/2026-11-05-wc-rs-7f-2-dry-run.json`. After Gosi's audit (review 5791004106, card t_e8ae12c7) the dry-run was re-run 2026-11-06T00:55:36Z (same 1-line plan) and applied 2026-11-06T00:55:47Z: Meter `mtr_61VhzOuu4NtClBa2U41EzST5QKVl2Evo` created, read-back PASS, nothing archived, manifest `docs/billing/manifests/2026-11-06-wc-rs-7f-2-live-apply.json`.

## Coupons / Promotion codes (FOUNDING20, CM.0-10)

20% off, 12 months repeating, max 100 redemptions per product, expires 2026-12-31. Not created for Callya (inactive/Phase 3) or Whatsaff (CM.6b proposed).

| productCode | Coupon ID | Promotion code |
|---|---|---|
| TIMEWAY | `8O5kcepa` | `FOUNDING20-TIMEWAY` (`promo_1UIDQTEzST5QKVl253fI6Pxl`) |
| CAMV | `Oy46gLJC` | `FOUNDING20-CAMV` (`promo_1UIDQUEzST5QKVl2jS1McJOy`) |
| SPENAI | `VkbmL4rz` | `FOUNDING20-SPENAI` (`promo_1UIDQWEzST5QKVl2iGL8yBga`) |
| RS_CRM | `Xbhjt9RU` | `FOUNDING20-RSCRM` (`promo_1UIDQXEzST5QKVl2dbWqK8hy`) |
| LINK | `xyl5GGEy` | `FOUNDING20-LIGY` (`promo_1UYChXEzST5QKVl2syxgaRWW`) |

## Webhook

One account-level endpoint, subscribed on all 5 product keys (they resolve to the same account so Stripe returns the same endpoint ID each time):

- URL: `https://p.spenai.net/billing/webhook`
- Endpoint ID: `we_1UIDQmEzST5QKVl2jO3gYykf`
- Events: `checkout.session.completed`, `customer.subscription.created|updated|deleted|trial_will_end`, `invoice.paid|payment_failed|upcoming`, `charge.refunded`, `customer.updated`
- Signature-verified; idempotent by event id (existing Passport implementation, unchanged)

## Tax

Stripe Tax is **live (CM-T11 done 2026-09-24)**: the account has an active UAE registration, head office in Dubai, TRN 100460677600003, and defaults of `inclusive` + `txcd_10103001`. All 5 Products carry `tax_code=txcd_10103001`. All 42 lookup-keyed Prices are `tax_behavior: inclusive` (Ahmed's decision: UAE VAT is inside the list price). Passport `createCheckoutSession` sets `automatic_tax.enabled=true` + `billing_address_collection=required` (passport#12).

## Customer Portal

| productCode | Portal Configuration ID | Scope |
|---|---|---|
| SPENAI | `bpc_1UIelxEzST5QKVl2YVLrntVz` | cancel (at period end) · card update · invoice history · profile update |
| WHATSAFF | `bpc_1UIelyEzST5QKVl2gIgyuxof` | cancel (at period end) · card update · invoice history · profile update |
| CAMV | `bpc_1UIDRZEzST5QKVl2nq8GQqi8` | cancel (at period end) · card update · invoice history · profile update |
| RS_CRM | `bpc_1UIDRZEzST5QKVl2RY2cQu58` | cancel (at period end) · card update · invoice history · profile update |
| TIMEWAY | `bpc_1UIDRaEzST5QKVl21jnq8ySR` | cancel (at period end) · card update · invoice history · profile update |
| CALLYA | `bpc_1UIDRbEzST5QKVl25PuVNlEC` | cancel (at period end) · card update · invoice history · profile update |
| LINK | `bpc_1UYChXEzST5QKVl23wL24NAS` | cancel (at period end) · card update · invoice history · profile update |

> **Account default (not product-scoped):** `bpc_1UIDRYEzST5QKVl2CMrpmWNA` — `is_default: true`, headline "Billing", `metadata: {}`. It is deliberately product-agnostic per D-R44-1 shared-account hygiene; **do not map any productCode to it.** Verified live 2026-09-23T03:2xZ: 7 configurations total = this neutral default + the 6 product configs above, each `is_default: false` with `metadata.productCode` set.

## R-105 retirements and supersessions (applied 2026-11-07, t_5e72bc4c)

R-105 (CM.3–CM.7, #632) replaced the catalog below. Until the apply card (`reconcile-prices-apply.mjs`, Simon, create-only) runs, the Stripe Prices and Plan rows in this table are still live and still carry their old amounts; `## Prices` above states the R-105 target, with `NOT YET CREATED` where the new Price does not exist. CC-40, the plan-seed spec and `reconcile-prices.mjs` exempt exactly the keys listed here (P1/P2/P4 and the live amount comparison) and nothing else; the apply card deletes this section when it fills the new Price ids and archives the old Prices (never deletes; the two live subscriptions on the $29 Spenai Price are not touched).

| lookup_key | live Price id | old amount | disposition |
|---|---|---|---|
| `timeway_teams_monthly` | `price_1UIDP8EzST5QKVl2x5uhHBSh` | `1100` | archive (extra / retired by R-105) |
| `timeway_teams_yearly` | `price_1UIDP9EzST5QKVl2Yw16puGg` | `11000` | archive (extra / retired by R-105) |
| `timeway_business_monthly` | `price_1UIDP9EzST5QKVl2XmOCMOjN` | `1900` | archive (extra / retired by R-105) |
| `timeway_business_yearly` | `price_1UIDPAEzST5QKVl2v55BGYG3` | `19000` | archive (extra / retired by R-105) |
| `camv_business_monthly` | `price_1UIDPDEzST5QKVl23VAuFQ2M` | `1200` | archive (extra / retired by R-105) |
| `camv_business_yearly` | `price_1UIDPDEzST5QKVl2KPRgzZwa` | `12000` | archive (extra / retired by R-105) |
| `camv_embed_base_monthly` | `price_1UIDPVEzST5QKVl26C9F1Lcd` | `2900` | archive (extra / retired by R-105) |
| `camv_embed_participant_minute` | `price_1URdIoEzST5QKVl2AstKZmFM` | `0.2 (decimal)` | archive (extra / retired by R-105) |
| `camv_recording_minute` | `price_1URdIpEzST5QKVl2S4GK2VlQ` | `1` | archive (extra / retired by R-105) |
| `spenai_rr_meeting_starter` | `price_1UIxkoEzST5QKVl2FMuY5ohD` | `5500` | archive (extra / retired by R-105) |
| `spenai_rr_meeting_growth` | `price_1UIxkoEzST5QKVl2Nj3azVUb` | `4000` | archive (extra / retired by R-105) |
| `spenai_rr_meeting_scale` | `price_1UIxkpEzST5QKVl2uOXzKAPa` | `2500` | archive (extra / retired by R-105) |
| `whatsaff_pro_monthly` | `price_1UU3C1EzST5QKVl2DNLMnGZC` | `4900` | archive (extra / retired by R-105) |
| `whatsaff_pro_yearly` | `price_1UU3C1EzST5QKVl29aTF3hFV` | `49000` | archive (extra / retired by R-105) |
| `link_starter_monthly` | `price_1UYChUEzST5QKVl2Aus8NlUY` | `600` | archive (extra / retired by R-105) |
| `link_starter_yearly` | `price_1UYChUEzST5QKVl23J5BAYIr` | `6000` | archive (extra / retired by R-105) |
| `callya_starter_monthly` | `price_1UIDQ4EzST5QKVl2BhWQ0Ft4` | `3900` | archive (extra / retired by R-105) |
| `callya_starter_yearly` | `price_1UIDQ5EzST5QKVl2BkHVHEyt` | `39000` | archive (extra / retired by R-105) |
| `callya_growth_monthly` | `price_1UIDQ6EzST5QKVl27L4o7Qp2` | `14900` | archive (extra / retired by R-105) |
| `callya_growth_yearly` | `price_1UIxl0EzST5QKVl218HtgrES` | `149000` | archive (extra / retired by R-105) |
| `callya_scale_monthly` | `price_1UIDQ6EzST5QKVl2gQTmCSJr` | `44900` | archive (extra / retired by R-105) |
| `callya_scale_yearly` | `price_1UIxl1EzST5QKVl2vRXQtgk0` | `449000` | archive (extra / retired by R-105) |
| `callya_minute_overage_starter` | `price_1URdImEzST5QKVl2lWzBvag3` | `9` | archive (extra / retired by R-105) |
| `callya_minute_overage_growth` | `price_1URdIlEzST5QKVl2xtKbd8MQ` | `8` | archive (extra / retired by R-105) |
| `callya_minute_overage_scale` | `price_1URdIlEzST5QKVl2jzHmblgT` | `7` | archive (extra / retired by R-105) |
| `callya_number_monthly` | `price_1UIDQ9EzST5QKVl22RlSrgvm` | `300` | superseded: new Price at the amount in ## Prices |
| `callya_payg_minute` | `price_1URdInEzST5QKVl2RaPaDlP1` | `9` | superseded: new Price at the amount in ## Prices |
| `camv_pro_monthly` | `price_1UIDPBEzST5QKVl2jTYieA0g` | `800` | superseded: new Price at the amount in ## Prices |
| `camv_pro_yearly` | `price_1UIDPCEzST5QKVl2usiz7gEO` | `8000` | superseded: new Price at the amount in ## Prices |
| `spenai_conversation_overage` | `price_1UQ56tEzST5QKVl2I4hXpjiL` | `35` | superseded: new Price at the amount in ## Prices |
| `spenai_conversation_overage` | `price_1UZ5HzEzST5QKVl2GhVItgYt` | `10` | superseded by R-112 ($0.15): archived 2026-11-08T19:08:28Z (active=false, lookup_key moved to the new Price), never deleted |
| `timeway_pro_monthly` | `price_1UIDP6EzST5QKVl2cuTF5mHT` | `700` | superseded: new Price at the amount in ## Prices |
| `timeway_pro_yearly` | `price_1UIDP7EzST5QKVl2vd7lIfX3` | `7000` | superseded: new Price at the amount in ## Prices |
| `whatsaff_starter_monthly` | `price_1UU3C0EzST5QKVl2998Vsv6s` | `1900` | superseded: new Price at the amount in ## Prices |
| `whatsaff_starter_yearly` | `price_1UU3C0EzST5QKVl2XHJtnPE0` | `19000` | superseded: new Price at the amount in ## Prices |
| `whatsaff_business_monthly` | `price_1UU3C2EzST5QKVl2sTjwe79X` | `12900` | superseded: new Price at the amount in ## Prices |
| `whatsaff_business_yearly` | `price_1UU3C2EzST5QKVl2mMWOfN2a` | `129000` | superseded: new Price at the amount in ## Prices |
| `whatsaff_number_monthly` | `price_1UU3C3EzST5QKVl2PBLdMJmR` | `1200` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_starter_monthly` | `price_1UVOaIEzST5QKVl2SyCYrBwX` | `4000` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_starter_yearly` | `price_1UVOaJEzST5QKVl2YrOm055r` | `43200` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_pro_monthly` | `price_1UVOaJEzST5QKVl2qcCetZLh` | `14000` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_pro_yearly` | `price_1UVOaJEzST5QKVl2BNGfAui7` | `151200` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_business_monthly` | `price_1UVOaKEzST5QKVl2jCm50tXg` | `44000` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_business_yearly` | `price_1UVOaKEzST5QKVl2UMNYyg11` | `475200` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_seat_starter_monthly` | `price_1UVOaKEzST5QKVl2BmrwaO1v` | `800` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_seat_starter_yearly` | `price_1UVOaKEzST5QKVl2hchq3i3h` | `8640` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_seat_pro_monthly` | `price_1UVOaLEzST5QKVl2dUTKMKxR` | `1400` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_seat_pro_yearly` | `price_1UVOaLEzST5QKVl2cr1x6W20` | `15120` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_seat_business_monthly` | `price_1UVOaLEzST5QKVl2T0Hh9ywo` | `2200` | superseded: new Price at the amount in ## Prices |
| `rscrm_office_seat_business_yearly` | `price_1UVOaLEzST5QKVl2EP61s9dk` | `23760` | superseded: new Price at the amount in ## Prices |
| `link_pro_monthly` | `price_1UYChVEzST5QKVl2lOgFrnl3` | `1500` | superseded: new Price at the amount in ## Prices |
| `link_pro_yearly` | `price_1UYChVEzST5QKVl2t7nG6UGA` | `15000` | superseded: new Price at the amount in ## Prices |
| `link_business_monthly` | `price_1UYChVEzST5QKVl2Swrcu8fq` | `3900` | superseded: new Price at the amount in ## Prices |
| `link_business_yearly` | `price_1UYChWEzST5QKVl2OPk6CtKs` | `39000` | superseded: new Price at the amount in ## Prices |
| `whatsaff_agent_monthly` | `price_1UU3C2EzST5QKVl2N8miT5AF` | `600` | archive (replaced by the per-tier `whatsaff_agent_<tier>_*` Prices, R-109 follow-up) |

## Known gaps — flagged for Ahmed, not silently worked around

1. **Portal in-portal plan switching is NOT enabled.** Each product was modeled as one Stripe Product with multiple tier Prices (Pro/Teams/Business etc. sharing one Product, differing by `lookup_key`). Stripe's Portal `subscription_update` feature requires each Product's prices to have unique billing intervals for that switcher, and rejected the multi-tier config outright. Two fixes, need your call: (a) split each tier into its own Stripe Product (more Stripe objects, portal-native switching works), or (b) keep current modeling and build in-app upgrade/downgrade via the API instead of Portal's built-in switcher. Cancel/card-update/invoices/profile-update all work today regardless.
2. **`automatic_tax: enabled` on Checkout Sessions** is a per-session parameter set by whichever product calls `createCheckoutSession` — Stripe Tax being enabled on the account doesn't turn this on automatically. Passport's `stripe.service.ts` needs this added to the Checkout Session creation call (currently not present) before Stripe Tax actually applies at checkout.
2b. ~~`tax_behavior` on live Prices~~ **Done 2026-09-24:** all 42 are `inclusive`, per Ahmed. Stripe won't allow a change once set.
3. Callya Products/Prices created **inactive** per CM.6 (Phase 3 waitlist) — cannot be used in Checkout until flipped active.
4. Whatsaff's existing Stripe catalog has apparent duplicate Products/Prices (near-identical objects recreated every few minutes, e.g. multiple 'Starter'/'Growth'/'Enterprise' Products with matching `plan_id` metadata) — looks like a sync-job bug on the Whatsaff side, unrelated to CM-T9. Flagging separately, not fixed here (CM.6b says mapped only, nothing new).
