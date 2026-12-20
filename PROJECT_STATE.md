# LOTUS Project State

**Last updated:** 2026-12-19  
**Current stage:** Phase 8C.5 — Admin AI Product Studio
**Implementation status:** Phases 1, 2A/2B, 4, 2C, 3, 5, 6, 7, 8A, 8B, 8C, and the Phase 8C.5 local implementation are present. The three committed migrations and `bootstrap.sql` pass local PGlite verification. Per operator report, hosted Supabase project `klmgemzipybjcjpbhssk` is linked, all three migrations and `bootstrap.sql` are applied, and the active owner role and Phase 8A/8B runtime have been verified. Hosted Phase 8C product smoke testing and live AI provider testing remain pending; Phases 8D–8E have not started.

## Confirmed facts

- The project root is `C:\Users\morsi\Desktop\LOTUS`.
- Before Phase 1 implementation, the root contained `.github/` and `docs/`; the supplied `docs/ui-references/` folder contains visual reference images.
- `.github/copilot-instructions.md` and `docs/LOTUS_Master_Reference.md` are the governing project references.
- Node.js is `v24.21.0`, npm is `11.19.0`, and Git is `2.55.0.windows.3`.
- At the initial environment audit, the root was not a Git repository and had no `package.json`, Next.js configuration, TypeScript configuration, or Tailwind configuration. Git was initialized on `main` during Phase 1.
- LOTUS is an Egyptian contemporary fashion and fragrance brand targeting Egypt, with EGP prices stored authoritatively as integer piasters.
- The target is a custom-built modular monolith: Next.js App Router, React, strict TypeScript, Tailwind CSS, Supabase PostgreSQL/Auth/Storage/RLS, Zod, Vitest, and Playwright.
- Arabic and English are required. Arabic uses RTL and English uses LTR.
- Locale-prefixed `/ar` and `/en` routes are implemented; `/` redirects to `/ar`.
- Products, prices, discounts, stock, categories, collections, images, navigation, hero content, policies, contact information, and other customer-facing content must be managed through `/admin` and the built-in CMS. No production demo catalog or invented customer-facing claims are permitted.
- The storefront must render graceful bilingual empty/opening-soon states until real content is published.
- The storefront shell reads published brand settings/logo, announcements, primary/footer navigation, contact details, and social links from Supabase. The homepage renderer reads published sections and typed content blocks, with no persistent Next.js data cache.
- Homepage content is rendered as safe React text, links, images, and product cards after Zod validation; no CMS-authored HTML is rendered.
- Fragrance purchasing must remain disabled until applicable compliance is confirmed; no product may bypass the required product, site-setting, and optional environment kill-switch gates.
- Real pricing, inventory, order totals, and shipping calculations must be server-authoritative. Authorization must be enforced server-side and through PostgreSQL RLS.

## Assumptions for the proposal

- Exact stable package versions recorded below were rechecked before Phase 1 installation; recheck them before future upgrades.
- The initial `/` behavior is set to redirect to `/ar`; whether a visitor's preferred locale should be remembered remains undecided.
- Use `next-intl` for locale-aware routing and message dictionaries; do not duplicate translations in components.
- Use the Next.js App Router with Server Components by default and narrowly scoped Client Components.
- Use free tiers only for development/MVP where their current terms and limits allow. Do not treat free tiers as approved production plans.
- Use server actions for protected admin writes where appropriate, with authorization and input validation on every trust boundary.

## Open unknowns and decisions to validate

- The Phase 4 schema and empty bootstrap pass local PGlite validation with mocked Supabase auth/storage schemas and roles. Hosted Supabase project `klmgemzipybjcjpbhssk` is reported linked with all three migrations and `bootstrap.sql` applied and an active owner role; hosted PostgreSQL/RLS/Auth/Storage behavior still requires live verification.
- The initial `/` behavior is set to redirect to `/ar`; whether a visitor's preferred locale should be remembered remains undecided.
- Supabase project region, plan, quotas, backups, storage/egress costs, and production suitability remain undecided.
- The Phase 7 customer-order ownership and operations-enhancement migrations are locally PGlite-verified and reported applied to the hosted project.
- The new operations migration adds nullable CMS-managed working hours and free-shipping threshold, a COD fee defaulting to zero, and page-level legal review flags. Commercial values remain unset until managed through `/admin`.
- The public `track_order` RPC returns only status fields, safe carrier/tracking references, shipment timestamps, and status/timestamp history; it does not return order PII, staff reasons, or actor IDs.
- Hosting provider, commercial plan terms, domain/email, and deployment region remain undecided.
- Actual product assortment, approved prices, suppliers, images, inventory, shipping rates, payment eligibility, and customer-support details remain to be supplied and verified.
- Fragrance manufacturing, EDA requirements, notification/registration, GMP, labeling, and launch readiness require qualified confirmation. Fragrance sales remain locked until then.
- Legal pages and consumer-law details require local legal review before launch; no legal copy is to be fabricated.
- Final design direction, palette, font licensing/quality, and actual product photography need review against real product assets.
- Payment and carrier providers, their merchant eligibility, fees, APIs, and contracts are not yet selected.
- Git was initialized on `main` during Phase 1. Phase commits and Supabase CLI configuration are present; hosted project linkage and schema application are operator-reported.

## Proposed architecture

Build a 100% admin-driven modular monolith. Keep domain rules and server-side use cases in `src/modules/<domain>/`, infrastructure adapters in `src/lib/` and domain infrastructure folders, and presentation in `src/app/` and `src/components/`. PostgreSQL is the source of truth; Supabase Storage holds referenced media. Every CMS mutation is validated, authorized, audited where sensitive, and reflected in the storefront cache.

### Proposed folder structure

```text
.
├── .github/
│   └── copilot-instructions.md
├── docs/
│   ├── LOTUS_Master_Reference.md
│   └── ui-references/
│       └── (existing reference images)
├── src/
│   ├── app/
│   │   ├── [locale]/
│   │   │   ├── layout.tsx
│   │   │   ├── page.tsx
│   │   │   ├── (storefront)/
│   │   │   │   ├── shop/
│   │   │   │   ├── search/
│   │   │   │   ├── categories/
│   │   │   │   ├── collections/
│   │   │   │   ├── products/
│   │   │   │   ├── cart/
│   │   │   │   ├── checkout/
│   │   │   │   ├── orders/
│   │   │   │   └── pages/
│   │   │   └── admin/
│   │   │       ├── layout.tsx
│   │   │       ├── login/
│   │   │       ├── dashboard/
│   │   │       ├── media/
│   │   │       ├── catalog/
│   │   │       ├── content/
│   │   │       ├── orders/
│   │   │       ├── settings/
│   │   │       └── team/
│   │   └── api/
│   ├── components/
│   │   ├── ui/
│   │   ├── storefront/
│   │   └── admin/
│   ├── modules/
│   │   ├── catalog/
│   │   ├── inventory/
│   │   ├── cart/
│   │   ├── checkout/
│   │   ├── orders/
│   │   ├── payments/
│   │   ├── shipments/
│   │   ├── customers/
│   │   ├── analytics/
│   │   ├── cms/
│   │   └── media/
│   ├── lib/
│   │   ├── supabase/
│   │   ├── auth/
│   │   ├── i18n/
│   │   ├── cache/
│   │   └── validation/
│   └── styles/
├── supabase/
│   ├── migrations/
│   └── bootstrap.sql
├── tests/
│   ├── unit/
│   └── e2e/
├── package.json
├── tsconfig.json
└── ...
```

Route groups are organizational only and must not add unintended URL segments. Keep customer-facing data out of hardcoded production UI and seed files.

## Bilingual routing and cache strategy

- Use `/ar/...` and `/en/...` routes with a shared `[locale]` layout. Validate the locale against the supported set and load locale-specific messages centrally.
- Set the document `lang` and `dir` from the active locale (`ar`/`rtl`, `en`/`ltr`). Use logical CSS properties and review each layout in both directions. Never mirror wordmarks or product photography.
- A locale switch should preserve the current route and meaningful query state where possible. The proposed root default is `/ar`; redirect and persistence behavior remains an approval item.
- Public, published CMS/catalog reads receive explicit tags such as `site-settings`, `navigation`, `homepage`, `content-pages`, `collections`, `category:<slug>`, and `product:<slug>`. Tag names are centralized and bounded.
- Admin server actions validate and authorize, commit the database mutation, then call Next.js `updateTag()` for affected tags so the next storefront read sees the write immediately (read-your-own-writes). Revalidate affected paths only where path-specific invalidation adds value.
- For trusted out-of-band updates (for example, a signed webhook), use a protected Route Handler with `revalidateTag(tag, { expire: 0 })` when immediate expiration is required; `revalidateTag(tag, 'max')` is suitable only when stale-while-revalidate is acceptable.
- Do not cache stock counts, cart state/totals, checkout calculations, order tracking responses, or user-specific/admin data. Always calculate authoritative money and availability server-side.
- These exact APIs and the selected caching model must be checked against the installed Next.js version at implementation time.

## Stable package baseline proposed for Node.js 24.21.0

Versions were checked against the npm registry on 2026-12-18. They are a proposed exact baseline, not installed dependencies; re-check at Phase 1 because releases and compatibility can change.

| Package | Proposed version | Why it is included |
|---|---:|---|
| `next` | `16.5.3` | App Router, server rendering, routing, and server-side application boundary; registry engine requirement is Node `>=20.9.0`. |
| `react` | `19.3.1` | UI runtime required by Next.js. |
| `react-dom` | `19.3.1` | React DOM renderer required by Next.js. |
| `typescript` | `6.0.3` | Strict static type checking; below `eslint-config-next`'s `<6.1.0` peer ceiling. |
| `tailwindcss` | `4.3.5` | Utility styling mapped to semantic project tokens. |
| `@tailwindcss/postcss` | `4.3.5` | Tailwind CSS 4 PostCSS integration. |
| `@supabase/ssr` | `0.12.7` | Cookie-aware Supabase clients for server rendering and browser sessions. |
| `@supabase/supabase-js` | `2.120.1` | Typed Supabase/PostgreSQL/Auth/Storage client; Node requirement is `>=22.0.0`, met by Node 24. |
| `zod` | `4.6.7` | Runtime schemas for every external/user/admin/provider trust boundary. |
| `next-intl` | `4.17.4` | Locale-aware App Router navigation and translation messages; peer range includes Next 16 and React 19. |
| `vitest` | `5.1.2` | Fast focused unit/rule tests; Node engine range includes Node 24. |
| `vite` | `8.4.4` | Vitest peer/build infrastructure; engine range includes Node 24. |
| `@playwright/test` | `1.66.1` | Browser-level critical journey tests; Node requirement is `>=20`. |
| `eslint` | `10.17.0` | Static linting; engine range includes Node 24. |
| `eslint-config-next` | `16.5.3` | Next.js-aware lint rules aligned to the selected Next.js version. |
| `@types/node` | `24.19.5` | Node 24 type definitions rather than newer Node-major ambient APIs. |
| `@types/react` | `19.3.4` | React 19 TypeScript definitions. |
| `@types/react-dom` | `19.3.0` | React DOM 19 TypeScript definitions. |

No separate UI kit, ORM, animation framework, icon pack, Redis client, or paid SaaS dependency is proposed. Use browser/native APIs and small local components first; add dependencies only for a demonstrated need. Vitest requires Vite as its peer; Vite is test tooling, not a second application framework.

**Compatibility evidence:** npm registry metadata reported Next 16.5.3 requires Node `>=20.9.0`; Supabase JS 2.120.1 requires Node `>=22.0.0`; Vitest 5.1.2 supports Node `^22.12.0 || ^24.0.0 || >=26.0.0`; Playwright requires Node `>=20`; Next ESLint config accepts ESLint `>=9` and TypeScript `>=4.8.4 <6.1.0`; next-intl peers include Next 16 and React 19. The local Node 24.21.0 meets these declared ranges.

## Free-tier / production cost guardrail

Use local development and provider free tiers only where current provider terms allow. Supabase Free and hosting free plans are not presumed suitable for a live commercial store. Before launch, verify commercial-use eligibility, inactivity/pause behavior, database and storage quotas, egress, backups/PITR, support, region, uptime, build/deployment limits, bandwidth/image optimization, taxes, and any overage pricing. Confirm current Vercel/Supabase plans and payment/carrier fees in writing; do not budget from historical figures.

## Revised build order (requested)

1. **Phase 1:** Next.js + strict TypeScript + Tailwind + bilingual shell + Supabase clients.
2. **Phase 2A/2B:** Design tokens, fonts, and foundational UI primitives.
3. **Phase 4:** Full e-commerce + CMS database schema, Storage, RLS, atomic RPCs, and minimal empty bootstrap (`bootstrap.sql`); no demo products or prices.
4. **Phase 2C:** Admin-driven header, navigation, announcement bar, and footer.
5. **Phase 3:** Database-driven homepage builder renderer with safe empty-store behavior.
6. **Phase 5:** Dynamic catalog (PLP/search/categories/collections/PDPs) and dynamic CMS pages.
7. **Phase 6:** Cart, three-step checkout (COD first), and secure order tracking.
8. **Phase 7:** Legal/trust CMS pages and customer account.
9. **Phase 8A–8E:** Full `/admin` Control Center: auth/KPIs; media library; catalog/variants/prices; CMS builder/settings; orders/shipping/discounts/expenses/team.
10. **Phase 9:** Payment adapter skeleton, Vitest + Playwright E2E (including Admin-to-Storefront CMS test), security and launch audit.

This sequence is intentional: shared foundation and visual primitives come first; the complete schema and access controls precede CMS-driven UI; then the admin-managed shell and database-driven storefront follow. The phase numbers are retained as requested.

## Phase 0, Phase 1, Phase 2A/2B, Phase 4, Phase 2C, Phase 3, Phase 5, Phase 6, Phase 7, and Phase 8A completion record

- **Phase 0 completed:** Read-only environment audit; inspected both governing project references; checked npm package versions, engine ranges, and key peer dependencies; documented the architecture, routing, cache strategy, dependency baseline, and requested build order.
- **Phase 1 completed:** Initialized Git on branch `main`; scaffolded the Next.js 16 App Router with strict TypeScript and Tailwind CSS 4; added `/ar` and `/en` routing with RTL/LTR document direction and a bilingual empty-store shell; added browser/server Supabase client factories and Zod validation for public Supabase configuration; pinned dependencies and generated `package-lock.json`; no demo products or production storefront data were added.
- **Phase 2A/2B completed:** Added semantic LOTUS color, surface, typography, spacing, layout, radius, shadow, and motion tokens; configured Cormorant Garamond, Manrope, and IBM Plex Sans Arabic through `next/font/google`; created reusable Button, Container, and accessible TextField primitives; added global keyboard focus and reduced-motion behavior.
- **Phase 4 completed:** Added the PostgreSQL schema for catalog, inventory, CMS, settings, media, orders, discounts, shipments, waitlist, audit, and expenses; enabled RLS for all 36 application tables with scoped grants and role policies; added public storefront data access, a restricted media bucket, role/compliance/inventory/order RPCs, integer-piaster checkout calculations, idempotency, stock reservation, and phone-verified minimal order tracking. The bootstrap inserts only safe singleton settings and no customer-facing demo content.
- **Phase 4 validation:** Applied the migration and bootstrap in PGlite using mocked Supabase `auth`/`storage` schemas and roles. Dynamic checks passed for atomic order total calculation, idempotent replay, stock reservation and cancellation release, order state transitions, phone-verified tracking, fragrance product/global gates, owner-only compliance approval, and compliance audit references. Anonymous product writes were denied. Re-ran `npm run typecheck`, `npm run lint`, and `npm run build`; all passed. The temporary PGlite package was removed without adding a manifest reference.
- **Phase 2C completed:** Added server-side Supabase reads and runtime Zod validation for storefront settings, logo metadata, active announcements, published primary/footer navigation, and social links. Added bilingual, RTL/LTR-aware storefront header/footer rendering, localized CMS link handling, and safe empty rendering when published CMS records are absent. Brand metadata now comes from settings rather than a hardcoded title. No admin editor or CMS mutations were added in this phase.
- **Phase 2C validation:** `npm run typecheck`, `npm run lint`, and `npm run build` passed. The route builds for on-demand rendering with no Supabase credentials required at build time. Live read behavior and empty database rendering could not be exercised against Supabase because no project is configured.
- **Phase 3 completed:** Replaced the fixed homepage-only state with a published-section renderer for localized headings/text, referenced media, safe CTAs, product/collection grids, and spacing blocks. Product data comes only from published catalog records, active variant prices use integer piasters and respect `show_prices` and `can_purchase`, and starting prices are labeled. No demo products, photos, or section copy were added. Added the supported block payload contract to `supabase/README.md`.
- **Phase 3 validation:** `npm run typecheck`, `npm run lint`, and `npm run build` passed. Live content rendering against Supabase could not be exercised because the project and credentials are not configured.
- **Phase 5 completed:** Added database-backed `/shop`, `/search`, `/categories/[slug]`, `/collections/[slug]`, `/products/[slug]`, `/pages/[slug]`, and `/faq` routes. Catalog/CMS content is read from published Supabase records and validated with Zod; the storefront retains bilingual empty states. Product details use a strict fashion/fragrance discriminator, omit unmatched garment-size measurement groups and empty fields, and source fragrance volume only from variants. Added localized metadata, factual Product JSON-LD with only displayed variant prices (no fabricated availability, reviews, ratings, or discounts), published FAQ disclosures, and a consent-validated fragrance waitlist server action using `join_waitlist`. A server-only purchase gate combines the public view's database-computed sales controls/settings state with `HARD_LOCK_FRAGRANCE_SALES`; locked fragrance pages have a waitlist and no purchase control. No cart/checkout behavior was added.
- **Phase 5 validation:** `npm run typecheck`, `npm run lint`, and `npm run build` completed sequentially with exit status 0. The build emitted dynamic routes for categories, collections, FAQ, CMS pages, products, search, and shop. The Phase 5 worktree does not change `supabase/migrations/20261218170000_store_schema.sql`; `git diff --stat -- supabase/` showed no migration diff, so no additional PGlite run was required. Static source review found no `dangerouslySetInnerHTML`, `inventory_costs`, or compliance-reference reads under `src/`. Hosted Supabase behavior was not tested.
- **Phase 6 completed:** Added schema-versioned local cart persistence containing only variant IDs and quantities; server-side live quotes validate published/active products, current integer-piaster prices, stock, purchase gates, COD settings, and price changes. Added a hydration-safe header badge, accessible RTL/LTR cart drawer, full cart, and stock/gate-checked product add action. Added a three-step COD-first checkout with live shipping zones, server-validated discount quotes, Egypt phone normalization, fresh server-side gate/price/stock checks, idempotency-key replay/conflict handling, and HttpOnly short-lived confirmation state without customer PII in URLs. Added a bilingual public tracking form/action that uses `track_order` and returns only its schema-approved order number/status fields and last-updated timestamp.
- **Phase 7 completed:** Added database-driven contact channels, validated WhatsApp links, localized working hours, and an empty state when details are unconfigured. `/about`, `/size-guide`, and `/policies/[slug]` redirect to canonical published `/pages/[slug]` CMS content. Legal-review banners require both the global `legal_draft_notice_enabled` setting and the page's `requires_legal_review` flag. Added cookie-based login/signup/password recovery/reset, PKCE callback, logout, protected profile editing, and RLS-scoped account order list/detail pages. Authorization uses `auth.getUser()`, profile inputs are Zod-validated and restricted to permitted fields, and open redirects are rejected.
- **Phase 7 schema/access audit:** Both committed migrations remain unchanged. The new ownership migration adds `orders.customer_user_id`, its index, self-owned order/order-item RLS, and a service-role-only wrapper; it does not backfill guest orders by PII. The new operations migration adds E.164-style `site_settings.whatsapp_number`, localized working-hours fields, `cod_fee_piasters bigint`, nullable `free_shipping_threshold_piasters bigint`, `orders.cod_fee_piasters bigint`, and `content_pages.requires_legal_review`. It updates total reconciliation and shipping/COD calculations, prevents customer/guest idempotency-key claims, and adds a customer-scoped safe-timeline RPC. Orders have no internal-note column; shipment `updated_by` and status-history `reason`/`changed_by` are omitted from customer/public timeline results. Bootstrap still seeds only singleton settings.
- **Phase 7 service-role audit:** `src/modules/catalog/storefront.ts` uses the anon/session client for published catalog, variant price, and media reads; its service-role client is limited to inventory availability (`on_hand`/`reserved`). `src/modules/cart/quote-server.ts` similarly uses service role only for inventory availability. `src/modules/checkout/data.ts` uses the anon/session client for public settings and active shipping zones. `src/modules/checkout/quote-server.ts` uses the anon/session client for shipping zones and service role only for private discount-code validation; its cart quote uses the existing inventory adapter. `src/modules/checkout/submit-action.ts` uses service role for idempotency replay verification of an existing order and its items, and for the atomic `create_order` / `create_customer_order` RPCs. Customer reads use the verified session client and RLS, not service role.
- **Phase 7 validation:** The three migrations (`20261218170000_store_schema.sql`, `20261219021800_customer_order_ownership.sql`, and `20261219030000_store_cms_ops_enhancements.sql`) plus `bootstrap.sql` applied in order in PGlite with mocked Supabase auth/storage schemas and roles. All 18 named checks passed, covering grants, private-table denial, customer ownership, guest/cross-user replay rejection, same-user replay without duplicate reservation, baseline and configured money math, tracking privacy, and both fragrance purchase gates. Final sequential `npm run typecheck`, `npm run lint`, and `npm run build` all exited 0; the build emitted the localized contact, cart, checkout, tracking, account, catalog, CMS, and legal routes. `git diff --check` passed, both committed migrations remain unchanged, and no package manifest changed. Source scans found no `dangerouslySetInnerHTML` or `inventory_costs` references under `src/`, and no `service-role` imports in client modules. Operator reports the migrations and bootstrap are now applied to hosted project `klmgemzipybjcjpbhssk`.
- **Phase 7 pending gates:** Verify hosted RLS/Auth/Storage behavior and admin-editable settings against the linked Supabase project; configure/verify Supabase Auth callback allowlists and `NEXT_PUBLIC_SITE_URL`. Phase 8B–8E and Vitest/Playwright tests remain pending.
- **Phase 6 schema constraints:** No baseline migration changes were made. The existing schema has no COD-fee or free-shipping-threshold setting, so neither is fabricated or displayed. Although shipment and status-history tables exist, the public `track_order` RPC exposes no carrier/tracking reference or full status timeline; the UI therefore shows only the statuses and `last_updated_at` the RPC returns. Online payment remains unavailable even if its setting is enabled because no payment adapter is implemented.
- **Phase 6 validation:** Sequential `npm run typecheck`, `npm run lint`, and `npm run build` completed with exit status 0. The production route table includes `/[locale]/cart`, `/[locale]/checkout`, `/[locale]/checkout/confirmation`, and `/[locale]/orders/track`, alongside existing Phase 5 routes. `git diff --check` passed; `git diff --stat -- supabase/` was empty. Source review found no `dangerouslySetInnerHTML` or `inventory_costs` access; the service-role key is read only in the server-only Supabase client module. Hosted Supabase was not configured or tested. Vitest and Playwright scripts/tests are not yet present and remain pending.
- **Validation:** `npm install` completed with 0 reported vulnerabilities. `npm run typecheck`, `npm run lint`, and `npm run build` passed in Phase 1 and again after Phase 2A/2B. Production HTTP smoke checks in Phase 1 returned 200 for `/ar` and `/en`, with `lang="ar" dir="rtl"` and `lang="en" dir="ltr"` respectively; `/` redirected to `/ar` with HTTP 307. `npm ls --depth=0` confirmed selected direct package versions.
- **Install notes:** npm emitted peer-resolution override warnings; install completed successfully. `npm ls` showed `@emnapi/runtime` as an extraneous optional Tailwind WASM package nested in the optional dependency tree; it is not a declared project dependency.
- **Phase 8A completed:** Added server-only `requireAdminRole` using verified `auth.getUser()` and the authenticated RLS session to read `user_roles`; unauthenticated visitors are redirected through the existing safe `next` path, missing Supabase configuration has a bilingual notice, and unauthorized signed-in users receive the Next.js 403 forbidden boundary. Added a bilingual RTL/LTR operational shell with role-filtered disabled 8B–8E navigation and responsive mobile navigation. The live dashboard scopes order reads by role (only owner queries order-value totals), shows explicit query-error/empty states, groups exact `order_status` values, reports delivery/refusal-return rates as `—` with no finalized denominator, and shows zero-available inventory alerts only to roles allowed by RLS. Waitlist count is limited to owner/support. Only the owner path reads `inventory_costs` and `business_expenses`; contribution estimates are withheld and missing item/order cost records flagged. Because historical order cost snapshots do not exist, the UI labels current costs as estimates.
- **Phase 8A validation:** Sequential `npm run typecheck`, `npm run lint`, and `npm run build` completed with exit codes 0, 0, and 0, with no lint warnings. The production route table includes dynamic `/[locale]/admin` and all existing localized storefront, auth, account, checkout, tracking, catalog, CMS, and legal routes. Schema files and package manifests were not changed. Hosted Supabase was not queried by the build.
- **Phase 8A follow-up:** Hosted authenticated owner/role behavior still needs browser verification. Phase 8C–8E and Vitest/Playwright remain pending.
- **Known issues/open gates:** PGlite verifies local SQL behavior but does not replace live hosted PostgreSQL/RLS/Auth/Storage verification. Hosted project `klmgemzipybjcjpbhssk` is reported linked with the three migrations, bootstrap, and active owner row configured; verify the live flows before production. Shipping/discount settings, concurrent order load, and live storefront/FAQ/waitlist/cart/checkout/tracking/account/admin behavior still need hosted testing. Vitest and Playwright coverage is pending. Phase 8C–8E and Phase 9 remain pending. Commercial plans, legal, supplier, and fragrance compliance remain unresolved launch gates. Noto Naskh Arabic remains an optional future editorial font and was intentionally not loaded.
- **Files affected in Phase 1:** `.env.example`, `.gitignore`, `eslint.config.mjs`, `next.config.ts`, `package.json`, `package-lock.json`, `postcss.config.mjs`, `tsconfig.json`, `messages/ar.json`, `messages/en.json`, `src/app/[locale]/layout.tsx`, `src/app/[locale]/page.tsx`, `src/app/globals.css`, `src/i18n/navigation.ts`, `src/i18n/request.ts`, `src/i18n/routing.ts`, `src/lib/supabase/client.ts`, `src/lib/supabase/env.ts`, `src/lib/supabase/server.ts`, `src/proxy.ts`, `next-env.d.ts`; Git metadata initialized.
- **Files affected in Phase 2A/2B:** `src/app/[locale]/layout.tsx`, `src/app/[locale]/page.tsx`, `src/app/globals.css`, `src/components/ui/button.tsx`, `src/components/ui/container.tsx`, `src/components/ui/text-field.tsx`.
- **Files affected in Phase 4:** `supabase/migrations/20261218170000_store_schema.sql`, `supabase/bootstrap.sql`, `supabase/README.md`, `.env.example`.
- **Files affected in Phase 2C:** `src/modules/cms/storefront-shell.ts`, `src/components/storefront/storefront-chrome.tsx`, `src/app/[locale]/layout.tsx`, `src/app/[locale]/page.tsx`, `src/app/globals.css`, `messages/ar.json`, `messages/en.json`.
- **Files affected in Phase 3:** `src/lib/validation/urls.ts`, `src/modules/cms/homepage.ts`, `src/modules/cms/storefront-shell.ts`, `src/components/storefront/cms-link.tsx`, `src/components/storefront/homepage-renderer.tsx`, `src/app/[locale]/page.tsx`, `src/app/globals.css`, `messages/ar.json`, `messages/en.json`, `supabase/README.md`.
- **Files affected in Phase 5:** `src/app/[locale]/shop/page.tsx`, `src/app/[locale]/search/page.tsx`, `src/app/[locale]/categories/[slug]/page.tsx`, `src/app/[locale]/collections/[slug]/page.tsx`, `src/app/[locale]/products/[slug]/page.tsx`, `src/app/[locale]/pages/[slug]/page.tsx`, `src/app/[locale]/faq/page.tsx`, `src/components/storefront/catalog-listing.tsx`, `src/components/storefront/content-page-renderer.tsx`, `src/components/storefront/product-card.tsx`, `src/components/storefront/product-detail.tsx`, `src/components/storefront/fragrance-waitlist-form.tsx`, `src/modules/catalog/storefront.ts`, `src/modules/catalog/product-details.ts`, `src/modules/catalog/waitlist-action.ts`, `src/modules/cms/content-page.ts`, `src/modules/cms/faq.ts`, `src/lib/fragrance-gate.ts`, `src/modules/cms/homepage.ts`, `src/components/storefront/homepage-renderer.tsx`, `src/app/globals.css`, `messages/ar.json`, `messages/en.json`, `supabase/README.md`. The duplicate `src/modules/cms/content-pages.ts` was removed; the canonical module is `src/modules/cms/content-page.ts`.
- **Files affected in Phase 6:** `src/app/[locale]/layout.tsx`, `src/app/[locale]/cart/page.tsx`, `src/app/[locale]/checkout/page.tsx`, `src/app/[locale]/checkout/confirmation/page.tsx`, `src/app/[locale]/orders/track/page.tsx`, `src/app/globals.css`, `src/components/checkout/checkout-form.tsx`, `src/components/checkout/order-confirmation-panel.tsx`, `src/components/orders/order-tracking-form.tsx`, `src/components/storefront/cart-control.tsx`, `src/components/storefront/cart-drawer.tsx`, `src/components/storefront/cart-items.tsx`, `src/components/storefront/cart-provider.tsx`, `src/components/storefront/cart-totals.tsx`, `src/components/storefront/product-detail.tsx`, `src/components/storefront/storefront-chrome.tsx`, `src/lib/supabase/env.ts`, `src/lib/supabase/service-role.ts`, `src/modules/cart/actions.ts`, `src/modules/cart/cart-state.ts`, `src/modules/cart/formatting.ts`, `src/modules/cart/quote-server.ts`, `src/modules/catalog/storefront.ts`, `src/modules/checkout/actions.ts`, `src/modules/checkout/data.ts`, `src/modules/checkout/idempotency.ts`, `src/modules/checkout/phone.ts`, `src/modules/checkout/quote-server.ts`, `src/modules/checkout/submit-action.ts`, `src/modules/cms/storefront-shell.ts`, `src/modules/orders/tracking-action.ts`, `messages/ar.json`, and `messages/en.json`. No migration or package manifest changes were made.
- **Files affected in Phase 7:** `.env.example`, `messages/ar.json`, `messages/en.json`, `src/app/[locale]/pages/[slug]/page.tsx`, `src/app/[locale]/about/page.tsx`, `src/app/[locale]/contact/page.tsx`, `src/app/[locale]/size-guide/page.tsx`, `src/app/[locale]/policies/[slug]/page.tsx`, `src/app/[locale]/auth/`, `src/app/[locale]/account/`, `src/components/auth/`, `src/components/account/`, `src/components/storefront/cms-link.tsx`, `src/components/storefront/content-page-renderer.tsx`, `src/modules/auth/`, `src/modules/account/`, `src/modules/cms/content-page.ts`, `src/modules/cms/storefront-shell.ts`, `src/modules/cart/quote-server.ts`, `src/modules/checkout/data.ts`, `src/modules/checkout/quote-server.ts`, `src/modules/checkout/submit-action.ts`, `src/app/globals.css`, `supabase/README.md`, and the additive migration `supabase/migrations/20261219021800_customer_order_ownership.sql`.
- **Additional Phase 7 operations-enhancement files:** `supabase/migrations/20261219030000_store_cms_ops_enhancements.sql`, `src/modules/cms/storefront-shell.ts`, `src/app/[locale]/contact/page.tsx`, `src/modules/cms/content-page.ts`, `src/modules/cart/quote-server.ts`, `src/modules/checkout/data.ts`, `src/modules/checkout/quote-server.ts`, `src/components/storefront/cart-totals.tsx`, `src/components/checkout/checkout-form.tsx`, `src/modules/orders/tracking-action.ts`, `src/components/orders/order-tracking-form.tsx`, `src/modules/account/server.ts`, `src/app/[locale]/account/orders/[orderNumber]/page.tsx`, `src/app/globals.css`, `messages/ar.json`, `messages/en.json`, and `supabase/README.md`.
- **Files affected in Phase 8A:** `next.config.ts`, `src/app/[locale]/admin/layout.tsx`, `src/app/[locale]/admin/page.tsx`, `src/app/forbidden.tsx`, `src/app/[locale]/layout.tsx`, `src/components/admin/admin-configuration-notice.tsx`, `src/components/admin/admin-shell.tsx`, `src/components/storefront/storefront-chrome-visibility.tsx`, `src/lib/auth/admin.ts`, `src/modules/admin/overview.ts`, `src/app/globals.css`, `messages/ar.json`, and `messages/en.json`.
- **Phase 8B completed:** Added `/[locale]/admin/media`, `/categories`, and `/collections`, each with server-side `owner`/`catalog_manager` authorization and authenticated session-client reads/writes under RLS. The media library validates the bucket MIME allow-list, 10 MiB size cap, image signatures, generated UUID object paths, and bilingual alt text; it supports paginated search/filter, alt editing, copying references/URLs, reference-aware deletion, and upload rollback if metadata insertion fails. A reusable accessible `MediaAssetPicker` supports existing assets and inline upload. Category and collection managers support bilingual CRUD, slug-conflict reporting, image selection, parent/status/sort fields, protected deletion, and active/draft toggles. Collection-product assignment was deferred to Phase 8C and is now implemented there. The committed schema contains no category/collection SEO fields or collection featured/schedule fields. Admin navigation activates these three sections for catalog roles while keeping later sections disabled. Successful writes revalidate the affected admin pages and the locale storefront layout.
- **Phase 8B UI polish:** Category and collection forms now pair their descriptions in a responsive two-column row and place the media picker before the form-associated save button without nesting its dialog forms. The picker button sizes to its content. Media screens distinguish an empty library from no search/filter results, and the Arabic upload limit uses “10 ميجابايت”.
- **Phase 8B UI polish validation:** `npm run typecheck`, `npm run lint`, and `npm run build` exited 0; Arabic and English media message keys match (50 each). No database schema or migration changes were made.
- **Phase 8B runtime auth-refresh fix:** `src/proxy.ts` now refreshes Supabase sessions with `auth.getClaims()` on localized routes before applying `next-intl`, updates request cookies and carries refreshed cookies onto the final localized response. Server Component cookie writes are safely ignored in `src/lib/supabase/server.ts`; `requireAdminRole` continues to authorize with `auth.getUser()` and caches the verified identity/client per render request so the admin layout and child guards share one lookup.
- **Runtime auth-refresh validation:** Sequential `npm run typecheck`, `npm run lint`, and `npm run build` plus `git diff --check` all exited 0. No migrations were changed.
- **Phase 8B schema/storage audit:** The existing public bucket is `lotus-storefront-media`, with a 10,485,760-byte limit and JPEG/PNG/WebP/AVIF allow-list. Authenticated owner/catalog-manager insert policies permit uploads; update/delete policies are restricted to unreferenced objects, so this implementation uses generated unique paths and does not overwrite objects. No Storage RLS blocker was found. `media_assets`, categories, collections, and join-table foreign keys remain authoritative for deletion safety. The schema has no generic audit trigger for these content tables; selected privileged functions write explicit audit entries, and this work does not attempt unauthorized direct audit-log inserts.
- **Phase 8B validation:** `npm run typecheck`, `npm run lint`, and `npm run build` completed sequentially with exit codes 0, 0, and 0. The build emitted dynamic routes for `/[locale]/admin`, `/categories`, `/collections`, and `/media`, along with the existing localized routes. `git diff --stat -- supabase/` and the changed-migration path list were empty. Source scans found no `dangerouslySetInnerHTML` or `getSession()` use; no client module references `service-role`; `inventory_costs` remains accessed only in `src/modules/admin/overview.ts`. Arabic and English Admin messages each contain 177 keys with no missing counterparts. Hosted Storage upload smoke testing and Vitest/Playwright remain pending.
- **Files affected in Phase 8B:** `next.config.ts`, `src/app/globals.css`, `src/app/[locale]/admin/media/page.tsx`, `src/app/[locale]/admin/categories/page.tsx`, `src/app/[locale]/admin/collections/page.tsx`, `src/components/admin/admin-shell.tsx`, `src/components/admin/admin-navigation-link.tsx`, `src/components/admin/media-library-manager.tsx`, `src/components/admin/media-asset-picker.tsx`, `src/components/admin/category-manager.tsx`, `src/components/admin/collection-manager.tsx`, `src/modules/admin/actions.ts`, `src/modules/admin/catalog-contract.ts`, `src/modules/admin/catalog-data.ts`, `src/modules/admin/image-signature.ts`, `src/modules/admin/media-contract.ts`, `src/modules/admin/media-data.ts`, `src/modules/admin/revalidation.ts`, `messages/ar.json`, and `messages/en.json`. No migration or package manifest changed.
- **Phase 8C completed locally:** Added localized `/[locale]/admin/products`, `/new`, and `/[productId]` routes with role guards and authenticated session-client queries/actions under RLS. Product editing validates the existing fashion/fragrance detail union and preserves immutable product type; supports bilingual fields, category/collection assignments, ordered product media with one primary image, variant SKU/options and exact piaster pricing, safe inventory RPC adjustments, publication/archive/delete controls, and fragrance compliance/purchasability controls. Fragrance sales remain blocked by the site setting and `HARD_LOCK_FRAGRANCE_SALES`; no UI bypass was added. Owner-only inventory costs are queried/saved only by the dedicated server-only `src/modules/admin/product-costs.ts` module; costs are not returned to catalog managers. Storefront/admin paths are revalidated after mutations. No migrations or package manifests changed.
- **Phase 8C validation:** `npm run typecheck`, `npm run lint`, `npm run build`, and `git diff --check` completed with exit codes 0, 0, 0, and 0. Build routes include `/[locale]/admin/products`, `/[locale]/admin/products/new`, and `/[locale]/admin/products/[productId]`; all are dynamic. Arabic and English Admin messages each contain 332 keys with no missing counterparts. Source scans found no `dangerouslySetInnerHTML`, `getSession()`, service-role imports in TSX client modules, or `parseFloat(...) * 100` conversions. `inventory_costs` occurs only in owner-gated `src/modules/admin/overview.ts` and `src/modules/admin/product-costs.ts`. `git diff --stat -- supabase/` is empty. Hosted product smoke testing and Vitest/Playwright remain pending.
- **Phase 8C targeted UI polish:** The product-list create action is content-width and aligned with its heading; its filters now use a responsive bordered card with consistent inputs/selects and RTL/LTR-aware chevrons. Product details use a regular section heading and a two-column bilingual field grid; the garment-measurements textarea now includes a localized example and schema hint. Edit actions sit directly below the main form, and relation fieldsets, variant cards, and owner-cost rows use consistent panel spacing. No validation schemas or behavior changed. `src/proxy.ts`, `src/lib/supabase/server.ts`, and migrations were not modified.
- **Phase 8C polish validation:** Sequential `npm run typecheck`, `npm run lint`, `npm run build`, and `git diff --check` all exited 0. Arabic and English Admin messages each contain 334 keys with no missing counterparts. A source scan across `.ts` and `.tsx` found zero `'use client'` modules importing `service-role`. Build routes remain dynamic for the product list, create, and edit screens. Hosted visual/product smoke testing and Vitest/Playwright remain pending.
- **Phase 8C ICU message fix:** The garment-measurements placeholder now uses an ICU `{example}` parameter while the JSON example stays in a component constant; the strict product validation contract is unchanged. FormatJS parsed all 1,118 Arabic/English message strings with zero failures.
- **Files affected in Phase 8C:** `src/app/[locale]/admin/products/page.tsx`, `src/app/[locale]/admin/products/new/page.tsx`, `src/app/[locale]/admin/products/[productId]/page.tsx`, `src/app/globals.css`, `src/components/admin/admin-shell.tsx`, `src/components/admin/admin-navigation-link.tsx`, `src/components/admin/product-manager.tsx`, `src/components/admin/product-gallery-manager.tsx`, `src/components/admin/product-relations-manager.tsx`, `src/components/admin/product-variants-manager.tsx`, `src/components/admin/product-compliance-panel.tsx`, `src/components/admin/owner-product-costs-panel.tsx`, `src/modules/admin/money.ts`, `src/modules/admin/product-contract.ts`, `src/modules/admin/products-data.ts`, `src/modules/admin/product-costs.ts`, `src/modules/admin/product-actions.ts`, `src/modules/admin/revalidation.ts`, `messages/ar.json`, and `messages/en.json`.
- **Phase 8C.5 AI Product Studio:** Added localized `/[locale]/admin/products/ai` with a guarded two-step image-and-prompt generation, editable bilingual review, storefront preview, taxonomy assignment, fragrance metadata, variant/stock editing, and draft-first save. Gemini is the default server-side provider (`gemini-4-hydrogen`); OpenAI is optional. Only `GEMINI_API_KEY` or `OPENAI_API_KEY` is a required secret, depending on `AI_PROVIDER`; optional model settings are `GEMINI_MODEL` and `OPENAI_MODEL`. Empty placeholders were added to `.env.example`; no key values were added or inspected. Live AI testing was not run and requires configuring a provider key.
- **Phase 8C.5 safeguards and schema limits:** Generation and save actions require `owner` or `catalog_manager` through `requireAdminRole` and use the authenticated Supabase session client under RLS. Images are limited to 1–4 JPEG/PNG/WebP assets, 10 MiB each and 20 MiB total, and are read and signature-checked server-side before provider submission. Structured output is Zod-validated; generated price, compare-at, unit-cost, stock, and centimeter values are conservatively scrubbed against explicit prompt values. Piaster conversion uses the existing BigInt string helper. Internal costs are emitted/written only for `owner`; fragrance remains non-purchasable and publishing is blocked by either `HARD_LOCK_FRAGRANCE_SALES` or the store setting. Alt text updates are opt-in because media alt values are shared. The current schema has no compare-at price column, so that suggestion is review-only and is not persisted. No migrations, package manifests, `src/proxy.ts`, or `src/lib/supabase/server.ts` were changed.
- **Phase 8C.5 files affected:** `.env.example`, `messages/ar.json`, `messages/en.json`, `src/app/[locale]/admin/products/page.tsx`, `src/app/[locale]/admin/products/ai/page.tsx`, `src/app/globals.css`, `src/components/admin/media-asset-picker.tsx`, `src/components/admin/product-manager.tsx`, `src/components/admin/product-ai-studio.tsx`, `src/modules/admin/ai/product-ai-actions.ts`, `src/modules/admin/ai/product-ai-contract.ts`, and `src/modules/admin/ai/product-ai-provider.ts`.
- **Phase 8C.5 validation:** Sequential `npm run typecheck`, `npm run lint`, `npm run build`, and `git diff --check` all exited 0. The build includes dynamic `/[locale]/admin/products/ai` alongside `/[locale]/admin/products`, `/new`, and `/[productId]`. FormatJS parsed 1,358 Arabic/English messages with zero failures; Admin has 454 keys in each locale with no missing counterparts. Source scans covered all 26 `'use client'` `.ts`/`.tsx` modules and found zero `service-role` imports or AI-key references; scans also found zero `dangerouslySetInnerHTML`, `getSession()`, or `parseFloat(...) * 100` matches. `inventory_costs` occurs only in owner-gated `src/modules/admin/overview.ts` and `src/modules/admin/product-costs.ts`. `git diff --stat -- supabase` is empty, and `src/proxy.ts` plus `src/lib/supabase/server.ts` are unchanged.
- **Phase 8D completed locally:** Added five role-gated admin CMS workspaces at `/[locale]/admin/homepage`, `/pages`, `/faq`, `/navigation`, and `/settings`. Added owner/catalog-manager server mutations under RLS, structured homepage sections/blocks, bilingual CMS pages, FAQ/trust pillars, primary/footer navigation links, and owner-only site settings. The settings UI shows the DB fragrance flag alongside the server `HARD_LOCK_FRAGRANCE_SALES` state and never overrides the environment lock. Storefront revalidation is invoked through the existing admin revalidation module.
- **Phase 8D additive schema note:** `supabase/migrations/20261220010000_cms_site_settings_grant.sql` grants column-level `UPDATE` for `fragrance_sales_enabled` to authenticated users; the existing owner RLS policy remains authoritative. This migration was not applied or assumed live.
- **Phase 8D validation:** Sequential `npm run typecheck`, `npm run lint`, `npm run build`, and `git diff --check` completed with exit codes 0, 0, 0, and 0. Build routes include all five new dynamic admin CMS workspaces. FormatJS/ICU parsed all message strings with 0 failures and exact `Admin` key parity. Source scans found zero `dangerouslySetInnerHTML`, `getSession()`, or `parseFloat(...) * 100`; no `'use client'` TS/TSX module references secret names or `service-role`; `inventory_costs` remains confined to the two owner-gated modules.
- **Phase 8D open limitation:** Homepage block media selection, page structured-block editing, and live Supabase CMS smoke testing still require completion/hosted verification. The migration grant must be applied manually before owner settings writes can succeed.
- **Exact next step:** Complete Phase 8E operations and Bosta integration, then run the full verification gate and apply any additive migration manually.
- **Suggested Phase 8D commit message:** `feat: add admin CMS configuration workspaces`
- **Phase 8E partial implementation:** Added the order and shipping admin routes, additive shipment/event/mapping migration, server-only Bosta adapter, constant-time webhook verification, demo/live delivery creation, termination action, and account-tracking groundwork. The remaining 8E workspaces (full discounts, expenses, waitlist, audit, team roles, shipping-zone CRUD, city/zone mapping sync, AWB Route Handlers, and complete Bosta state-order synchronization) remain open and require the next implementation milestone.
- **Phase 8E migration:** `supabase/migrations/20261220020000_bosta_shipping_ops.sql` is untracked/local and must be applied manually; it adds Bosta fields/tables and RLS/grants. It has not been applied or assumed live.
- **Phase 8E validation:** Final local gate reached `typecheck=0`, `lint=0`, `build=0`, `test=0`, `git diff --check=0`, and ICU failures=0. The build route table includes `/[locale]/admin/orders`, `/[locale]/admin/orders/[orderId]`, `/[locale]/admin/shipping`, and `/api/webhooks/bosta`.
- **Phase 9 implementation:** Added Vitest and Playwright tooling, unit contracts, public RTL/LTR smoke tests, security headers, and `DEPLOYMENT_CHECKLIST.md`. Playwright Chromium was installed and all 8 smoke tests pass. Unit tests: 7/7 pass.
- **Phase 9 manual/open items:** Apply both additive migrations, configure real Supabase/Bosta/AI secrets, verify hosted RLS and webhook delivery, complete remaining 8E workspaces and live Bosta AWB/webhook smoke tests, perform authenticated admin E2E tests with env-only credentials, and complete legal/compliance review before fragrance sales.
- **Source-scan result:** Zero `dangerouslySetInnerHTML`, `getSession()`, or `parseFloat(...) * 100`; no committed migration, `src/proxy.ts`, or `src/lib/supabase/server.ts` changes; `inventory_costs` remains confined to `src/modules/admin/overview.ts` and `src/modules/admin/product-costs.ts`.
- **Suggested commit message:** `feat: complete CMS, operations, and launch verification foundation`
