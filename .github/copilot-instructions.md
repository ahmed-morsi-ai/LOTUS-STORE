# LOTUS — GitHub Copilot Persistent Engineering & Design Instructions

## 1. Project Identity & Business Context
- **Brand Name:** LOTUS (confirmed; never rename or suggest alternatives).
- **Tagline:** ANCIENT ROOTS. MODERN EXPRESSION.
- **Categories:** Contemporary Egyptian Fashion & Fragrance.
- **Positioning:** Accessible/affordable pricing with refined, editorial, internationally polished presentation (NOT ultra-luxury pricing or tourist clichés).
- **Primary Market & Currency:** Egypt, currency **EGP** (store all money in integer **piasters**, where 1 EGP = 100 piasters; never binary floats for authoritative money math).
- **Languages:** Bilingual **Arabic (RTL, `dir="rtl"`)** and **English (LTR, `dir="ltr"`)**. Never mechanically mirror logos or product photography.
- **Team & Budget Context:** 3 partners (web dev beginners), planning budget EGP 30,000–40,000 (model EGP 35,000). Use free-tier services during development/MVP without adding paid SaaS or unnecessary infrastructure; flag commercial plan limits before production launch.
- **Platform:** Custom-built modular monolith (no Shopify, no microservices, no Redis, no AI chatbot in MVP).

## 2. Visual Direction & Design System ("The Living Lotus" + "Obsidian Ritual")
- **Primary Direction (`The Living Lotus`):** Warm ivory commerce surfaces, emerald identity/CTAs, obsidian dark header/footer/editorial bands, restrained antique gold details.
- **Supporting Dark Chapter (`Obsidian Ritual`):** Dramatic dark obsidian/deep green lighting chapters reserved for selected fragrance/campaign storytelling—do NOT make the whole shopping UI dark.
- **Provisional Palette Tokens (CSS variables/design tokens only; no scattered raw hex):**
  - `--color-emerald: #17483B` (primary brand action/accent)
  - `--color-obsidian: #171C19` (dark scenes, header, footer)
  - `--color-ivory: #F2EEE4` (primary light canvas)
  - `--color-sandstone: #D6C5A7` (secondary surface)
  - `--color-gold: #B39762` (restrained accents ONLY; never small body text unless WCAG contrast passes)
  - `--color-soft-white: #FCFBF7` (cards/surfaces)
- **Typography (`next/font/google`):**
  - EN Display: `Cormorant Garamond` (editorial headings selectively)
  - EN UI/Body: `Manrope`
  - AR UI/Body: `IBM Plex Sans Arabic`
  - AR Editorial (optional, restrained): `Noto Naskh Arabic`
- **Grid & Rhythm:** Desktop 12-col, Tablet 8-col, Mobile 4-col, max width ~1440px, 4/8pt spacing scale. Avoid horizontal overflow at all widths/zoom levels.
- **Motion:** Purposeful CSS/lightweight transitions (cinematic reveal, subtle scroll reveal, hover image swap, cart toast/drawer feedback). ALWAYS respect `prefers-reduced-motion`. Never hide critical content behind animations or autoplay audio.
- **Heritage Guardrail:** Express Egyptian heritage via lotus geometry, limestone/papyrus textures, symmetry, and contemporary editorial framing. Avoid pyramids-everywhere clichés, random hieroglyphics, pharaoh cartoons, or copying D.S. & DURGA's exact layout/assets.

## 3. Compliance, Ethics & No-Fake-Data Rules (HARD CONSTRAINTS)
- **No Fake Content:** NEVER invent customer reviews, star ratings, fake strikethrough discount prices, fake scarcity/countdowns, fake "Free Shipping" guarantees, or fabricated stock counts.
- **No Unauthorized Assets:** Do not reference SHEIN images/copy or copy text like `"INSPIRED BY DEMARLY"` from AI mockup bottles.
- **Fragrance Compliance Gate:** Keep fragrance purchasing disabled by default via product `is_purchasable = false`, `compliance_status != 'approved'`, AND `site_settings.fragrance_sales_enabled = false` (plus respect optional server kill-switch env var `HARD_LOCK_FRAGRANCE_SALES=true` if set). Show editorial/preview/waitlist state until Egyptian Drug Authority notification/GMP/labeling compliance is verified and recorded.
- **Clothing Readiness:** Store garment measurements in **centimeters (cm)**, fabric details, care notes, and variant-level SKUs (size + color).
- **Egyptian Consumer Law 181/2018 Readiness:** Include transparent seller info, shipping, 14-day return/exchange (with exceptions), 30-day defective return, privacy, and terms pages (marked for legal review before launch).

## 4. Target Tech Stack & Architecture
- **Framework:** Next.js (App Router, Server Components by default; narrow `'use client'` boundaries) + React + TypeScript (`strict: true`, zero casual `any`).
- **Styling:** Tailwind CSS mapped to semantic CSS design tokens.
- **Database/Auth/Storage:** Supabase (PostgreSQL, Auth, Row Level Security, Storage).
- **Validation & Testing:** Zod runtime validation at EVERY trust boundary; Vitest for unit rules; Playwright for critical E2E journeys.
- **Architecture:** Modular monolith organized by domain (`catalog`, `inventory`, `cart`, `checkout`, `orders`, `payments`, `shipments`, `customers`, `analytics`, `cms`, `media`). Separate UI components from business rules and infrastructure adapters.
- **Version Discipline:** Inspect local Node/npm and verify compatible stable package versions and exact cache/revalidation APIs before writing version-specific code; never blindly mix major-release APIs.

## 5. Security, Data Integrity & Performance Standards
- **Zero Client Trust:** ALWAYS recalculate item prices, discounts, shipping fees, stock availability, and order totals server-side / inside atomic PostgreSQL transactions.
- **RLS & Authorization:** Deny by default on all exposed Supabase tables. Enforce role-based access server-side AND in RLS policies (never rely on hiding UI buttons). Never expose `SUPABASE_SERVICE_ROLE_KEY`, secrets, or `unit_cost_piasters` in browser bundles, public views, or Git.
- **Idempotency & Concurrency:** Require `idempotency_key` for order creation and webhook handlers; use atomic DB row locking (`FOR UPDATE`) in deterministic order / conditional updates so stock never goes negative.
- **Order Tracking Privacy:** Public order lookup MUST verify `order_number` + normalized matching customer phone (server-side RPC) and return only minimal non-PII status fields.
- **State Machine:** Valid order transitions: `pending_confirmation -> confirmed -> processing -> shipped -> delivered` (with separate `payment_status`, `shipment_status`, `cancelled`, `returned`). Keep immutable snapshots in `order_items`.
- **Quality Targets:** WCAG 2.2 AA (4.5:1 normal text contrast, 3:1 large text, keyboard navigation, visible focus, proper form labels/errors); Core Web Vitals targets `LCP <= 2.5s`, `INP <= 200ms`, `CLS <= 0.1`. Follow OWASP Top 10:2025 / ASVS 5.0 mindset.

## 6. Operating Protocol (Windows PowerShell + Small Batches)
- **Environment:** Windows 11 Pro + **PowerShell** (never Bash-only syntax). Always state the working directory before terminal commands.
- **Batch Size:** Implement ONE bounded milestone (typically 1–4 files) per step. Output COMPLETE file contents—never `...` or omitted sections.
- **No Unverified Claims:** Never claim code compiles, installs, or tests pass without running commands or receiving actual terminal output.
- **Safety:** Do not delete/reset files or install unapproved heavy dependencies without stating why and getting confirmation. Never ask the user to paste API secrets.
- **State Tracking:** Update `PROJECT_STATE.md` at the end of every verified milestone (completed, tested, open issues, affected files, exact next step) and suggest a clean Git commit message.

## 7. 100% Admin-Driven Storefront & Built-In CMS Rules (Real Store Mode)
- **Single Source of Truth:** NEVER hardcode product prices, discounts, stock, categories, collections, product photos, hero banners, brand tagline/logo, contact details, social links, navigation items, FAQ entries, shipping fees, trust pillars, or policy text inside UI components or production seed files. Every customer-facing element MUST come from Supabase PostgreSQL & Storage and be editable from `/admin`.
- **No Production Demo Seed:** Do NOT ship `demo-seed.ts` or fake demo products/prices/reviews/images into storefront routes. When the database has no published products or unpublished CMS sections, render graceful, tasteful bilingual empty/opening-soon states (never fake items or broken placeholders).
- **Safe Structured Content (No Raw HTML):** All CMS copy and legal/editorial pages use structured typed JSON blocks validated with Zod and rendered through safe React components. NEVER render admin-authored HTML via `dangerouslySetInnerHTML` or allow unsafe URL schemes like `javascript:`.
- **Draft vs Published + Instant Storefront Updates:** CMS content (`homepage_sections`, `content_pages`, `faq_items`, `products`, `collections`) supports `draft` / `published` visibility. Every `/admin` save/publish triggers tagged Next.js cache invalidation (verify exact API for the installed Next.js version). Never cache stock counts, cart totals, checkout calculations, or order tracking.
- **Compliance & Secrets Split:** Feature flags (`cod_enabled`, `fragrance_sales_enabled`, `online_payments_enabled`, `maintenance_mode`, `show_prices`, `legal_draft_notice_enabled`) live in `site_settings` and are editable ONLY by `owner` (enabling `fragrance_sales_enabled` requires an explicit compliance-confirmation modal recording `fragrance_compliance_ref` in `audit_logs`, plus respect optional server kill-switch env var `HARD_LOCK_FRAGRANCE_SALES=true`). API secrets and payment keys stay strictly in env vars—never in DB tables.
- **Media Safety:** Product and CMS images live in Supabase Storage via a central `media_assets` table with MIME/size validation, responsive `alt_ar`/`alt_en`, and `ON DELETE RESTRICT` reference checks blocking accidental deletion of assets still used on active storefront records.
- **Role-Based CMS Access:** `owner` full control; `catalog_manager` products/categories/collections/media/CMS drafts & edits; `fulfillment_operator` orders & shipments only; `support` read-only orders/waitlist/customers. Enforce EVERY permission in PostgreSQL RLS & server actions.
