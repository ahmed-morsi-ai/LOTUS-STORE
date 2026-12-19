# Supabase database setup

## Apply the schema

Apply migrations in filename order to a new Supabase project. For the current
schema, run the migration files in filename order, then run `bootstrap.sql`.
The bootstrap creates only the singleton `site_settings` row with safe feature
defaults; it does not create products, prices, categories, collections, media,
navigation, homepage copy, legal text, users, or sample orders.

The migration expects the standard Supabase `auth` and `storage` schemas and
the built-in `anon`, `authenticated`, and `service_role` database roles. Do not
run it against a database containing conflicting LOTUS tables or types.

The additive `20261219021800_customer_order_ownership.sql` migration is not
applied by the application or build. Apply it only after review and after the
baseline schema; it adds an ownership field and RLS for account order reads,
and does not backfill guest orders by matching customer details. Account order
history for authenticated orders requires this migration to be applied.

The additive `20261219030000_store_cms_ops_enhancements.sql` migration adds
validated WhatsApp/working-hours fields, per-page legal review, configurable
COD fees and free-shipping thresholds, and safe customer/public tracking
timeline fields. It also hardens authenticated order idempotency replay so a
customer cannot claim a guest order or another customer's order. The full
baseline + ownership + enhancement migrations and bootstrap were applied in
order in a local PGlite verification run; hosted Supabase remains unverified.

Set `NEXT_PUBLIC_SITE_URL` to the canonical storefront origin and add the
localized auth callback URLs to Supabase Auth's allowed redirect URLs before
enabling email confirmation or password recovery in a deployed environment.

## Create the first owner

1. Create the intended owner account through Supabase Auth and verify the
   account. Enable MFA for administrator accounts.
2. Obtain that account's UUID from the Supabase Auth user list.
3. As the project database administrator, insert that verified UUID into
   `public.user_roles` with role `owner` using the Supabase SQL Editor.
   Do not grant roles from a client or allow users to self-assign roles.
4. After the first owner exists, use the audited `assign_admin_role` RPC for
   subsequent role changes. The database prevents removing the last owner.

No initial admin account is seeded by migration or bootstrap.

## Storage and media

The migration creates the public-read `lotus-storefront-media` bucket with a
10 MiB limit and JPEG, PNG, WebP, and AVIF MIME allow-list. Public-read applies
to object delivery; listing and writes require an authenticated
`owner` or `catalog_manager`. Storage update/delete policies reject objects
that still have a `media_assets` record. Foreign keys from active catalog/CMS
records use `ON DELETE RESTRICT`; remove references and the asset metadata
before deleting the stored object.

Validate actual file bytes, detected MIME type, dimensions, and size in the
server upload boundary as well as relying on Storage limits and database
metadata constraints. Do not store private documents in this public bucket.

## Authorization and checkout

All application tables have RLS enabled, and public read access is limited to
published customer-facing content. Admin table policies use the roles
`owner`, `catalog_manager`, `fulfillment_operator`, and `support`. Order state,
stock changes, product purchase controls, fragrance compliance, and role
changes use narrowly granted database functions rather than direct client
table writes.

`create_order` is executable only by `service_role`; it locks requested stock
rows in variant-id order, verifies published/purchasable products, recalculates
prices, configured shipping and discounts in integer EGP piasters, reserves
stock, saves immutable item snapshots, and enforces the idempotency key in one
transaction. The server must validate the request with Zod and must never send
the service-role key to a browser. The configured COD fee is snapshotted on the
order, included in total reconciliation, and added to the total; a non-null
free-shipping threshold waives the configured zone fee when the pre-discount
item subtotal reaches that threshold. The default fee (`0`) and threshold
(`NULL`) preserve baseline checkout math.

Order tracking is available through `track_order`, which requires the order
number and normalized matching phone and returns only status fields, safe
carrier/tracking references, shipment timestamps, and a status/timestamp
timeline. A phone mismatch and an unknown order both return no rows. Signed-in
customers can obtain the same safe timeline only for their own order through
`get_customer_order_timeline`; internal status reasons and actor IDs are never
returned. Baseline `orders`/`order_items` and shipment/history SELECT grants
are authenticated-only and remain constrained by RLS. Webhook event storage
has a unique provider event ID and idempotency key; provider verification and
payment mutation remain later-phase implementation work.

## Fragrance sales gate

Fragrance products default to not purchasable and pending compliance.
`record_fragrance_compliance` is owner-only and requires explicit confirmation
and a non-empty reference to approve a fragrance; it records the reference in
`audit_logs`. `set_fragrance_sales_enabled` is also owner-only, requires an
explicit confirmation/reference, records the reference in `audit_logs`, and
requires at least one approved, purchasable fragrance. The order RPC checks
both per-product approval/purchasability and the global setting.

The application server must also honor `HARD_LOCK_FRAGRANCE_SALES=true` before
calling any checkout operation. The environment kill switch is intentionally
not represented as a database value. Never enable fragrance sales until the
applicable Egyptian regulatory and labeling requirements have been verified.

## Safe content

CMS content is stored as typed block rows, not executable HTML. Database
constraints reject nested `html` keys and unsafe `javascript:`, `data:`, and
`vbscript:` URL prefixes on supported link fields. Application writes must
still use Zod schemas and the renderer must use safe React elements and a
strict URL allow-list.

## Homepage block payloads

The storefront renderer validates published block payloads with Zod before
rendering them as React elements. Keep localized content in the database; do
not store HTML or add admin-authored markup rendering.

| Block type | `content` shape | Related column |
|---|---|---|
| `heading` | `text_ar`, `text_en`, optional `level` (`2` or `3`) | — |
| `text` | `text_ar`, `text_en` | — |
| `image` | Empty object | `media_asset_id` |
| `cta` | `label_ar`, `label_en`, `href` | — |
| `product_grid` | Optional `limit` (`1`–`12`) | At most one of `product_id` or `collection_id`; no reference renders an empty grid |
| `spacer` | Optional `size` (`small`, `medium`, or `large`) | — |

CMS links are rendered only for same-site paths or HTTP(S) URLs. Product grids
use published products and collections, active variant prices in integer
piasters, and referenced public media. Prices are omitted when `show_prices`
is disabled or a product is not purchasable; displayed variant starting prices
are labeled accordingly. The current storefront performs dynamic database
reads without persistent Next.js caching, so published changes appear on the
next request. Tagged cache invalidation will be introduced with admin writes.

## Phase 5 catalog and content

The public catalog uses `storefront_products`, which exposes published product
fields and a computed `can_purchase` value. That value combines
`product_sales_controls.is_purchasable`, fragrance compliance approval, and
`site_settings.fragrance_sales_enabled`; the server additionally honors
`HARD_LOCK_FRAGRANCE_SALES=true`. Public catalog queries do not read
`inventory_costs` or compliance references.

`product_details` is a strict, localized object discriminated by `kind`
(`fashion` or `fragrance`). Fashion measurement groups use
`measurements_cm: [{ "size": "...", "measurements": [{ "label_ar": "...",
"label_en": "...", "value_cm": 0 }] }]`; the renderer shows only groups whose
size matches an active product variant. Fragrance volume is not part of
`product_details`: `product_variants.volume_ml` is the sole source. Optional
fields are validated independently on reads and malformed optional values are
omitted. Empty detail groups are not rendered. Model information is omitted
until the data contract provides an explicit verification signal.

When fragrance sales are locked, product pages show preview and waitlist states
instead of purchase controls. The bilingual waitlist action validates email,
locale, and explicit consent with Zod, then invokes `join_waitlist`; it does not
write directly to the subscriber table. The RPC normalizes email and safely
ignores duplicate addresses.

Published CMS pages use the same validated structured blocks as homepage
sections. Published FAQ items are loaded from `faq_items` and rendered as
native keyboard-accessible disclosure elements. Both page and FAQ routes have
bilingual empty behavior; no legal or FAQ copy is fabricated in application
code.
