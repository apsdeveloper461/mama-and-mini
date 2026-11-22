# Mama & Mini — Product, UX, Architecture & Security Plan (MVP)

## Context

Mama & Mini (MamaAndMini.pk) is a new Pakistan-only, Cash-on-Delivery store for moms, babies, kids and home. Nothing is built yet: the project folder `D:\mama-and-mini` holds only brand material and the original brief. This plan turns the brief into an implementation-ready blueprint for three deliverables — a customer storefront (Next.js), a separate admin dashboard (Next.js) and a NestJS API on Supabase Postgres/Storage — with UI/UX quality as the top priority, followed by responsive design, maintainability, then measurable security, reliability, accessibility, performance and SEO.

**On approval:** the project folder becomes a Git repository (pushed to a new **private** GitHub repo), this plan is committed as `docs/PLAN.md`, and implementation proceeds feature by feature following §12.1.

### Decisions you confirmed in this session

| Topic                 | Decision                                                                                                                                                                                                                                                                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Brand source of truth | Brand Guidelines PDF/DOCX palette (rose/mint/yellow/plum/cream/blush/mint-tint). The mother-and-baby heart logo is still to be produced; the rose/mint **M&M monogram** (spelled "Mama & Mini") is the interim logo. The sage/terracotta logo images are treated as discarded explorations.                                                  |
| Checkout email        | Phone **and** email required at checkout (email is the only automated notification channel at launch), with typo help.                                                                                                                                                                                                                       |
| Product intake        | **CSV bulk import from HHC** (preview → category mapping → validation → commit) is in the MVP.                                                                                                                                                                                                                                               |
| Hosting (revised)     | **Everything on Vercel** — storefront, admin **and the NestJS API** (as Vercel Functions) — because there is no budget for Render. **Supabase** (Postgres + Storage + `pg_cron` as the free job scheduler), **Upstash Redis** free tier (rate limits), **Resend** (email). No always-on worker process. See §7.1 and the cost note in §14.6. |
| Delivery workflow     | Git repo on GitHub; feature branches → PR → `dev` → (release PR) → `main`; implemented feature by feature (§12.1). **No co-author trailers or AI/tool attribution** in commits, PR descriptions or repository files.                                                                                                                         |

### What was reviewed

| Source                                         | Status                                                                                   | Notes                                                                                                                                 |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `Brand Summary.txt`                            | Reviewed                                                                                 | Domain, logo idea, "For Mama, Mini and Home", 5 colors, 3 fonts.                                                                      |
| `Mama & Mini — Brand Guidelines.pdf` (5 pages) | Reviewed                                                                                 | Logo spec, voice, 7 colors, typography, visual style, trust strip, copy, category tree with "HHC source", age filter, homepage order. |
| `Mama & Mini — Brand Guideline.docx`           | Reviewed (text extracted)                                                                | Same content as the PDF; no differences found.                                                                                        |
| 6 × `WhatsApp Image 2026-11-20 …jpeg`          | Reviewed                                                                                 | Logo explorations — see conflicts §2.4.                                                                                               |
| `Prompt.txt`                                   | Reviewed                                                                                 | Original brief in the owner's words; calls it a "clothes brand" (conflict §2.4).                                                      |
| 4 reference sites                              | Reviewed in a browser (DOM, CSS keyframes, loaded libraries, first-viewport screenshots) | Motion _feel_ was inferred from code signals and screenshots, not from extended manual interaction.                                   |

---

## 1. Executive recommendation

**MVP in one sentence:** a warm, fast, mobile-first boutique store where a Pakistani mom can find the right product by category, age or budget, trust it (COD, open-and-check, returns, real photo reviews) and place a COD order in under three minutes — backed by an admin that lets a small team confirm, ship and track every order with an immutable timeline and automatic status emails.

### Key decisions

| #   | Decision                 | Recommendation                                                                                                                                                                                                                                                                                                                             | Why                                                                                                                                                       |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Repo strategy            | **One monorepo** (pnpm workspaces + Turborepo) with `apps/storefront`, `apps/admin`, `apps/api` and shared `packages/*`                                                                                                                                                                                                                    | Shared tokens, UI primitives, contracts and generated API client without publishing packages; one CI; atomic cross-app changes.                           |
| D2  | Backend shape            | **NestJS modular monolith deployed as a Vercel Function** (one Express-adapter handler, Nest app instance cached across warm invocations)                                                                                                                                                                                                  | One deployable, clear module boundaries, no extra host. Background work runs through a protected job "tick" endpoint (D7), not a long-running worker.     |
| D3  | Supabase role            | **Postgres + Storage only.** Supabase Auth, Data API (PostgREST) and Realtime are **not used**; Data API disabled/grants revoked; RLS enabled deny-all as defense-in-depth                                                                                                                                                                 | One authorization system (NestJS guards). No second door into the database.                                                                               |
| D4  | Identity & auth          | **NestJS owns identity** for customers and admins: argon2id passwords, short-lived **JWT access tokens** (separate signing keys per audience), opaque rotating refresh tokens stored hashed in `*_sessions` tables                                                                                                                         | Meets the JWT requirement, makes per-login admin email OTP and instant revocation first-class, avoids two competing auth systems.                         |
| D5  | Browser token strategy   | **BFF pattern:** browsers only hold `__Host-` httpOnly Secure cookies issued by the Next.js app; the Next.js server calls the API with `Authorization: Bearer`. The API never reads cookies                                                                                                                                                | No tokens reachable by JavaScript; SSR pages can be authenticated; API stays a clean bearer-token service with no CSRF surface.                           |
| D6  | Data access & migrations | **Drizzle ORM + drizzle-kit SQL migrations** committed to the repo; hand-written SQL allowed for triggers/grants                                                                                                                                                                                                                           | Close-to-SQL control for row locks, CHECK constraints, partial indexes and append-only triggers that inventory and the order timeline depend on.          |
| D7  | Jobs                     | **Transactional outbox table** (`jobs`) + **immediate attempt after commit** via Vercel `waitUntil` + **Supabase `pg_cron` + `pg_net`** calling `POST /v1/internal/jobs/tick` every minute (secret header) to process due/retry jobs with `FOR UPDATE SKIP LOCKED`, time-boxed per invocation. Pure-SQL cleanups run directly in `pg_cron` | Free, no worker host, no lost emails (the job row commits with the status change). Vercel Hobby crons are daily-only, so the scheduler lives in Supabase. |
| D8  | Rate limiting            | `@upstash/ratelimit` on **Upstash Redis** (free tier, via Vercel Marketplace) behind a small `RateLimiter` interface (Postgres fallback implementation if the free quota is outgrown)                                                                                                                                                      | Serverless instances share no memory; Upstash's HTTP client is built for functions.                                                                       |
| D9  | Contracts                | `packages/contracts` (Zod schemas, enums, error codes) used by API validation **and** frontend forms; OpenAPI generated from the API; `packages/api-client` generated from OpenAPI                                                                                                                                                         | No hand-copied models; drift is caught in CI.                                                                                                             |
| D10 | Admin app                | **Separate Next.js app** on `admin.mamaandmini.pk`                                                                                                                                                                                                                                                                                         | Separate cookie scope, stricter CSP/headers, no admin code in storefront bundles, independent deploys.                                                    |
| D11 | Motion                   | **CSS-first, restrained motion**; no scroll hijacking (no Lenis), no scroll-pinned storytelling on shopping paths                                                                                                                                                                                                                          | Mid-range Android performance, accessibility, and conversion.                                                                                             |
| D12 | Search                   | Postgres full-text (`simple` config) + `pg_trgm` fuzzy fallback                                                                                                                                                                                                                                                                            | Enough for a launch catalog; revisit a search engine past ~10k SKUs or on quality complaints.                                                             |
| D13 | Regions                  | Put all three Vercel projects' functions and the Supabase project in **one region chosen by measured latency from Lahore/Karachi** — candidates **Mumbai** (`bom1` / `ap-south-1`), **Singapore** (`sin1` / `ap-southeast-1`), **Frankfurt** (`fra1` / `eu-central-1`)                                                                     | Every authenticated request crosses Next function → API function → Postgres; co-location matters more than raw distance.                                  |
| D14 | Serverless constraints   | Uploads (images, CSVs) go **directly to Supabase Storage via signed upload URLs**, then the API "finalizes" them; DB access uses the Supabase **transaction-mode pooler** (`prepare: false`); long tasks (CSV import) are processed in resumable batches by the tick                                                                       | Vercel Functions have a ~4.5 MB request-body limit, per-invocation duration limits and many short-lived instances (verify current limits at setup).       |

### Deployment topology

| Host                                         | App                                                    | Notes                                                                                                               |
| -------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `www.mamaandmini.pk` (apex redirects to www) | Storefront (Vercel)                                    | Public, indexed.                                                                                                    |
| `admin.mamaandmini.pk`                       | Admin (Vercel)                                         | `noindex`, strict CSP, no third-party scripts.                                                                      |
| `api.mamaandmini.pk`                         | NestJS API (Vercel project, Functions)                 | Server-to-server from both Next apps; public catalog GETs also allowed from the storefront origin (no credentials). |
| —                                            | Supabase project per environment (staging, production) | Postgres + Storage + `pg_cron`/`pg_net` scheduler.                                                                  |
| —                                            | Upstash Redis (free)                                   | Rate-limit counters only.                                                                                           |

Staging = the `dev` branch's Vercel deployments (branch-scoped environment variables pointing at the staging Supabase project); production = `main`.

---

## 2. Brand and reference synthesis

### 2.1 Design direction — "a warm boutique, not a pharmacy and not a bazaar"

- **Canvas:** Cream `#FFF9F4` everywhere; Blush Tint bands for Mama areas, Mint Tint bands for Mini areas and the trust strip. Pink and yellow add warmth; mint stays an accent (guide: avoid the pharmacy look).
- **Three sub-moods, one system:**
  - _Mama_ (Mama Care, Gifts for Mama): blush surfaces, Playfair Display headings, rose accents, calm editorial photography.
  - _Mini_ (Mini World, Shop by Age): mint-tint surfaces, **Fredoka** titles and badges, playful doodles (rattle, teddy, blocks, stars).
  - _Home_ (Home & Living, Kitchen & Dining, Smart Gadgets): cream surfaces, Playfair headings, product-first grids.
- **Signature details (what makes it feel like Mama & Mini, not a template):**
  1. A soft **"dupatta curve"** SVG section edge derived from the logo's scarf wrap, used at most twice per page (hero bottom edge, footer top edge).
  2. Tiny **star/heart doodle dividers** between sections (guide), 24px, decorative (`aria-hidden`).
  3. **Category circles** with blush or mint rings depending on the category's audience.
  4. **Photo-first product cards** on cream, 16px radius, shadow only on hover.
  5. **Elder-sister microcopy** — helpful, honest, never pushy (see §5.10).
- **No gradients** (guide is explicit). Depth comes from tinted surfaces, 1px warm borders and soft plum-tinted shadows.

### 2.2 Motion and interaction patterns from the references

Observed in the reference sites: all four load **Lenis** smooth-scroll and ship `prefers-reduced-motion` CSS; Aesthetics Place and Canary Dental include a "reveal failsafe" keyframe; Canary Dental and Ali Teiseen have skip links; Saddam Burger uses the View Transitions API. Other library usage was not confirmed and is not assumed.

| Pattern (where seen)                                                                                                                            | Verdict for Mama & Mini      | How we use it                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header that hides on scroll-down, reappears on scroll-up, gains a background after the hero (Aesthetics Place, Ali Teiseen)                     | **Adopt**                    | Storefront header; never hides on checkout.                                                                                                                    |
| Mobile fixed bottom action bar with safe-area padding (Aesthetics Place, Saddam Burger, Ali Teiseen)                                            | **Adopt (contextual)**       | Sticky "Add to cart" bar on PDP, "Checkout" on cart, "Place order" on checkout. No global bottom tab bar.                                                      |
| Trust facts directly under the hero (Canary Dental: reviews, insurance, hours)                                                                  | **Adopt**                    | Homepage trust strip in section 2, per the guide.                                                                                                              |
| Question-led section headings ("What brings you in?") (Canary Dental)                                                                           | **Adopt**                    | "What are you shopping for today?", "Who's it for?" — fits the elder-sister voice.                                                                             |
| "What happens next" step lists (Canary Dental first-visit)                                                                                      | **Adopt**                    | "How Cash on Delivery works" (3 steps) on PDP, checkout and confirmation.                                                                                      |
| Sticky in-page sub-navigation (Canary Dental doctor tabs)                                                                                       | **Adopt**                    | Sticky subcategory chip rail on listing pages; section anchors on PDP (desktop).                                                                               |
| Line-by-line headline reveal (char-up / line-up keyframes)                                                                                      | **Adapt**                    | Hero headline only, line-level (not per character), once, ≤600ms.                                                                                              |
| Clip-path image wipe reveals (Aesthetics Place, Ali Teiseen)                                                                                    | **Adapt**                    | Mini World and Mama Care banners only, once per page view.                                                                                                     |
| Reveal failsafe (content visible if JS fails) (Aesthetics Place, Canary Dental)                                                                 | **Adopt as a rule**          | Content is visible by default; JS adds the "pre-reveal" class only when IntersectionObserver exists and motion is allowed.                                     |
| Native `<dialog>` bottom sheets (Ali Teiseen)                                                                                                   | **Adopt (via Radix Dialog)** | Mobile filters, sort, mini-cart, variant picker.                                                                                                               |
| Live status dot ("Open now · until 5 AM") (Saddam Burger)                                                                                       | **Adapt**                    | "WhatsApp support online now" shown only inside configured support hours. Never a fake "live" claim.                                                           |
| Urdu nastaliq accent line (Aesthetics Place)                                                                                                    | **Later**                    | Optional brand accent post-MVP (font cost; needs `lang="ur" dir="rtl"`).                                                                                       |
| Section background colour morphing on scroll (Ali Teiseen)                                                                                      | **Adapt (static)**           | Alternating blush/mint/cream bands; no scroll-driven colour animation.                                                                                         |
| Ticker / marquee (Aesthetics Place)                                                                                                             | **Reject for information**   | Marquees hide content and need pause controls; trust items are a static grid.                                                                                  |
| Lenis smooth scroll (all four)                                                                                                                  | **Reject**                   | Fights native momentum on low-end Android, breaks sticky filters/scroll restoration, adds JS. Native scroll only.                                              |
| Scroll-pinned exploded storytelling, 1.9k–2.5k px pinned sections (Saddam Burger, Aesthetics Place)                                             | **Reject on shopping paths** | Products must be visible quickly; may be used for a one-off campaign page post-MVP.                                                                            |
| First viewport that depends on animation to show content (Saddam Burger and Ali Teiseen screenshots were near-blank 2.5s after load on desktop) | **Reject**                   | Our hero image and headline must be the LCP and visible immediately.                                                                                           |
| Cursor-follow image previews (Saddam Burger, Ali Teiseen)                                                                                       | **Reject**                   | No hover on touch; distracting.                                                                                                                                |
| Full-page transition overlays (Saddam Burger page-out, Ali Teiseen clip overlay)                                                                | **Reject**                   | Adds delay to every navigation; use instant navigation + skeletons.                                                                                            |
| Interactive "face atlas" explorer (Aesthetics Place)                                                                                            | **Adapt**                    | "Who are you shopping for?" selector (Newborn / Toddler / Little Kids / Big Kids / Mama / Home) on the homepage Mini World banner and the Shop-by-Age landing. |

### 2.3 Accessibility and performance constraints that shape the design

Approximate WCAG contrast ratios (computed from the hex values; the token build must re-verify with a checker — see §5.1):

| Pair                                                             | Ratio                | Consequence                                                                 |
| ---------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------- |
| Plum `#3B2A35` on Cream `#FFF9F4`                                | ~12.8:1              | Body text colour. ✓                                                         |
| Plum on Blush `#FFE9EE` / Mint Tint `#E6F6F1` / Yellow `#F8B84E` | ~11.6 / ~12.0 / ~7.6 | Safe for text on tinted bands and on yellow sale badges. ✓                  |
| Rose `#EF5675` text on Cream                                     | ~3.2:1               | **Large text only** (≥24px regular or ≥18.66px bold). Fails for body/links. |
| White text on Rose `#EF5675`                                     | ~3.4:1               | **Fails** for normal-size button labels.                                    |
| Mint `#63C5AE` text on Cream                                     | ~2.0:1               | **Fails** for any text — decorative/background use only.                    |
| White text on Yellow                                             | ~1.8:1               | **Fails** — sale badges use plum text.                                      |

Resolution (needs owner sign-off, see §14): keep the brand hexes for the logo, display headings ≥24px, large decorative fills and tints, and add accessible working shades:

| Token        | Candidate value | Use                                                                             | Approx. ratio                        |
| ------------ | --------------- | ------------------------------------------------------------------------------- | ------------------------------------ |
| `rose-600`   | `#D03456`       | Primary button fill ("Add to cart", "Order now", "Place order") with white text | white on it ~4.9:1; on cream ~4.7:1  |
| `rose-700`   | `#B92A4B`       | Small rose text, prices on sale, rose text on blush                             | on blush ~5.2:1                      |
| `mint-700`   | `#1F7A66`       | Links (guide: mint links), success text, Mini icons                             | on cream ~5.0:1; on mint tint ~4.7:1 |
| `danger-700` | `#B42318`       | Errors (always with icon + text; it sits close to rose)                         | on cream ~6.3:1                      |

Performance constraints: target devices are mid-range Android phones on 4G; the design must work with ≤170 KB gzipped first-load JS per storefront route, ≤150 KB of fonts and a hero image ≤120 KB on mobile (budgets in §13).

### 2.4 Source conflicts and how they are resolved

| #   | Conflict                                                                                                                                                                                                     | Sources                      | Resolution                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | Six logo images don't match the guide's logo (mother-and-baby heart with dupatta, hidden "M", yellow sparkle). Four use sage green + terracotta + forest green; two are an M&M monogram in rose/mint/yellow. | Images vs. guide             | **Confirmed:** guide palette; interim M&M monogram; commission the heart logo + icon-only variant (blush circle) before launch.                                                                                       |
| C2  | Tagline: "Love, Care & Everyday Joys" (guide) vs. "For Mama, Mini and Home" (summary, two images) vs. "Little Joys · Happy Homes" (two images)                                                               | Guide vs. summary vs. images | **Recommend:** tagline = "Love, Care & Everyday Joys" (under logo, footer, emails). "For Mama, Mini and Home" = descriptive positioning line (homepage intro, About, title suffix). Drop "Little Joys · Happy Homes". |
| C3  | One image spells the name "Mama n Mini"                                                                                                                                                                      | Image                        | Always "Mama & Mini" in UI and copy; "MamaAndMini" only in domain and handles.                                                                                                                                        |
| C4  | Prompt.txt calls it a "clothes brand"; the guide is a family lifestyle store where apparel is one subcategory                                                                                                | Prompt vs. guide             | Follow the guide. Apparel is supported through size/colour variants and per-product size charts.                                                                                                                      |
| C5  | Guide lists mint as a "Primary" colour but also says "use mint only for kids and accents"                                                                                                                    | Guide (internal)             | Mint is the Mini-area accent; the global action colour is rose.                                                                                                                                                       |
| C6  | Rose buttons/headings and mint links fail WCAG AA at body size                                                                                                                                               | Guide vs. accessibility      | Accessible working shades (§2.3); brand hexes kept for logo, display type and fills.                                                                                                                                  |
| C7  | Trust strip "under the header on every page" vs. homepage order placing it after the hero                                                                                                                    | Guide (internal)             | Home: full trust strip after the hero. Other pages: a compact one-line trust bar under the header. Checkout and PDP: a trust mini-grid near the buy/place-order action.                                               |
| C8  | "Real Customer Photos in reviews" and the homepage review section cannot be true on day one                                                                                                                  | Guide vs. reality            | Review section stays hidden until ≥6 approved, genuine photo reviews exist (admin setting). No seeded or invented reviews.                                                                                            |
| C9  | Fonts offered as "Playfair Display **or** DM Serif Display" and "Fredoka **or** Baloo 2"                                                                                                                     | Guide                        | **Playfair Display** (variable weights + italic; DM Serif has one weight) and **Fredoka** (variable weights).                                                                                                         |
| C10 | Trust claims (COD, open-and-check, 7-day returns, nationwide delivery, WhatsApp support) are marketing claims                                                                                                | Guide                        | Each claim is an admin toggle and stays off until the business confirms the operation (courier open-parcel policy, return SLA, delivery coverage, staffed WhatsApp hours).                                            |

---

## 3. Personas and key journeys

### 3.1 Personas

| Persona                                        | Context                                                                                        | Needs                                                                  | Design implications                                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Ayesha — first-time mom** (late 20s, Lahore) | Mid-range Android, shops one-handed at night while the baby sleeps, prefers COD, wary of fakes | Trust, quick discovery by age, clear delivery cost/time                | Thumb-zone CTAs, age filter up front, trust near every buy action, no surprises at checkout. |
| **Sana — mom of two** (mid-30s, Karachi)       | Phone first, laptop sometimes; deal-driven                                                     | Under Rs 999, bundles, school supplies, kitchen helpers                | Strong deals entry points, filter by price, fast reorder from history.                       |
| **Gift buyer** (husband, khala, phuppo)        | Buying for a new baby or Eid; may ship to another city                                         | Gift ideas by age/occasion, guest checkout, different delivery address | Gifts & Occasions landing, Shop-by-age, no forced sign-up.                                   |
| **Order agent** (store staff)                  | Laptop at a desk plus phone on the move                                                        | Confirm COD orders by call/WhatsApp, book courier, update status fast  | Saved views, click-to-call/WhatsApp, one-dialog status change, mobile-usable order list.     |
| **Catalog editor** (store staff)               | Laptop                                                                                         | Load HHC products, photos, prices, stock                               | CSV import wizard, bulk-friendly editor, inventory adjustments with reasons.                 |
| **Owner**                                      | Laptop and phone                                                                               | Overview, promos, settings, team, audit                                | Dashboard of "needs attention", permissions, audit log.                                      |

### 3.2 Customer: browse → purchase (mobile)

1. Lands on Home from Instagram/Facebook/Google → hero headline + "Shop Now" visible in the first viewport; trust strip visible on first scroll.
2. Taps a category circle (e.g., Mini World) or "Shop by age → Toddler".
3. Listing page: subcategory chips, "Filter" opens a bottom sheet (age, price, in stock, on sale); "Show 48 products" applies.
4. Taps a product card → PDP: gallery, price/sale/saving, stock status, variant chips, delivery estimate for her city, trust mini-grid, "Ask on WhatsApp".
5. "Add to cart" → button confirms "Added ✓", cart count updates, mini-cart sheet offers "Checkout" or "Keep shopping".
6. Checkout (journey 3.3) → confirmation → status emails → delivery → review request.

**Failure paths designed:** zero filter results (show which filters to remove), out-of-stock variant (disabled chip with reason, similar items), price changed between cart and checkout (explicit review dialog), network loss (form data preserved, retry).

### 3.3 Customer: COD checkout (guest or signed-in)

1. Cart → "Checkout" → minimal checkout header (logo, "Secure COD checkout", WhatsApp help); no site nav.
2. **Contact:** full name, Pakistani mobile (+92, auto-formatted), email (required; typo suggestion "Did you mean gmail.com?"). Returning customers can log in (optional, non-blocking).
3. **Delivery address:** Province → City (searchable, admin-managed list) → Area/locality → House/street → Nearest landmark (optional) → Postal code (optional). Signed-in users pick saved address cards.
4. **Delivery & payment:** standard delivery fee and ETA from the city's shipping zone; **Cash on Delivery** is the only, pre-selected method with a 3-step explainer.
5. **Summary:** items, promo code field, subtotal, discount, delivery, total (all server-computed quote).
6. "Place order · Rs 3,450" → server re-prices, checks stock, applies promo, enforces COD rules, creates the order atomically with an `Idempotency-Key`.
7. Confirmation page (tokenized URL) with order number, "what happens next", tracking link, WhatsApp help, and an optional "create an account with this email" prompt for guests.
8. Emails: "Order placed" immediately; then one per status change.

### 3.4 Customer: account and order lookup

- **Signed-in:** Account → Orders (status pills) → Order detail (customer-visible timeline, items, address, "Cancel order" while `pending_confirmation` or `confirmed`).
- **Guest:** `/track` → order number + phone → same timeline view (no full address shown). Rate-limited.
- **Account basics:** register (name, email, phone, password) → email verification link; login; forgot/reset password; addresses (add/edit/default/delete); profile; wishlist.

### 3.5 Admin: order workflow (order agent)

1. Login (email + password → 6-digit email code when the env flag is on) → Overview shows "12 awaiting confirmation (3 over 2h)".
2. Orders → saved view "Needs confirmation", sorted oldest first; risk flags visible (first order, prior refusals, high value).
3. Opens order → click-to-call / WhatsApp link → customer confirms → "Change status" → `Confirmed` (+ optional message to customer) → email queued; timeline row added.
4. Packs → `Packed`; books courier → `Shipped` (courier + tracking number required) → email with tracking.
5. `Delivered` (COD collected) or `Delivery failed` (reason required) → `Returned` (restock decision per item).
6. Returns within the policy window: `Return requested` → `Returned` → `Refunded` (method + reference recorded).
7. Every step is an immutable timeline event with actor, timestamp, from → to status, internal note, customer message and email delivery state.

### 3.6 Admin: product workflow (catalog editor)

1. **Bulk:** Products → Import → upload HHC CSV → map HHC categories to store categories (mapping saved) → preview rows (create / update / skip / error) → commit → background job → report with downloadable error CSV. Imported products land as **Draft**.
2. **Single:** New product → basics, media (alt text required), pricing (actual price, sale price, optional schedule), options & variants (SKU, stock), category (primary + additional), age groups, flags (Featured, Popular, Mama's Favourite), SEO → Save as Draft → Preview → Publish.
3. **Inventory:** Inventory → filter low stock → "Adjust" (reason + quantity) → ledger entry; history visible per variant.

---

## 4. Information architecture

### 4.1 Storefront page map

| Route                                                                                                                         | Page                                                                                            | Indexed     |
| ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------- |
| `/`                                                                                                                           | Home                                                                                            | ✓           |
| `/c/[...slugPath]`                                                                                                            | Category / subcategory listing (e.g., `/c/mini-world/toys-and-games`)                           | ✓           |
| `/collections/[slug]`                                                                                                         | Campaign & deal landing (Under Rs 999, New Arrivals, Bestsellers, Bundle Offers, Eid & Ramadan) | ✓           |
| `/age/[group]`                                                                                                                | Shop-by-age landing (`newborn`, `toddler`, `little-kids`, `big-kids`)                           | ✓           |
| `/p/[slug]`                                                                                                                   | Product detail                                                                                  | ✓           |
| `/search?q=`                                                                                                                  | Search results                                                                                  | ✗ (noindex) |
| `/cart`                                                                                                                       | Cart                                                                                            | ✗           |
| `/checkout`                                                                                                                   | Single-page COD checkout                                                                        | ✗           |
| `/order/[orderNumber]/confirmation?t=`                                                                                        | Confirmation (signed token)                                                                     | ✗           |
| `/track`                                                                                                                      | Order lookup (order number + phone)                                                             | ✗           |
| `/account/login`, `/account/register`, `/account/forgot-password`, `/account/reset-password`, `/account/verify-email`         | Auth                                                                                            | ✗           |
| `/account`, `/account/orders`, `/account/orders/[orderNumber]`, `/account/addresses`, `/account/profile`, `/account/wishlist` | Account                                                                                         | ✗           |
| `/about`, `/help`, `/delivery`, `/returns`, `/cash-on-delivery`, `/contact`, `/privacy`, `/terms`                             | Content & policy                                                                                | ✓           |
| `not-found`, `error`, maintenance                                                                                             | System                                                                                          | ✗           |

**Global navigation:** announcement bar (admin-managed, dismissible) → header (logo, 7-category mega menu, search, account, wishlist, cart) → compact trust bar (non-home pages) → content → footer (plum; Shop / Help / About / Contact columns; prominent WhatsApp button with hours; COD badge; tagline).

**Category tree (seeded from the guide, admin-editable, max depth 3):** Mini World → Toys & Games (Educational, Soft, RC & Battery, Outdoor Play), Baby Care (Feeding & Bottle Warmers, Bath & Hygiene, Diapering, Baby Safety), Kids Accessories, Kids & Baby Wear (Newborn, Toddler, Kids), School & Creativity · Mama Care → Skincare & Beauty Tools, Hair Care & Styling, Wellness & Relief, Maternity & Nursing · Home & Living → Home Décor, Storage & Organizers, Bedding & Bath, Cleaning Helpers · Kitchen & Dining → Smart Kitchen Gadgets, Cooking & Baking, Food Storage & Containers, Serveware & Tea Time · Smart Gadgets → Mini Appliances, Personal Care Electronics, Mobile & Audio Accessories, LED & Smart Lights · Gifts & Occasions → Gifts for Mama, Gifts for Kids, Eid & Ramadan / Islamic Essentials, Birthday & Party Décor · **Deals** → implemented as **collections** (rule-based: Under Rs 999 = effective price < 1,000; New Arrivals = published ≤30 days; Bestsellers = Popular flag or top sellers 30 days; Bundle Offers = manual).

### 4.2 Admin navigation / module map

| Group     | Module                                                                                                  | MVP |
| --------- | ------------------------------------------------------------------------------------------------------- | --- |
| —         | Overview (dashboard)                                                                                    | ✓   |
| Sales     | Orders (saved views: Needs confirmation · To pack · Shipped · Delivered · Problems · All), Order detail | ✓   |
| Sales     | Customers, Customer detail                                                                              | ✓   |
| Catalog   | Products, Product editor, **Import (HHC CSV)**                                                          | ✓   |
| Catalog   | Inventory (levels, low stock, adjustments, movement history)                                            | ✓   |
| Catalog   | Categories (tree)                                                                                       | ✓   |
| Catalog   | Collections (manual + rule-based)                                                                       | ✓   |
| Marketing | Promo codes                                                                                             | ✓   |
| Marketing | Homepage & banners (hero slides, Mini/Mama banners, announcement bar)                                   | ✓   |
| Marketing | Reviews (moderation queue)                                                                              | ✓   |
| Store     | Shipping (countries, provinces, cities, zones & rates)                                                  | ✓   |
| Store     | Settings (store profile, checkout & COD rules, trust claims, notifications, SEO defaults)               | ✓   |
| Admin     | Team (users, invites, roles, sessions)                                                                  | ✓   |
| Admin     | Audit log                                                                                               | ✓   |
| Personal  | My account (password, active sessions)                                                                  | ✓   |
| Later     | Reports, abandoned carts, courier integrations, WhatsApp/SMS notifications                              | ✗   |

---

## 5. UI/UX specification

### 5.1 Design system (tokens live in `packages/design-tokens`)

Tokens are defined once (TypeScript source) and built into CSS custom properties plus a Tailwind v4 `@theme` file imported by both apps. Three layers: **primitives** (`rose-500`), **semantic** (`action-primary`, `surface-mama`), **component** (only where needed, e.g., `button-height-lg`). App code may only use semantic tokens; raw hex values in app code fail lint (§7.6).

**Colour**

| Semantic token                                      | Value                                                                  | Notes                                                                        |
| --------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `bg-canvas`                                         | Cream `#FFF9F4`                                                        | Page background (storefront).                                                |
| `bg-surface`                                        | `#FFFFFF`                                                              | Cards, inputs, dialogs.                                                      |
| `bg-mama` / `bg-mini`                               | Blush `#FFE9EE` / Mint Tint `#E6F6F1`                                  | Section bands, category rings.                                               |
| `bg-deal`                                           | `#FEF3DC` (yellow tint)                                                | Deals bands, warning tint.                                                   |
| `text-primary` / `text-muted`                       | Plum `#3B2A35` / `#6E5A66` (verify ≥4.5:1 on cream)                    | Muted for meta text only.                                                    |
| `text-inverse`                                      | Cream                                                                  | Footer and dark surfaces.                                                    |
| `action-primary` / `-hover` / `-pressed`            | `rose-600` / `rose-700` / `#A02441`                                    | All purchase actions.                                                        |
| `brand-rose`                                        | `#EF5675`                                                              | Logo, display headings ≥24px, decorative fills.                              |
| `brand-mint`                                        | `#63C5AE`                                                              | Illustrations, rings, icon fills on tint (non-text).                         |
| `brand-yellow`                                      | `#F8B84E`                                                              | Sale/bestseller badges (plum text), rating stars (always with numeric text). |
| `link`                                              | `mint-700`                                                             | Underlined.                                                                  |
| `border-subtle` / `border-strong`                   | `#F0E2DA` / `#D9C4BB`                                                  | Warm 1px borders; inputs use strong.                                         |
| `focus-ring`                                        | Plum, 2px, 2px offset (cream gap)                                      | Identical in storefront and admin.                                           |
| `status-success` / `-warning` / `-danger` / `-info` | `mint-700` / `#8A5A00` on `bg-deal` / `danger-700` / plum on `#F3EEF1` | Always paired with an icon and text label.                                   |

No dark mode at MVP for either app (brand is cream-based); tokens are structured so an admin dark theme can be added later.

**Typography** (self-hosted via `next/font`, `display: swap`, Latin subset)

| Role                  | Font             | Mobile → Desktop (fluid `clamp`)              | Weight / line-height  |
| --------------------- | ---------------- | --------------------------------------------- | --------------------- |
| Display (hero)        | Playfair Display | 34 → 60px                                     | 600 / 1.1             |
| H1                    | Playfair Display | 28 → 44px                                     | 600 / 1.15            |
| H2 (section)          | Playfair Display | 24 → 34px                                     | 600 / 1.2             |
| H3 (card/section sub) | Poppins          | 18 → 20px                                     | 600 / 1.3             |
| Mini title / badge    | Fredoka          | 24 → 40px (titles), 12–14px (badges)          | 600 / 1.15            |
| Body                  | Poppins          | 16px                                          | 400 / 1.6             |
| Small / meta          | Poppins          | 14px (min 13px admin tables, 12px legal only) | 400 / 1.5             |
| Price                 | Poppins          | 18–20px (PDP 24px)                            | 600, tabular numerals |
| Button                | Poppins          | 16px (admin 14px)                             | 600                   |

Rules: Playfair only at ≥24px (hairlines blur on low-DPI screens); product card titles use Poppins; Poppins limited to 400/500/600 files; total font payload ≤150 KB; inputs ≥16px to prevent iOS zoom; text measure ≤70ch.

**Spacing, grid, containers, breakpoints**

- Spacing scale (4px base): 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128. Section padding: 48–64px mobile, 80px tablet, 96–128px desktop.
- Breakpoints (Tailwind): `sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536. Device classes: **mobile** 320–767 (design at 360 and 390), **tablet** 768–1023, **laptop** 1024–1439 (design at 1280 and 1366), **wide** ≥1440 (design at 1440 and 1920).
- Grid: mobile 4 columns / 16px gutters / 16px margins; tablet 8 / 24 / 32; laptop+ 12 / 24–32 / auto.
- Containers: `content` max 1280px, `wide` max 1440px (hero, banners), `narrow` max 720px (text pages, checkout forms on tablet), `auth` max 440px.

**Radii, elevation, icons, z-index**

- Radii: `sm` 8 (badges, admin inputs), `md` 12 (inputs), `lg` 16 (cards, images, dialogs — brand default), `xl` 24 (banners, sheets' top corners), `full` (primary CTAs, chips, category circles).
- Elevation (plum-tinted, never black): `e1` `0 1px 2px rgb(59 42 53 / .06)`; `e2` `0 4px 16px rgb(59 42 53 / .08)` (hover, sticky bars); `e3` `0 12px 32px rgb(59 42 53 / .12)` (dialogs, menus). Cards rest flat with a 1px border; shadow appears on hover/focus.
- Icons: **Lucide** (rounded line, 1.75px stroke, 20/24px), wrapped in one `Icon` component. A custom doodle set (star, heart, rattle, teddy, bottle, blocks, teacup, house, cloud) as SVG, decorative only. WhatsApp mark per WhatsApp brand rules.
- Z-index scale: header 40, sticky bars 45, drawer/sheet 50, toast 60, dialog 70.

### 5.2 Core component specifications

**Buttons** — variants: `primary` (rose-600 fill, white text, full radius), `secondary` (white fill, plum 1.5px border), `ghost` (text only), `danger` (danger-700), `whatsapp` (white pill, WhatsApp icon, plum text). Sizes: `lg` 52px (mobile primary CTAs), `md` 44px (default), `sm` 36px (admin dense only; touch hit area still 44px via padding). States: hover (pressed colour, 1px lift, 120ms), active (scale .98), focus-visible (token ring), loading (spinner replaces leading icon, label stays, width locked, `aria-busy`), disabled (muted fill `#EADFD8`, plum-400 text, `aria-disabled`, and a visible reason nearby — never colour/opacity alone). One primary button per view region.

**Form controls** — label always above (never placeholder-only); helper text below; error text below with icon, linked by `aria-describedby`; input height 48px storefront / 40px admin; 12px radius; white fill; strong border → plum border + ring on focus; success check only for async-validated fields (e.g., promo). Specialised: `PhoneInputPK` (fixed "+92" prefix, accepts `0300 1234567`, `+92 300 1234567`, `923001234567`, normalises to E.164, `inputmode="tel"`, `autocomplete="tel"`); `EmailInput` (typo suggestion as a tappable hint, not a block); `CityCombobox` (type-ahead; full-screen sheet with search on mobile); `QuantityStepper` (44px buttons, typed input clamps to stock); `OtpInput` (single input, `autocomplete="one-time-code"`, numeric, paste-friendly). Validation timing: on blur, then live once a field has shown an error; on submit, an **error summary** at the top lists linked errors and receives focus.

**Overlays** — built on Radix primitives in `packages/ui`: `Dialog` (centered, max 480/640px; destructive confirmations always use this, with explicit labels like "Cancel order MM-10234"), `Sheet` (mobile bottom sheet max 90dvh with sticky footer actions and a 44px close button; tablet/desktop side drawer 400–440px), `Popover`, `Tooltip` (never the only place information lives), `Toast` (bottom-center mobile above sticky bars, bottom-right desktop; 5s auto-dismiss for success/info; errors persist; `aria-live="polite"`).

### 5.3 Motion rules

| Token           | Duration  | Use                                             |
| --------------- | --------- | ----------------------------------------------- |
| `motion-micro`  | 120–160ms | Hover, press, toggle, heart fill                |
| `motion-small`  | 200–240ms | Dropdowns, toasts, chip changes                 |
| `motion-medium` | 300–360ms | Sheets, drawers, mini-cart                      |
| `motion-large`  | 500–600ms | Hero intro and banner wipes, once per page view |

- Easing: enter `cubic-bezier(0.16, 1, 0.3, 1)`; exit `cubic-bezier(0.7, 0, 0.84, 0)`; exits are ~30% shorter than enters.
- Animate only `transform` and `opacity` (plus `clip-path` for the two banner wipes). No animation may delay input or navigation.
- Scroll reveals: fade + 16px rise, once, at 15% visibility, stagger 60ms, max 6 items; content visible by default without JS (failsafe).
- Signature micro-interactions: **Add to cart** → label morphs to "Added ✓" for 1.2s, cart badge pops (scale 1→1.15→1, 300ms), mini-cart opens; **Wishlist** → heart fills with a 3-doodle-heart burst (400ms); **Order placed** → one celebratory doodle animation (600ms) on the confirmation page.
- Implementation: CSS transitions/keyframes + a tiny IntersectionObserver hook. No Lenis; no heavy animation library on storefront routes. If a gesture/spring is truly needed later, load `motion` with `LazyMotion` only inside that client component.
- **Reduced motion** (`prefers-reduced-motion: reduce`): no reveals (content shown), no wipes/bursts/scale, sheets fade only (≤150ms), no autoplay anywhere, smooth anchor scrolling off.
- No autoplaying carousels. Hero slides (max 3) are manual with arrows, dots and swipe.
- View Transitions (listing → PDP image morph) only as progressive enhancement if stable in the chosen Next.js version; otherwise skipped.

### 5.4 Storefront page layouts and interactions

**Header**

- _Mobile:_ 56px row — menu (44px) left, logo centered (32px tall), search + cart (badge) right. On Home and listings a full-width search field (48px) sits under it and collapses into the icon after scrolling. Hides on scroll-down after 120px, reappears on scroll-up. Compact trust bar (32px, horizontally scrollable chips) below on non-home pages.
- _Tablet:_ logo left, inline search (flex), account/wishlist/cart right; category pill row (48px, horizontal scroll) below.
- _Laptop/wide:_ logo left, search centered (max 560px), icons right with text labels at ≥1280. Second row: 7 categories; **mega menu** opens on hover-intent (150ms) **and** on click/Enter/Space; Esc closes and returns focus; panel shows subcategory columns, a featured image tile and Shop-by-Age chips (Mini World).
- _Mobile nav drawer:_ left sheet (88vw, max 400px): search, category accordion, Shop-by-Age chips, Track order, Help, WhatsApp; account at the bottom.
- _Checkout header:_ logo, "Secure COD checkout", WhatsApp help — no navigation.

**Homepage (guide order)**

1. **Hero** — Mobile: lifestyle image first (4:5, priority-loaded, ≤120 KB AVIF), then "Everything Mama loves, and everything Mini needs." (Display), one supporting line, full-width "Shop Now" + secondary "Shop by age". Desktop: 5/12 text + 7/12 image, max 78vh tall so the trust strip peeks above the fold. Up to 3 admin-managed slides, manual only. Dupatta-curve bottom edge.
2. **Trust strip** — mint-tint band; up to 6 enabled claims, icon + two-line label, each linking to its policy page. 3×2 grid mobile, 3×2 tablet, 6×1 desktop.
3. **Category circles** — "What are you shopping for today?" 7 circles (96px mobile, 128px desktop) with blush/mint rings; mobile scroll-snap row showing 3.5 circles (the peek signals scroll); desktop single row.
4. **Bestsellers** — header + "View all"; mobile scroll-snap row showing 2.2 cards; desktop 4 cards with prev/next buttons (keyboard reachable).
5. **Mini World banner** — full-bleed mint tint, Fredoka title, the "Who are you shopping for?" age selector (Newborn, Toddler, Little Kids, Big Kids) as illustrated chips, CTA; clip-path wipe once.
6. **Mama Care banner** — blush band, mirrored layout, Playfair title, CTA.
7. **Under Rs 999** — yellow-tint header badge, product row as in 4, "See all deals".
8. **Customer photo reviews** — shown only when ≥6 approved photo reviews exist; cards with photo, stars + numeric rating, first name + city, product link, "Verified purchase"; tap opens a review dialog.
9. **Footer** — plum background; WhatsApp button with support hours; accordion columns on mobile; tagline; COD badge.

- A floating WhatsApp button (56px, bottom-right, safe-area aware) appears on Home, listings and content pages; hidden on PDP (inline "Ask on WhatsApp" instead), cart and checkout to avoid colliding with sticky bars.

**Listing pages (category, collection, age, search)**

- Breadcrumb → title + two-line intro (expandable) → subcategory chip rail (sticky under the header while scrolling) → toolbar: "Filter (n)" + Sort + result count → active filter chips with "Clear all" → grid.
- Filters: subcategory, age group, price (presets Under 999 / 1,000–2,499 / 2,500–4,999 / 5,000+ and custom min–max), in stock, on sale, rating 4★+ (once reviews exist), and category-specific attributes (size, colour for apparel). Facet counts shown; zero-count options disabled with count "(0)".
- _Mobile:_ Filter opens a full-height bottom sheet with accordion sections and a sticky footer "Clear" + "Show 128 products" (live count); applies on tap. Sort opens a small radio sheet.
- _Tablet:_ same controls in a 400px right drawer; 3-column grid.
- _Laptop:_ sticky left sidebar (264px, independent scroll), filters apply instantly (300ms debounce) with URL updates; 3 columns at 1024–1279, 4 at ≥1280; wide screens stay at 4 columns inside the 1440px container (bigger images, not more columns).
- State lives in the URL (`?age=toddler&price=0-999&sort=bestselling&page=2`): shareable, back/forward works, server-rendered.
- Loading: 24 products per page; server-rendered numbered pages for SEO plus a "Load more" button that appends the next page and updates the URL. No infinite scroll (keeps the footer reachable, accessible and memory-friendly).
- **Product card:** 1:1 image on cream (second image cross-fades on desktop hover); wishlist heart (44px target) top-right; max two badges top-left (Sale −20% yellow, New, Bestseller, Out of stock); title (2-line clamp, Poppins 15/500); rating + count when present; price (sale price plum 600 + struck compare-at muted + "Save Rs 300"); quick add — "Add" for single-variant products, variant picker sheet for multi-variant. Hover: 2px lift + `e2`.
- Empty state: "No matches for these filters" + removable chips for each active filter + popular categories.

**Product detail page (PDP)**

- _Mobile order:_ compact back link ("‹ Toys & Games") → swipeable gallery (scroll-snap, dots + "1/6", tap → full-screen lightbox with pinch-zoom) → title → rating link → price block (sale price, compare-at, "You save Rs 300 (20%)") → stock status ("In stock" / "Only 3 left" — real stock only / "Out of stock") → variant chips (44px; unavailable combinations disabled with a reason; size chart link for apparel) → quantity → **Add to cart** (primary, full width) + **Order now** (secondary: adds and goes to checkout) → delivery estimate ("Delivery to Lahore: 2–4 days · Rs 200 · Free over Rs 3,000", city changeable and remembered) → trust mini-grid (enabled claims) → "Ask about this product on WhatsApp" (prefilled message with product name and link) → accordions: Description, Details (age suitability, material, dimensions, in the box), Delivery & returns, Reviews → "Complete the set" / "You may also like" rows.
- Sticky bottom buy bar appears when the main Add to cart scrolls out of view: price + Add to cart. If no variant is chosen, tapping scrolls to the selector and shows "Choose a size first".
- _Tablet portrait:_ as mobile with a 2-up thumbnail strip. _Laptop+:_ gallery 7/12 (vertical thumbnails + main image, click opens lightbox) and buy box 5/12, **sticky** while the gallery scrolls; below, a sticky in-page nav (Description · Details · Delivery & returns · Reviews).
- States: skeleton matching the layout; out of stock (buttons disabled with label, similar items shown); archived product → 301 to its category; not found → 404 with search and popular categories.

**Cart**

- _Mini-cart:_ right drawer 420px (desktop) / bottom sheet (mobile): lines, subtotal, free-delivery progress ("Add Rs 450 more for free delivery") when a threshold exists, "Checkout" primary, "View cart".
- _Cart page:_ mobile list (80px image, title, variant, price, stepper, remove with 5s Undo toast); totals below with a sticky "Checkout · Rs 3,450" bar. Desktop 8/4 split with sticky summary. Promo field shared with checkout.
- Stock reconciliation on every cart load/quote: reduced quantities explained inline ("Only 2 left — we've updated your quantity"); unavailable items moved to "No longer available" and excluded from totals.
- Empty: doodle illustration, "Your cart is waiting for something lovely", Bestsellers row.

**Checkout (COD)** — see journey §3.3. Layout: _mobile_ single column with a collapsible "Show order summary ▾ Rs 3,450" at the top, sections stacked, totals repeated above a sticky "Place order · Rs 3,450" bar; _tablet_ single centered column (720px); _laptop+_ 7/5 split with sticky summary on the right.

- Field-level validation + top error summary; phone/email normalisation; city list filtered by province; shipping fee recalculated when city changes.
- Place order: disabled only while submitting ("Placing your order…" + spinner), double-tap safe (idempotency key), form state preserved on failure.
- Designed error states: **price changed** (dialog listing old → new values, "Review and continue"), **out of stock** (inline per line with adjust/remove), **COD limit exceeded** (explains the limit and offers WhatsApp help), **too many attempts** (calm message, retry time), **network** (retry without data loss).
- Invisible Cloudflare Turnstile challenge on guest order placement.

**Order confirmation** — "Thank you, Ayesha! Order MM-10234 is placed." + check/doodle celebration once; "What happens next" (1. We'll call or WhatsApp you to confirm within the configured window, 2. We pack and ship, 3. Pay cash when it arrives — open and check first if that claim is enabled); summary; address; "Track your order"; WhatsApp help; guest → "Save your details: create a password" (email prefilled).

**Account & tracking** — centered 440px auth cards with show-password toggle and live password rules; Orders list as cards (status pill, date, total, thumbnails, "Reorder" post-MVP); Order detail with a customer-friendly timeline (internal notes never shown); Addresses as cards with add/edit in a sheet/dialog, set default, delete with confirm; Profile (email change requires re-verification); Wishlist grid. `/track` shows the same timeline after order number + phone match, with no full address.

### 5.5 Admin layouts and interactions

**Visual language:** same tokens, quieter. White surfaces on a light warm-grey canvas, plum text, rose only for primary actions, semantic status colours; Poppins throughout (Playfair only on the login screen and the Overview greeting). Density: table rows 48px (comfortable) with a 40px compact toggle; 14px table text.

**Shell**

| Width     | Navigation                                          | Top bar                                                                                                                                             |
| --------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| ≥1280     | Left sidebar 248px, collapsible to a 72px icon rail | Global search (⌘/Ctrl+K: orders by number/phone, products by title/SKU, customers by email/phone), environment badge (STAGING in yellow), user menu |
| 1024–1279 | Icon rail by default, expands on demand             | Same                                                                                                                                                |
| 768–1023  | Hidden; hamburger opens an overlay drawer           | Same, search as icon                                                                                                                                |
| <768      | Bottom tab bar: Overview · Orders · Products · More | Title + search icon                                                                                                                                 |

**Overview:** KPI tiles (Orders today, **Awaiting confirmation** (links to view), Booked value today/7d, Delivered value 7d, Cancel + refusal rate 30d, Low-stock SKUs); orders-per-day bar chart (14/30 days); top products 7d; **Needs attention** list (awaiting confirmation beyond SLA, shipped >7 days, low stock, pending reviews, failed emails, import errors). New store → setup checklist (add products, set shipping rates, set WhatsApp number, verify email domain, create first promo). All times Asia/Karachi.

**Orders list:** saved-view tabs with counts; filters (date range, city, status, promo used, risk flagged) and search; columns: select, Order #, Placed, Customer (name + masked phone), City, Items, Total, Status pill, Risk icon, Time in status (amber past SLA). Bulk actions: CSV export for courier booking; bulk "Confirmed → Packed" with a confirmation dialog listing the affected orders. Pagination 25/50/100 with total count. _Tablet:_ priority columns only (Order #, Customer, Total, Status, Time in status). _Mobile:_ card list (order #, status, name, city, total, age) — tables are never squeezed onto phones.

**Order detail:** _Desktop_ 8/4 split. Left: items (snapshot), totals, **timeline** (icon, "Confirmed → Packed", actor name + role, absolute PKT time + relative, internal note, customer message, email chip Queued/Sent/Delivered/Bounced/Failed with "Resend"). Right (sticky): **Status card** with "Change status" → dialog showing only allowed next statuses, required internal note for cancel/failed/return, optional "Message to customer" with email preview, courier + tracking required for Shipped; Customer card (click-to-call, WhatsApp link, email, order count, flags); Address card (copy for courier booking; edit allowed before Shipped, audited); Risk card (first order, prior refusals for this phone, high value, duplicate within 30 min). _Mobile:_ single column with a sticky "Change status" button. Concurrent edits: stale version → "Updated by Sara 1 min ago — refresh to see changes."

**Products list and editor:** list with image, title, SKUs, category, price/sale, stock (red 0, amber low), status, flags, updated; filters (status, category, stock level, flags); mobile card list. Editor = full page: main column (Basics, rich description, Media with drag-drop/reorder and required alt text, Pricing with live discount %, Options & Variants matrix with SKU/price/sale/stock/barcode/active, SEO with character counters and a search-snippet preview) + right column (Status Draft/Active/Archived, Organization: primary category tree-select showing the full path, additional categories, collections, age groups, tags; Merchandising flags: Featured, Popular, Mama's Favourite; Shipping weight). Sticky save bar ("Unsaved changes · Discard · Save"), leave-page guard, top error summary. On mobile the variant matrix becomes per-variant cards. Initial stock on create writes an `initial_stock` ledger entry; later stock changes only via Inventory adjustments.

**HHC CSV import wizard:** 1 Upload (CSV ≤10 MB, template download) → 2 Column mapping (auto-matched, remembered) → 3 Category mapping (each HHC category → store category; saved mappings reused) → 4 Validation preview (create / update by SKU / skip / error, with row messages; filter by outcome) → 5 Commit (background job with progress) → 6 Report (counts, downloadable error CSV). Dry-run is the default; imported products are Draft; the CSV is uploaded straight to private storage and processed in resumable batches by the jobs tick; image URLs are fetched under SSRF controls (§10).

**Inventory:** variant table (SKU, product, on hand, low-stock threshold, last movement); low-stock filter; "Adjust" dialog (type: Restock / Correction / Damage / Return-to-stock; signed quantity; required note) → ledger row; per-variant history (immutable); CSV export.

**Categories:** tree with drag-and-drop reorder **plus** keyboard alternatives (Move up/down, "Move to…" dialog); add child; edit name/slug/image/description/SEO/visibility; delete only when empty (else "hide" or reassign products); max depth 3 enforced with an inline explanation. Mobile: indented list with an actions menu.

**Promo codes:** list (code, type, value, status Active/Scheduled/Expired/Disabled, usage x/y, dates); editor with a live plain-language summary ("10% off orders over Rs 2,000, max Rs 500 off, until 30 Dec, one use per customer").

**Customers:** list (name, email, masked phone, orders, delivered spend, last order, flags); detail (profile, addresses, orders, internal notes, actions: disable account, block COD with reason, sign out everywhere). PII masked in lists; full values shown to permitted roles in context; reveals of exported PII are audit-logged.

**Shipping:** countries (Pakistan enabled; others disabled with "International shipping is not available"; enabling a country is blocked until it has regions, cities and an active zone rate — see §6); provinces/territories and cities (CSV import for cities); zones & rates (fee, free-over threshold, ETA range, COD max order value).

**Login & verification:** centered card; email + password → "Check your email" step with OTP input, masked email, expiry countdown ("Code expires in 9:41"), "Resend code (available in 0:45)", "Use a different account"; clear states for wrong code (attempts left), expired, locked.

### 5.6 Responsive behaviour matrix

| Element            | Mobile (320–767)                                           | Tablet (768–1023)                | Laptop (1024–1439)         | Wide (≥1440)         |
| ------------------ | ---------------------------------------------------------- | -------------------------------- | -------------------------- | -------------------- |
| Storefront header  | 56px, centered logo, hide-on-scroll                        | Inline search, category pill row | Full search + mega menu    | Same, 1440 container |
| Trust strip (home) | 3×2 grid                                                   | 3×2                              | 6×1                        | 6×1                  |
| Category circles   | Scroll-snap row (3.5 visible)                              | Row of 5 + scroll                | 7 in a row                 | 7 in a row, larger   |
| Product grid       | 2 columns                                                  | 3                                | 3 → 4 at 1280              | 4 (bigger cards)     |
| Filters            | Bottom sheet, apply on tap                                 | Right drawer                     | Sticky sidebar, live apply | Same                 |
| PDP                | Stacked + sticky buy bar                                   | Stacked, 2-up thumbs             | 7/5 split, sticky buy box  | Same, capped width   |
| Cart               | List + sticky checkout bar                                 | Single column                    | 8/4 split                  | Same                 |
| Checkout           | Single column, collapsible summary, sticky place-order bar | Centered 720px column            | 7/5 split, sticky summary  | Same                 |
| Dialogs            | Bottom sheets (destructive = centered dialog)              | Centered dialog / side drawer    | Same                       | Same                 |
| Toasts             | Bottom-center above sticky bars                            | Bottom-center                    | Bottom-right               | Bottom-right         |
| Footer             | Accordions                                                 | 2 columns                        | 4 columns                  | 4 columns            |
| Admin nav          | Bottom tabs + "More"                                       | Overlay drawer                   | Icon rail                  | Full sidebar         |
| Admin tables       | Card lists                                                 | Priority columns                 | All columns                | All columns, wider   |
| Admin forms        | Single column, sticky save                                 | Single column                    | Main + side column         | Same                 |

### 5.7 State design (every key journey)

| State            | Pattern                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Loading (page)   | Skeletons that match the final layout (no layout shift); no full-page spinners.                                                     |
| Loading (action) | Inline button spinner with the label kept; optimistic UI only for wishlist and cart quantity (rolled back with a toast on failure). |
| Empty            | Doodle illustration + one helpful sentence + one clear next action (cart, wishlist, orders, search, admin lists).                   |
| Error (field)    | Inline message + icon + error summary on submit.                                                                                    |
| Error (page/API) | Friendly title, what to try, Retry, WhatsApp help; shows a short support reference (request ID).                                    |
| Success          | Toast for small actions; inline confirmation for consequential ones (order placed, status changed).                                 |
| Disabled         | Muted styling + a visible reason ("Choose a size first", "Out of stock").                                                           |
| Offline          | Banner "You're offline — we'll keep your cart"; mutating actions disabled with reason.                                              |

### 5.8 Component inventory

| Layer                      | Components                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Shared — `packages/ui`** | Button, IconButton, Link, Icon, Field (label/hint/error), Input, Textarea, Select (native), Combobox, Checkbox, RadioGroup, Switch, PhoneInputPK, EmailInput, OtpInput, QuantityStepper, FormErrorSummary, Dialog, ConfirmDialog, Sheet, Popover, Tooltip, Toast, Tabs, Accordion, Badge, StatusPill (order statuses), Skeleton, Spinner, EmptyState, ErrorState, Pagination, Breadcrumb, Price (formatPKR, sale/compare), Rating (stars + numeric), Image (rendition picker + fallback), AddressFields (presentational), SkipLink, VisuallyHidden |
| **Storefront only**        | Header, MegaMenu, MobileNav, AnnouncementBar, TrustStrip, TrustBar, CategoryCircle, AgeSelector, ProductCard, ProductGrid, ProductRow, FilterPanel/FilterSheet, SortMenu, ActiveFilterChips, Gallery/Lightbox, VariantSelector, SizeChart, DeliveryEstimate, StickyBuyBar, MiniCart, CartLine, OrderSummary, PromoCodeField, CheckoutSection, CustomerOrderTimeline, ReviewCard, ReviewPhotoGrid, Banner (Mama/Mini), DoodleDivider, DupattaCurve, WhatsAppButton/FAB                                                                              |
| **Admin only**             | AppShell, Sidebar, TopBar, CommandSearch, DataTable (TanStack; card mode on mobile), FilterBar, SavedViewTabs, KpiTile, BarChart wrapper, PageHeader, FormSection, StickySaveBar, ImageUploader, VariantMatrix, CategoryTree, CategoryTreeSelect, StatusChangeDialog, AdminOrderTimeline, DiffViewer, ImportWizard, PermissionGate (UX only — never security)                                                                                                                                                                                      |

**Must stay consistent across both apps:** tokens, focus ring, field anatomy and validation copy, dialog/sheet/toast behaviour, order status vocabulary and colours (customer labels may be friendlier: `pending_confirmation` = "Order placed — confirming"), money format **"Rs 1,299"** (one `formatPKR` in `packages/utils`), dates "20 Nov 2026, 3:45 pm" in Asia/Karachi.

**Promotion rule:** a component moves into `packages/ui` only when both apps need it; otherwise it stays in the app's feature folder.

### 5.9 Accessibility requirements (WCAG 2.2 AA)

- Keyboard: every interaction reachable and operable; visible focus ring; skip link; logical focus order; menus/dialogs/sheets trap focus, close on Esc and return focus to the trigger.
- Targets: ≥44×44px for all touch controls on storefront and admin mobile (exceeds the 24px AA minimum).
- Semantics: landmarks, one H1 per page, ordered headings, labelled forms, `aria-live` for cart count, toasts and filter result counts.
- Colour: AA contrast for text (4.5:1) and UI boundaries (3:1); status never by colour alone; stars always paired with numeric rating.
- Reflow at 320px and 200% zoom without horizontal scrolling; text spacing overrides don't break layouts.
- Authentication (WCAG 3.3.8): paste allowed in password and OTP fields; no puzzles (Turnstile is non-interactive by default).
- Media: alt text required for product images (admin enforces; decorative toggle for banner art); review photos get generated alt "Customer photo of {product}" plus reviewer text.
- `lang="en-PK"`; any Urdu text marked `lang="ur" dir="rtl"`.

### 5.10 Voice and microcopy (elder sister: warm, honest, never pushy)

- Explain, don't scold: "That code has expired — try another, or check today's deals."
- No dark patterns: no fake scarcity or countdowns, no fake "12 people viewing", no pre-ticked marketing boxes, no confirmshaming. "Only 3 left" appears only when stock ≤ the low-stock threshold.
- Be specific about money and time: "Delivery to Karachi: 2–4 days · Rs 200."
- Copy lives in one messages file per app (eases a future Urdu translation without building i18n now).

### 5.11 Design process and visual QA

**Process (early, not at the end):** (1) mobile-first wireframes at 360/390 for Home, Listing, PDP, Cart, Checkout, Confirmation, Account, Track and admin Shell, Orders list/detail, Product editor, Import; (2) Figma design system mirroring the token names; (3) hi-fi designs for those screens at 390, 768, 1280, 1440; (4) clickable checkout prototype tested with 5 target moms (remote) — target: ≥4/5 complete "find a toddler toy under Rs 999 and place a COD order" unaided; (5) iterate, then build.

**Visual QA gate (before each release):**

| Check                  | Method                                                                                                        | Pass criterion                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| No horizontal overflow | Playwright script at 320, 360, 390, 768, 1024, 1280, 1366, 1440, 1920                                         | `scrollWidth ≤ innerWidth` on all key pages                                                            |
| Visual regression      | Playwright screenshots of key pages/components with seeded data at 390 / 768 / 1280 / 1440                    | No unreviewed diff >0.1%                                                                               |
| Component states       | Storybook stories for every `packages/ui` component × state (default, hover, focus, disabled, loading, error) | All stories render; reviewed when changed                                                              |
| Touch targets          | Automated audit of interactive elements at 390                                                                | ≥44×44px for primary controls                                                                          |
| Token discipline       | Lint rule bans raw hex/arbitrary colour values in apps                                                        | 0 violations                                                                                           |
| Contrast               | Unit test over declared token pairs                                                                           | All text pairs ≥4.5:1 (large ≥3:1), UI ≥3:1                                                            |
| Layout stability       | Lighthouse CI / Web Vitals                                                                                    | CLS ≤0.1                                                                                               |
| Real devices           | Manual checklist                                                                                              | Mid-range Android (Chrome), iPhone (Safari), iPad, 1366×768 Windows laptop (Chrome/Edge), 1920 desktop |

---

## 6. Functional scope

### 6.1 MVP vs post-MVP

| Area              | MVP (in)                                                                                                                                                                                            | Post-MVP (explicitly out of launch)                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Storefront browse | Home, category/subcategory, collections (manual + rule-based deals), Shop-by-Age landings, search with suggestions, filters/sort, PDP with variants, related products, policy/content pages         | Urdu UI, Roman-Urdu synonym management UI, recently viewed, compare                                                   |
| Cart & checkout   | Server-side cart (guest + account, merge on login), COD checkout, promo codes (one per order), shipping quote by city zone, idempotent order placement, confirmation, guest tracking                | Online payments (gateway, wallets), split shipments, gift wrap/messages, saved carts, abandoned-cart emails           |
| Accounts          | Register, email verification, login, password reset, profile, addresses, order history, customer self-cancel before packing, wishlist                                                               | Phone OTP login, social login, loyalty points, referral                                                               |
| Reviews           | Verified-purchase reviews with photos (delivered items only), admin moderation, homepage photo section gated by count                                                                               | Q&A, review incentives, review import                                                                                 |
| Admin catalog     | Products, variants, images, actual/sale price + schedule, flags (Featured, Popular, Mama's Favourite), visibility, categories tree, collections, **HHC CSV import**, inventory ledger & adjustments | Supplier API sync, purchase orders, bundles as stock-linked kits, barcode scanning                                    |
| Admin orders      | List/saved views/search, detail, state-machine status changes, immutable timeline, notes, customer emails per status, address edit before shipping, courier + tracking entry, CSV export            | Courier API booking/label printing, automatic tracking sync, partial returns/exchanges UI, invoices/packing slips PDF |
| Admin customers   | List, detail, orders, notes, disable, COD block, sign-out everywhere                                                                                                                                | Segments, marketing exports                                                                                           |
| Admin settings    | Store profile, checkout & COD rules, trust-claim toggles, per-status email toggles, shipping countries/regions/cities/zones/rates, homepage content, SEO defaults                                   | Multi-currency, taxes engine, multiple warehouses                                                                     |
| Admin platform    | Roles & permissions, invites, sessions, audit log, dashboard, optional per-login email OTP                                                                                                          | TOTP/passkeys for admins, reports module, scheduled reports                                                           |
| Notifications     | Transactional email (Resend) for auth and every order status                                                                                                                                        | WhatsApp Business API / SMS, marketing email                                                                          |
| Analytics         | One analytics adapter emitting standard ecommerce events (provider chosen by owner)                                                                                                                 | A/B testing, CDP                                                                                                      |

### 6.2 Pakistan-only shipping and country management

- `countries` table holds an **allow-list**; only `PK` is enabled at launch. The storefront and API only accept addresses in enabled countries; enabling another country is rejected by the API unless that country has ≥1 active region, ≥1 active city mapped to a zone and an active rate (validated server-side), and requires the `settings:shipping` permission plus a confirmation dialog. The storefront never shows a country selector while only one country is enabled — it shows "Delivering across Pakistan".
- Regions = provinces/territories (Punjab, Sindh, Khyber Pakhtunkhwa, Balochistan, Islamabad Capital Territory, Gilgit-Baltistan, Azad Jammu & Kashmir). Cities are admin-managed (seed list + CSV import) and each maps to a **shipping zone** (e.g., Same city / Major cities / Rest of Pakistan — the owner defines zones and rates).
- Rates per zone: delivery fee, free-delivery threshold (optional), ETA min–max days, active flag. Rates are snapshotted onto the order.
- Address validation: required name, Pakistani mobile (E.164 `+923XXXXXXXXX`), city from list (no free-text city), area/locality and street (length limits), optional landmark and 5-digit postal code. No paid geocoding at launch.

### 6.3 Cash on Delivery rules

| Control                                     | Default (owner adjusts in Settings)                                                                                                                        |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Max COD order total                         | Configurable cap (e.g., Rs 25,000); above it checkout explains and offers WhatsApp                                                                         |
| Max open (unfulfilled) COD orders per phone | 3                                                                                                                                                          |
| Duplicate detection                         | Same phone + same items within 30 min → flagged "possible duplicate" (order still placed)                                                                  |
| Blocklist                                   | Phones/emails blocked by admin (with reason) cannot place COD orders; message offers WhatsApp contact                                                      |
| Risk flags shown to agents                  | First order, prior refusals/cancellations for this phone, high value, duplicate, mismatched city/phone patterns                                            |
| Bot protection                              | Invisible Turnstile on guest order placement + rate limits (§10.5)                                                                                         |
| Confirmation                                | Every order starts `pending_confirmation`; staff confirm by call/WhatsApp within the configured SLA before packing                                         |
| Cancellation                                | Customer self-cancel while `pending_confirmation`/`confirmed`; staff cancel up to `packed` (reason required); stock and promo usage released automatically |
| Refunds                                     | Recorded manually (method + reference: bank transfer, Easypaisa, JazzCash, cash) — money moves outside the system                                          |

### 6.4 Order status machine (server-enforced)

| From                    | Allowed next                                             | Notes                                                         |
| ----------------------- | -------------------------------------------------------- | ------------------------------------------------------------- |
| `pending_confirmation`  | `confirmed`, `cancelled`                                 | Customer may cancel                                           |
| `confirmed`             | `packed`, `cancelled`                                    | Customer may cancel                                           |
| `packed`                | `shipped`, `cancelled`                                   | `cancelled` requires `order:cancel`                           |
| `shipped`               | `delivered`, `delivery_failed`                           | `shipped` requires courier + tracking number                  |
| `delivery_failed`       | `shipped` (re-attempt), `returned`                       | Reason required                                               |
| `delivered`             | `return_requested`                                       | Only within the return window (setting, e.g., 7 days)         |
| `return_requested`      | `returned`, `delivered` (return declined, note required) |                                                               |
| `returned`              | `refunded`                                               | Per-item restock or write-off decision on entry to `returned` |
| `cancelled`, `refunded` | — (terminal)                                             |                                                               |

Each transition: validated against this table, executed with `WHERE status = :from AND version = :expectedVersion`, writes one `order_events` row, applies stock/promo side effects, and enqueues the customer email for that status (per-status toggles in Settings, default **on** for all customer-facing statuses) — all in **one database transaction**. A permission-gated "correction" (owner only, note required) allows moving to any status for fixing mistakes; it is logged as a correction event.

### 6.5 Promo codes

- Types: percentage (with optional max-discount cap), fixed amount, free delivery.
- Conditions: start/end (Asia/Karachi), minimum subtotal, total usage limit, per-customer limit (customer ID, or normalized phone + email for guests), first-order-only, include/exclude categories or products, exclude items already on sale.
- One code per order at launch; codes case-insensitive, stored normalized uppercase; unique.
- Evaluation only on the server (quote and order placement). Redemption is atomic (`used_count < max_uses` conditional update + unique `promo_redemptions(promo_id, order_id)`), released on cancellation.
- Customer-facing errors: not found, not started, expired, minimum not met ("Add Rs 450 more to use SAVE10"), usage limit reached, already used, no eligible items. Validation endpoint rate-limited to stop code guessing.

### 6.6 Essential admin capabilities beyond the brief (MVP)

Saved order views with SLA ageing, risk flags, CSV exports for courier booking, homepage/banner management, review moderation, shipping zones/rates, trust-claim toggles, per-status email toggles, failed-email visibility with resend, team invites and session revocation, audit log, setup checklist, and the HHC import with saved category mappings.

---

## 7. Architecture and repository structure

### 7.1 Components and data flow

```mermaid
flowchart LR
  subgraph Browsers
    C[Customer browser]
    A[Admin browser]
  end
  subgraph Vercel["Vercel (3 projects, one region)"]
    SF["Storefront (Next.js)<br/>www.mamaandmini.pk"]
    AD["Admin (Next.js)<br/>admin.mamaandmini.pk"]
    API["NestJS API (Functions)<br/>api.mamaandmini.pk"]
  end
  subgraph Supabase
    PG[("Postgres")]
    ST[("Storage")]
    CR["pg_cron + pg_net<br/>every minute"]
  end
  UP[("Upstash Redis<br/>rate limits")]
  C -- "HTTPS + __Host- httpOnly cookies" --> SF
  A -- "HTTPS + __Host- httpOnly cookies" --> AD
  SF -- "Bearer JWT + BFF key" --> API
  AD -- "Bearer JWT + admin BFF key" --> API
  C -. "public product images (CDN)" .-> ST
  A -. "signed upload URL (images, CSV)" .-> ST
  API --> PG
  API --> ST
  API --> UP
  CR -- "POST /v1/internal/jobs/tick (secret)" --> API
  API -- "send" --> RS[Resend]
  RS -- "signed webhooks" --> API
  API -- "HMAC-signed revalidate" --> SF
  SF & AD & API --> SE[Sentry]
```

| Component                         | Owns                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Storefront**                    | Rendering, SEO, cart/checkout UI, BFF route handlers/server actions that hold customer tokens in cookies, Next data cache with tag revalidation. No business rules.                                                                                                                                                                                                                                                          |
| **Admin**                         | Admin UI, BFF for admin tokens, strict headers. Hides what a role can't do (UX only).                                                                                                                                                                                                                                                                                                                                        |
| **NestJS API (Vercel Functions)** | All business rules: pricing, promos, stock, order state machine, authn/authz, validation, audit, job enqueueing, OpenAPI. Also the **job runner**: after a committing request it processes the jobs it created via `waitUntil`; the `/v1/internal/jobs/tick` endpoint (called by `pg_cron`) processes due jobs and retries — email sending, CSV import batches, review-request emails — within a time budget per invocation. |
| **Supabase Postgres**             | System of record. Data API disabled; RLS on, deny-all; app connects with least-privilege roles. `pg_cron` runs pure-SQL cleanups (expired carts, challenges, sessions, tokens) and the per-minute tick call.                                                                                                                                                                                                                 |
| **Supabase Storage**              | `media-originals` (private, direct signed uploads), `media` (public, renditions, immutable cache), `review-uploads` (private until approved), `imports` (private CSVs, auto-deleted after 30 days).                                                                                                                                                                                                                          |
| **Upstash Redis**                 | Rate-limit counters only. Not a system of record.                                                                                                                                                                                                                                                                                                                                                                            |

**Order placement flow:** browser → storefront server action (reads cart + session cookies, adds `Idempotency-Key`, Turnstile token, request ID) → `POST /v1/store/orders` → API: validate → load cart → re-price (current prices, sale windows) → evaluate promo → compute shipping from city zone → COD rules/risk → **transaction**: lock variant rows in ID order, conditional stock decrements, insert order + items (snapshots) + `order_events(created)` + inventory movements + promo redemption + email outbox job → commit → 201 with order number + confirmation token → storefront redirects to confirmation.

**Rendering & caching:** Home, listings, PDP are server-rendered and cached with tags (`product:{id}`, `category:{id}`, `collection:{slug}`, `home`); admin writes trigger an HMAC-signed revalidation call from the API to the storefront (fallback time-based revalidation 5 min). Stock badges and cart/checkout data are always fetched fresh. The category tree and settings are cached in API memory for 60s and invalidated on write.

**Images:** admin requests a signed upload URL from the API → browser uploads the original straight to `media-originals` (avoids the function body limit) → admin calls `POST /v1/admin/media/{id}/finalize` → API downloads it, checks magic bytes/size/dimensions, re-encodes with `sharp` to WebP at 320/640/960/1440 widths (EXIF/GPS stripped; AVIF added only if within the function time budget) → `media` bucket with content-hashed names and immutable cache headers → storefront `next/image` with a custom loader that picks the nearest rendition (no runtime optimisation cost). Review photos follow the same path into `review-uploads`.

**Configuration:** each app validates its environment with a Zod schema at boot and refuses to start on missing/invalid values. `.env.example` per app documents every variable; secrets live only in Vercel environment variables and GitHub environment secrets. Key API variables: `DATABASE_URL` (app role, transaction pooler), `MIGRATION_DATABASE_URL` (migrator role, GitHub Actions only — never in Vercel), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (Storage only), `JWT_CUSTOMER_PRIVATE_KEY`/`_PUBLIC_KEY`, `JWT_ADMIN_PRIVATE_KEY`/`_PUBLIC_KEY` (with `kid`), `ADMIN_LOGIN_EMAIL_OTP` (`enabled`|`disabled`), `OTP_HMAC_SECRET`, `BFF_KEY_STOREFRONT`, `BFF_KEY_ADMIN`, `JOBS_TICK_SECRET`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `REVALIDATE_SECRET`, `TURNSTILE_SECRET`, `UPSTASH_REDIS_REST_URL`/`_TOKEN`, `SENTRY_DSN`, `APP_ENV`. Frontends never receive server secrets; only `NEXT_PUBLIC_*` values that are safe (Turnstile site key, Sentry DSN, API public base URL).

**Database connectivity:** API functions use the Supabase **transaction-mode pooler** (port 6543, IPv4) with `postgres.js` `prepare: false` and a tiny per-instance pool (max 3–5); all multi-statement work runs inside explicit transactions (compatible with transaction pooling). `statement_timeout` 5s for the API role (30s for the job role used by the tick). Migrations use the direct/session connection from GitHub Actions. Verify pooler mode and connection limits against the Supabase plan at setup.

**Cold starts:** the Nest app is bootstrapped once per function instance and reused; Swagger documents are generated at build time (not at runtime in production); heavy libraries (`sharp`, CSV parser) are imported lazily inside the services that need them.

**Local development:** `pnpm dev` runs storefront (:3000), admin (:3001) and API (:4000, plain Nest HTTP server) via Turborepo; Supabase CLI local stack (Postgres + Storage) via Docker (Docker is installed on this machine; the Supabase CLI runs through `pnpm dlx supabase`); a dev-only loop calls the jobs tick every 10s; Mailpit for email capture (Resend adapter switched by env); seeded reference + demo data; OTP flag defaults to `enabled` locally so the flow is exercised.

**Observability (summary; details §14):** pino JSON logs with request ID propagated from Next servers to API (`x-request-id`), PII redaction; Sentry in all three apps; health endpoints `/health` (liveness) and `/health/ready` (DB + Redis).

### 7.2 Monorepo vs multiple repositories

|                                         | Monorepo (recommended)                                                                           | Multiple repos                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Sharing tokens/UI/contracts             | Workspace imports, instant                                                                       | Requires publishing private packages and version bumps |
| Cross-app change (new field end-to-end) | One PR, one CI run                                                                               | 3 coordinated PRs and releases                         |
| CI cost                                 | Turborepo caching/affected-only builds                                                           | Simpler per repo, more duplication                     |
| Access control                          | CODEOWNERS per path                                                                              | Per-repo permissions                                   |
| Deploy independence                     | Kept: three Vercel projects (root directory per app, "ignored build step" skips unaffected apps) | Natural                                                |

**Recommendation: monorepo.** If the apps are ever split, `packages/contracts`, `packages/ui`, `packages/design-tokens` and `packages/api-client` are already shaped as publishable packages (own `package.json`, no app imports), and the OpenAPI document remains the cross-repo contract.

### 7.3 Folder structure

```
mama-and-mini/
├─ apps/
│  ├─ storefront/                 # Next.js customer site
│  │  ├─ src/app/                 # routes only: layouts, pages, route handlers (thin)
│  │  ├─ src/features/            # catalog/, search/, cart/, checkout/, account/, reviews/, content/
│  │  │   └─ <feature>/           # components/, server/ (server actions, data loaders), hooks/, *.test.tsx
│  │  ├─ src/components/          # app-level layout: header/, footer/, trust/, navigation/
│  │  ├─ src/lib/                 # api (server-only client wrapper), session (cookies, refresh), seo, analytics, revalidate
│  │  ├─ src/messages/            # UI copy (single file per area)
│  │  └─ tests/                   # e2e/, visual/, a11y/
│  ├─ admin/                      # Next.js admin
│  │  ├─ src/app/                 # (auth)/login, (dashboard)/orders, products, inventory, ...
│  │  ├─ src/features/            # orders/, products/, imports/, inventory/, categories/, collections/,
│  │  │                           # customers/, promotions/, reviews/, shipping/, settings/, team/, audit/, overview/
│  │  ├─ src/components/          # shell/, data-table/, command-search/
│  │  ├─ src/lib/                 # api, session, permissions (UX gating only)
│  │  └─ tests/
│  └─ api/                        # NestJS
│     ├─ api/index.ts             # Vercel Function entry: cached Nest (Express adapter) handler
│     ├─ vercel.json              # function region, maxDuration, rewrites to the handler
│     ├─ src/main.ts              # local HTTP server entry (same AppModule)
│     ├─ src/app.module.ts
│     ├─ src/common/              # guards/, decorators/ (@Public, @CustomerAuth, @RequirePermissions),
│     │                           # filters/ (problem+json), interceptors/, pipes/, logging/, request-context/
│     ├─ src/config/              # env schema (Zod), typed config service
│     ├─ src/database/            # drizzle client, schema/*.ts, migrations/*.sql, seeds/{reference,demo}/
│     ├─ src/modules/
│     │  ├─ auth/                 # customer-auth/, admin-auth/, sessions/, tokens/, otp/
│     │  ├─ admin-users/          # roles, permissions, invites
│     │  ├─ catalog/              # products/, variants/, categories/, collections/, search/
│     │  ├─ imports/              # HHC CSV parsing, mapping, validation, commit
│     │  ├─ inventory/            # ledger, adjustments, stock service (the only writer of stock)
│     │  ├─ cart/
│     │  ├─ checkout/             # domain/ (pure pricing, promo, shipping calculators) + quote service
│     │  ├─ orders/               # state machine (pure), placement, transitions, timeline
│     │  ├─ customers/
│     │  ├─ promotions/
│     │  ├─ shipping/             # countries, regions, cities, zones, rates
│     │  ├─ reviews/
│     │  ├─ media/                # uploads, renditions
│     │  ├─ jobs/                 # outbox table access, tick endpoint, handlers registry, retry/backoff
│     │  ├─ notifications/        # email job handlers, templates render, resend adapter, webhooks
│     │  ├─ content/              # homepage sections, banners, announcement
│     │  ├─ settings/
│     │  ├─ audit/
│     │  └─ health/
│     ├─ src/cli/                 # bootstrap-owner, issue-break-glass-code, seed, openapi:export
│     └─ test/                    # integration/, security/ (route inventory, authz matrix), load/
├─ packages/
│  ├─ design-tokens/              # token source → CSS variables + Tailwind @theme; contrast test
│  ├─ ui/                         # shared Radix-based primitives (§5.8); Storybook lives here
│  ├─ contracts/                  # Zod schemas, enums (OrderStatus, Permission, AgeGroup), error codes, limits
│  ├─ api-client/                 # GENERATED from OpenAPI (openapi-typescript + openapi-fetch); no hand edits
│  ├─ emails/                     # React Email templates + plain-text variants
│  ├─ utils/                      # formatPKR, normalizePhonePK, slugify, dates (Asia/Karachi) — pure functions
│  ├─ eslint-config/  tsconfig/   # shared tooling presets
│  └─ test-utils/                 # factories, fixtures, Playwright helpers
├─ docs/                          # PLAN.md, adr/, architecture.md, design-system.md, security/threat-model.md,
│                                 # runbooks/ (deploy, rollback, restore, break-glass, incident), qa-checklist.md,
│                                 # brand/ (the supplied guide PDF/DOCX, summary, logo explorations)
├─ .github/workflows/             # ci.yml (PR checks), deploy-api.yml (migrate → deploy API), security.yml, backup.yml
├─ turbo.json · pnpm-workspace.yaml · package.json · .nvmrc · CODEOWNERS · renovate.json
```

### 7.4 What is shared (DRY) and what is not

| Share                                                                | Where                    | Not shared (stays local)                                                       |
| -------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------ |
| Design tokens                                                        | `design-tokens`          | Storefront marketing sections, product card, filters                           |
| UI primitives                                                        | `ui`                     | Admin data table, editors, import wizard                                       |
| Request/response schemas, enums, error codes, limits (e.g., max qty) | `contracts`              | Business rules (pricing, promo eligibility, stock, transitions) — **API only** |
| Typed API client                                                     | `api-client` (generated) | Feature-specific data loaders (thin, in each app)                              |
| Email templates                                                      | `emails`                 | —                                                                              |
| Formatting/normalising helpers                                       | `utils`                  | App-specific hooks                                                             |

Frontends never re-implement totals or eligibility: they render the server quote. Shared Zod schemas give instant form feedback; the API re-validates everything.

### 7.5 Dependency rules, naming and boundaries

- Direction: `apps/*` → `packages/*`; packages never import apps. `ui` → `design-tokens`, `utils`. `contracts` → `zod` only (no React, no Nest). `api-client` is generated and self-contained. `utils` is pure (no I/O).
- API modules talk only through exported services of other modules (Nest `exports`); no deep imports into another module's internals; pure domain logic (`checkout/domain`, `orders/state-machine`) has no framework imports and is unit-tested in isolation. Only `inventory` writes stock; only `orders` writes order status.
- Server-only code in Next apps is marked `import 'server-only'`; secrets cannot leak into client bundles.
- Enforcement: `eslint-plugin-boundaries` (layer rules), `dependency-cruiser` (`no-circular`, no app→app, no client→server-only), `knip` (unused files/exports/deps), `jscpd` (duplicate code threshold ≤3% per app), Turborepo task graph.
- Naming: files `kebab-case`; React components `PascalCase`; Nest files `*.module.ts`, `*.controller.ts`, `*.service.ts`, `*.schema.ts`; DB `snake_case` plural tables; JSON `camelCase`; enum values `snake_case` strings; env vars `SCREAMING_SNAKE`; packages `@mm/<name>`.

### 7.6 Tooling that enforces structure and consistency

TypeScript `strict` everywhere; ESLint (flat config, shared preset, boundaries, `no-restricted-syntax` for raw colours and `NEXT_PUBLIC_` secrets); Prettier; Stylelint/Tailwind lint for arbitrary values; Vitest (unit), Jest-compatible Nest testing with real Postgres (integration), Playwright (E2E/visual/a11y), Storybook; Husky + lint-staged pre-commit; Renovate; CODEOWNERS (auth, guards, migrations, public-route snapshot, contracts require a second reviewer).

---

## 8. Data model

### 8.1 Entity overview

```mermaid
erDiagram
  ADMIN_USERS }o--|| ROLES : has
  ROLES ||--o{ ROLE_PERMISSIONS : grants
  ADMIN_USERS ||--o{ ADMIN_SESSIONS : opens
  ADMIN_USERS ||--o{ ADMIN_LOGIN_CHALLENGES : receives
  CUSTOMERS ||--o{ CUSTOMER_SESSIONS : opens
  CUSTOMERS ||--o{ ADDRESSES : saves
  CUSTOMERS ||--o{ ORDERS : places
  CUSTOMERS ||--o{ WISHLIST_ITEMS : likes
  CATEGORIES ||--o{ CATEGORIES : parent_of
  PRODUCTS ||--o{ PRODUCT_CATEGORIES : in
  CATEGORIES ||--o{ PRODUCT_CATEGORIES : contains
  PRODUCTS ||--o{ PRODUCT_VARIANTS : has
  PRODUCTS ||--o{ PRODUCT_IMAGES : shows
  PRODUCT_VARIANTS ||--o{ INVENTORY_MOVEMENTS : ledger
  CARTS ||--o{ CART_ITEMS : holds
  ORDERS ||--o{ ORDER_ITEMS : contains
  ORDERS ||--o{ ORDER_EVENTS : timeline
  ORDERS ||--o{ EMAIL_MESSAGES : notifies
  PROMO_CODES ||--o{ PROMO_REDEMPTIONS : used_in
  ORDERS ||--o| PROMO_REDEMPTIONS : applies
  COUNTRIES ||--o{ REGIONS : has
  REGIONS ||--o{ CITIES : has
  SHIPPING_ZONES ||--o{ CITIES : covers
  SHIPPING_ZONES ||--o{ SHIPPING_RATES : prices
  PRODUCTS ||--o{ REVIEWS : receives
  ORDER_ITEMS ||--o| REVIEWS : verifies
  IMPORT_JOBS ||--o{ IMPORT_ROWS : contains
```

| Group              | Tables (key columns)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin identity     | `admin_users` (id, email citext unique, name, password_hash, role_id, status, failed_login_count, locked_until, last_login_at), `roles`, `role_permissions` (role_id, permission), `admin_sessions` (id, admin_user_id, refresh_hash, family_id, created_at, last_used_at, idle_expires_at, absolute_expires_at, revoked_at, revoke_reason, ip, user_agent), `admin_login_challenges` (id, admin_user_id, code_hmac, browser_binding_hash, expires_at, attempts, resend_count, last_sent_at, consumed_at, invalidated_at), `admin_invites`                                                                                                                                                                                                                                                                                              |
| Customer identity  | `customers` (id, email citext unique, email_verified_at, email_undeliverable_at, phone_e164, name, password_hash, status, cod_blocked_at, cod_block_reason, anonymized_at), `customer_sessions` (same shape as admin), `auth_tokens` (purpose: email_verify / password_reset / admin_password_reset; token_hash, expires_at, consumed_at)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Catalog            | `categories` (id, parent_id, name, slug, path, depth ≤3, sort_order, is_visible, image, seo), `products` (id, title, slug unique, description_html (sanitized), short_description, status draft/active/archived, is_featured, is_popular, is_staff_pick, age_groups[], published_at, seo, search_vector, version), `product_categories` (product_id, category_id, is_primary), `product_options`, `product_option_values`, `product_variants` (id, product_id, sku unique, option_values, price_minor, sale_price_minor, sale_starts_at, sale_ends_at, stock_on_hand, low_stock_threshold, weight_grams, barcode, is_active, version), `product_images` (product_id, variant_id?, storage_key, alt_text, position, renditions jsonb), `collections` (+ `collection_products` for manual, `rule` jsonb for rule-based), `slug_redirects` |
| Inventory          | `inventory_movements` (id, variant_id, delta, reason, reference_type, reference_id, stock_after, note, actor_type, actor_id, created_at) — append-only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Cart               | `carts` (id, token_hash, customer_id?, expires_at), `cart_items` (cart_id, variant_id, quantity; unique cart+variant)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Orders             | `orders` (id, order_number unique, customer_id?, email, phone_e164, customer_name, status, version, payment_method 'cod', payment_status, subtotal_minor, discount_minor, shipping_minor, total_minor, promo snapshot, shipping address snapshot, zone/rate snapshot, courier_name, tracking_number, risk_flags[], idempotency_key unique, confirmation_token_hash, placed_at, status timestamps), `order_items` (order_id, variant_id, sku, title, variant_label, image_key, unit_price_minor, compare_at_minor, quantity, line_total_minor, restock_decision), `order_events` — append-only                                                                                                                                                                                                                                           |
| Promotions         | `promo_codes` (code unique on upper(code), type, value, max_discount_minor, min_subtotal_minor, starts_at, ends_at, max_uses, used_count, per_customer_limit, first_order_only, exclude_sale_items, is_active), `promo_targets` (include/exclude category or product), `promo_redemptions` (promo_id, order_id unique, customer_key, released_at)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Shipping           | `countries` (code PK, is_enabled), `regions`, `cities` (region_id, name, zone_id, is_active), `shipping_zones`, `shipping_rates` (zone_id, fee_minor, free_over_minor, eta_min_days, eta_max_days, is_active)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Reviews & wishlist | `reviews` (product_id, customer_id, order_item_id unique, rating 1–5, body, status pending/approved/rejected, moderated_by, moderated_at, photo_consent), `review_photos`, `wishlist_items` (customer_id, product_id unique)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Content & settings | `home_sections`, `banners` (title, subtitle, image, cta, link, starts_at, ends_at, position), `announcements`, `store_settings` (key, value jsonb validated by Zod schema per key, updated_by)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Ops                | `jobs` (id, type, payload jsonb, status queued/running/succeeded/failed, run_at, attempts, max_attempts, locked_until, last_error, idempotency_key unique, created_at) — the outbox; `email_messages` (template, recipient_type + recipient_id (no copy of the address), to_hash, entity refs, idempotency_key unique, status, provider_id, attempts, last_error), `audit_logs` — append-only, `import_jobs`, `import_rows`, `import_category_mappings` (hhc_category → category_id), `blocked_contacts` (type, value_hash, reason, created_by)                                                                                                                                                                                                                                                                                         |

### 8.2 Constraints, indexes and conventions

- IDs: UUIDv7 primary keys (time-ordered, good index locality); human-facing `order_number` (`MM-` + sequence) separate and never sufficient alone for access.
- Money: integer **paisa** (`*_minor` bigint), currency PKR; all arithmetic in integers; display rounds to whole rupees; percentage discounts round half-up to the rupee at order level.
- CHECKs: `stock_on_hand >= 0`; `price_minor > 0`; `sale_price_minor < price_minor`; `sale_ends_at > sale_starts_at`; `quantity BETWEEN 1 AND 99`; `rating BETWEEN 1 AND 5`; `categories.depth <= 3`; promo `value > 0` and percentage ≤ 90.
- Partial unique index: exactly one `is_primary` row per product in `product_categories`.
- Key indexes: `products(status, published_at DESC)` partial on active; GIN `products.search_vector`; GIN trigram on `products.title`; `product_variants(product_id)`; `product_categories(category_id, product_id)`; `categories(parent_id, sort_order)`; `orders(status, placed_at DESC)`; `orders(customer_id, placed_at DESC)`; `orders(phone_e164)`; GIN trigram on an `orders.search_text` (number, name, phone, email) for admin search; `order_events(order_id, created_at)`; `inventory_movements(variant_id, created_at DESC)`; `audit_logs(entity_type, entity_id, created_at)`; `admin_sessions(admin_user_id) WHERE revoked_at IS NULL`.
- Optimistic concurrency: `version` on products, variants, orders, settings → API returns 409 on stale writes.

### 8.3 Inventory consistency (no overselling)

1. Stock is decremented **at order placement**, not at add-to-cart (no hoarding).
2. In the placement transaction, variant rows are locked in ascending ID order (avoids deadlocks) and each line runs `UPDATE product_variants SET stock_on_hand = stock_on_hand - :q WHERE id = :id AND stock_on_hand >= :q`; zero rows updated → roll back and return `409 OUT_OF_STOCK` with the affected lines.
3. The `CHECK (stock_on_hand >= 0)` constraint is the last line of defence.
4. Every change writes an `inventory_movements` row (`order_placed`, `order_cancelled`, `return_restock`, `manual_restock`, `correction`, `damage`, `initial_stock`, `import`) with `stock_after`.
5. Cancellation before shipping restocks automatically; returns restock only on the agent's per-item decision.
6. Acceptance test: 100 concurrent orders for a variant with 10 units → exactly 10 succeed, stock ends at 0, ledger sums match.

### 8.4 Immutable timeline and audit

- `order_events`, `inventory_movements` and `audit_logs` are append-only: the API's database role has `INSERT, SELECT` only on them, and a trigger raises an exception on `UPDATE`/`DELETE` for every role except the migrator. Corrections are new events.
- `order_events`: id, order_id, type (`created`, `status_changed`, `note_added`, `address_changed`, `email_queued`, `email_sent`, `email_failed`, `email_bounced`, `correction`), from_status, to_status, actor_type (admin/customer/system), actor_id, actor_display (snapshot), internal_note, customer_message, metadata, request_id, created_at.
- `audit_logs`: actor, action (`product.update`, `order.status_change`, `admin_user.role_change`, `settings.update`, `customer.export`, `auth.login`, `auth.otp_failed` …), entity, before/after diff with PII fields redacted, IP, user agent, request ID, created_at.

### 8.5 Database roles and Supabase hardening

| Role                                         | Rights                                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `app_migrator`                               | DDL; used only by the GitHub Actions migration job                                                  |
| `app_api`                                    | DML on operational tables; INSERT/SELECT only on append-only tables; no DDL; `statement_timeout` 5s |
| `app_jobs`                                   | Same grants as `app_api`, `statement_timeout` 30s; used by the jobs tick                            |
| `anon`, `authenticated` (Supabase built-ins) | All privileges revoked on app schemas; Data API disabled; RLS enabled with no policies              |

### 8.6 Migrations and seeds

- `drizzle-kit generate` produces SQL into `apps/api/src/database/migrations`; files are reviewed like code (CODEOWNERS); hand-written SQL for triggers, grants and extensions (`citext`, `pg_trgm`) lives in the same ordered sequence.
- Forward-only; **expand → migrate code → contract** for breaking changes so API version N and N-1 both work during deploys.
- Applied by the `deploy-api.yml` GitHub Actions workflow using `MIGRATION_DATABASE_URL` (a GitHub environment secret) **before** it deploys the API to Vercel; Vercel's automatic Git deploys are turned off for the API project on `dev` and `main` so code never goes live ahead of its migration. Production migrations that drop or rewrite data require a fresh backup snapshot and an approval step.
- Seeds: `seed:reference` (idempotent upserts: roles & permissions, PK + provinces + cities + zones, category tree from the guide, default settings, email toggles) runs in every environment; `seed:demo` (fake products/customers/orders) runs only when `APP_ENV` is `local` or `staging` and refuses otherwise.
- CI spins up Postgres, applies all migrations from zero, runs seeds and integration tests; a schema-drift check fails if the Drizzle schema and migrations disagree.

---

## 9. API and authorization plan

### 9.1 Conventions

- Base path `/v1`; JSON; `camelCase`; UTC timestamps in ISO 8601 (clients render Asia/Karachi).
- Route families by audience: `/v1/store/**` (public + customer), `/v1/me/**` (customer only), `/v1/admin/**` (admin only), `/v1/webhooks/**` (signature-verified), `/v1/internal/**` (none exposed publicly).
- Validation: Zod schemas from `packages/contracts` via a global validation pipe; objects are **strict** (unknown keys → 400), so fields like `id`, `role`, `price`, `total`, `status`, `createdAt` can never be mass-assigned. Strings have max lengths; numbers have bounds; arrays have max sizes; rich text sanitised server-side with an allowlist; uploads checked by magic bytes, size (≤8 MB) and dimensions, then re-encoded. (Verify `nestjs-zod` compatibility with the chosen Zod major at kickoff; fallback is class-validator with `whitelist` + `forbidNonWhitelisted`.)
- Pagination: admin lists use `page` + `pageSize` (default 25, max 100) → `{ data, meta: { page, pageSize, total, totalPages } }`; storefront listings `page` + `pageSize` (default 24); timelines/ledgers use cursors → `{ data, meta: { nextCursor } }`.
- Sorting `sort=-placedAt,orderNumber` against a per-endpoint allowlist; filters as named query params validated by schema (`status=shipped&placedFrom=2026-11-01`); date-only values interpreted in Asia/Karachi.
- Idempotency: `Idempotency-Key` header required on `POST /v1/store/orders` and accepted on admin status transitions; replays return the original response.
- Concurrency: writes on versioned resources send `expectedVersion`; stale → 409.
- Errors (RFC 9457 problem details):

```json
{
  "type": "https://api.mamaandmini.pk/problems/promo-min-subtotal",
  "title": "Promo code minimum not met",
  "status": 422,
  "code": "PROMO_MIN_SUBTOTAL",
  "detail": "Add Rs 450 more to use SAVE10.",
  "errors": [{ "path": "promoCode", "code": "PROMO_MIN_SUBTOTAL", "message": "…" }],
  "requestId": "01J…"
}
```

Error codes are an enum in `packages/contracts`, so UIs map them to copy without string matching. 401 vs 403: missing/invalid token → 401; valid identity without permission → 403; resources owned by someone else → **404** (no existence leak).

### 9.2 Endpoint groups (representative)

| Group                      | Representative routes                                                                                                                                                                                                                                                                                                                                                             | Access                                                                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Health                     | `GET /v1/health`, `GET /v1/health/ready`                                                                                                                                                                                                                                                                                                                                          | Public (no internals in body)                                                                                                                         |
| Catalog                    | `GET /v1/store/categories`, `GET /v1/store/categories/{slugPath}`, `GET /v1/store/products?category=&age=&priceMin=&priceMax=&inStock=&onSale=&sort=&page=`, `GET /v1/store/products/{slug}`, `GET /v1/store/products/{id}/availability`, `GET /v1/store/collections/{slug}`, `GET /v1/store/search?q=`, `GET /v1/store/search/suggest?q=`, `GET /v1/store/products/{id}/reviews` | Public                                                                                                                                                |
| Content & shipping lookups | `GET /v1/store/home`, `GET /v1/store/shipping/regions?country=PK`, `GET /v1/store/shipping/cities?region=`                                                                                                                                                                                                                                                                        | Public                                                                                                                                                |
| Cart                       | `POST /v1/store/carts`, `GET /v1/store/carts/current`, `POST /v1/store/carts/current/items`, `PATCH`/`DELETE /v1/store/carts/current/items/{itemId}`, `PUT`/`DELETE /v1/store/carts/current/promo`                                                                                                                                                                                | Public with cart token (opaque, via BFF); merged on login                                                                                             |
| Checkout & orders          | `POST /v1/store/checkout/quote`, `POST /v1/store/orders`, `POST /v1/store/orders/confirmation` (number + token), `POST /v1/store/orders/lookup` (number + phone; POST keeps PII out of URLs)                                                                                                                                                                                      | Public, rate-limited, Turnstile on placement                                                                                                          |
| Customer auth              | `POST /v1/store/auth/register`, `/login`, `/refresh`, `/logout`, `/verify-email`, `/password/forgot`, `/password/reset`                                                                                                                                                                                                                                                           | Public, rate-limited                                                                                                                                  |
| Me                         | `GET`/`PATCH /v1/me`, `POST /v1/me/password`, `POST /v1/me/email-change`, `GET /v1/me/orders`, `GET /v1/me/orders/{orderNumber}`, `POST /v1/me/orders/{orderNumber}/cancel`, `GET`/`POST`/`PATCH`/`DELETE /v1/me/addresses[/{id}]`, `GET`/`PUT`/`DELETE /v1/me/wishlist[/{productId}]`, `POST /v1/me/reviews`, `GET`/`DELETE /v1/me/sessions[/{id}]`                              | Customer (always scoped to `sub`)                                                                                                                     |
| Admin auth                 | `POST /v1/admin/auth/login`, `/login/verify`, `/login/resend`, `/refresh`, `/logout`, `/password/forgot`, `/password/reset`, `/invites/accept`                                                                                                                                                                                                                                    | Public admin-auth flow (rate-limited)                                                                                                                 |
| Admin self                 | `GET /v1/admin/me`, `POST /v1/admin/me/password`, `GET`/`DELETE /v1/admin/me/sessions[/{id}]`                                                                                                                                                                                                                                                                                     | Any admin                                                                                                                                             |
| Dashboard                  | `GET /v1/admin/dashboard/summary`                                                                                                                                                                                                                                                                                                                                                 | `dashboard:read`                                                                                                                                      |
| Products                   | `GET`/`POST /v1/admin/products`, `GET`/`PATCH /v1/admin/products/{id}`, `POST /{id}/publish`, `/archive`, `/restore`, variants and images sub-resources, `POST /v1/admin/media/upload-urls` (signed URL), `POST /v1/admin/media/{id}/finalize`                                                                                                                                    | `product:read` / `product:write` / `product:publish`                                                                                                  |
| Imports                    | `POST /v1/admin/imports/upload-url`, `POST /v1/admin/imports/products` (register uploaded CSV, start dry-run), `GET /v1/admin/imports/{id}`, `POST /{id}/commit`, `GET /{id}/errors.csv`, `GET`/`PUT /v1/admin/imports/category-mappings`                                                                                                                                         | `product:import`                                                                                                                                      |
| Inventory                  | `GET /v1/admin/inventory`, `POST /v1/admin/inventory/{variantId}/adjustments`, `GET /v1/admin/inventory/{variantId}/movements`                                                                                                                                                                                                                                                    | `inventory:read` / `inventory:adjust`                                                                                                                 |
| Categories & collections   | `GET /v1/admin/categories/tree`, `POST`, `PATCH /{id}`, `POST /{id}/move`, `DELETE /{id}`; collections CRUD                                                                                                                                                                                                                                                                       | `catalog:structure`                                                                                                                                   |
| Orders                     | `GET /v1/admin/orders`, `GET /{id}`, `POST /{id}/transitions`, `POST /{id}/notes`, `PATCH /{id}/shipping-address`, `GET /{id}/events`, `POST /{id}/emails/{emailId}/resend`, `GET /v1/admin/orders/export`                                                                                                                                                                        | `order:read` / `order:update_status` / `order:cancel` / `order:edit` / `order:export`                                                                 |
| Customers                  | `GET /v1/admin/customers`, `GET /{id}`, `GET /{id}/orders`, `PATCH /{id}/status`, `POST /{id}/cod-block`, `POST /{id}/sessions/revoke`, `POST /{id}/notes`                                                                                                                                                                                                                        | `customer:read` / `customer:read_pii` / `customer:manage`                                                                                             |
| Promotions                 | CRUD `/v1/admin/promo-codes`, `GET /{id}/redemptions`                                                                                                                                                                                                                                                                                                                             | `promo:read` / `promo:write`                                                                                                                          |
| Reviews                    | `GET /v1/admin/reviews?status=pending`, `POST /{id}/approve`, `POST /{id}/reject`                                                                                                                                                                                                                                                                                                 | `review:moderate`                                                                                                                                     |
| Shipping & settings        | countries/regions/cities/zones/rates CRUD; `GET`/`PATCH /v1/admin/settings/{group}`; homepage content CRUD                                                                                                                                                                                                                                                                        | `settings:shipping` / `settings:write` / `content:write`                                                                                              |
| Team & audit               | `GET`/`POST /v1/admin/team/invites`, `PATCH /v1/admin/team/{id}/role`, `POST /{id}/disable`, `POST /{id}/sessions/revoke`; `GET /v1/admin/audit-logs`                                                                                                                                                                                                                             | `admin_user:manage` / `audit:read`                                                                                                                    |
| Webhooks                   | `POST /v1/webhooks/resend`                                                                                                                                                                                                                                                                                                                                                        | Signature-verified, replay window 5 min                                                                                                               |
| Internal jobs              | `POST /v1/internal/jobs/tick`                                                                                                                                                                                                                                                                                                                                                     | `JOBS_TICK_SECRET` header (constant-time compare), excluded from Swagger, rate-limited, listed in the public-route snapshot as "secret-authenticated" |

### 9.3 Default-deny enforcement ("no unprotected admin route")

1. **Global guards, registered once:** `AuthenticationGuard` → `AudienceGuard` → `PermissionGuard`. Every route requires an authenticated identity unless it carries `@Public()`.
2. Routes under `/v1/admin/**` accept only tokens signed with the **admin key** and `aud=admin`; customer tokens fail signature verification there (different key pair), so an audience-check bug alone cannot open admin routes.
3. Every non-public admin route **must** declare `@RequirePermissions(...)`; the guard denies routes without that metadata (fail closed).
4. The admin guard loads the session (not revoked, not expired), the admin (active) and the role's permissions from the database (cached ≤30s and invalidated on role/session change) on every request — JWT claims are never trusted for roles.
5. **Route inventory test (CI):** boots the Nest app, enumerates every route via Nest metadata, and fails if (a) any route lacks both `@Public()` and an auth decorator, (b) any admin route lacks `@RequirePermissions`, or (c) the set of public routes differs from the committed `security/public-routes.snapshot.json` (changes need CODEOWNERS approval).
6. Customer data access is always scoped in the query (`WHERE customer_id = :sub`), never by filtering after loading.

### 9.4 Swagger / OpenAPI

- Generated from code (`@nestjs/swagger` + Zod schemas); every operation has `operationId`, summary, tags, auth requirement and documented 4xx/5xx responses with problem-details schemas.
- Two documents: **Store API** (`/docs/store`) and **Admin API** (`/docs/admin`). In production, Swagger UI is disabled (or Store-only); the Admin document is served only in local/staging or behind admin auth.
- CI exports both specs to `packages/api-client/openapi/*.json`, regenerates the client, and fails on uncommitted drift; **Spectral** lints the spec (operationId, tags, security declared, error responses); **oasdiff** flags breaking changes on PRs.

---

## 10. Authentication and security plan

### 10.1 Customer authentication

- Register (name, email, phone, password) → verification email (single-use link, 24h). Unverified customers can shop and check out; verification is required to change email or to view order history of guest orders claimed by email.
- Login with email + password; forgot/reset via single-use link (30 min); reset and password change revoke all other sessions and send a notice email.
- Guest orders are linked to an account automatically when the email is verified.
- Uniform responses for unknown email vs wrong password (dummy hash check equalises timing); reset always answers "If an account exists, we've emailed a link."
- Passwords: 8–128 characters, checked against a local common/breached-password list, no composition rules, paste allowed, argon2id (OWASP baseline m=19 MiB, t=2, p=1; tuned to ~100–300ms on the API instance).

### 10.2 Admin login with optional per-login email verification

**Flag:** `ADMIN_LOGIN_EMAIL_OTP=enabled|disabled` (API env, read at boot; changing it requires a redeploy). Default `enabled` in every environment; recommended `enabled` in production. When disabled in staging/production the API logs a warning at boot, writes an audit event, and the admin UI shows owners a persistent banner "Email verification at login is OFF".

**Flow (flag enabled):**

1. `POST /v1/admin/auth/login {email, password}` → generic failure message on any mismatch; on success create a **login challenge** (no session yet) and set a `__Host-mma_ch` httpOnly cookie that binds the challenge to this browser. Email a 6-digit code via Resend (synchronously, 5s timeout, one retry). Response: `{ challengeId, maskedEmail, expiresAt, resendAvailableAt }`.
2. `POST /v1/admin/auth/login/verify {challengeId, code}` + challenge cookie → constant-time HMAC comparison → atomic single-use consume → create admin session → set access/refresh cookies → audit `auth.login`.
3. `POST /v1/admin/auth/login/resend {challengeId}` → new code, previous code invalidated.

| Control       | Value                                                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Code          | 6 digits from a CSPRNG; stored only as HMAC-SHA256 keyed with `OTP_HMAC_SECRET` and the challenge ID                                         |
| Expiry        | 10 minutes                                                                                                                                   |
| Binding       | Admin + challenge ID + browser cookie (a code used from another browser fails)                                                               |
| Attempts      | 5 wrong codes → challenge invalidated → password must be re-entered                                                                          |
| Resend        | Earliest 60s after the last send; max 3 resends per challenge; max 10 challenges/hour per admin; max 20/hour per IP                          |
| Replay        | `UPDATE … SET consumed_at = now() WHERE id = :id AND consumed_at IS NULL AND invalidated_at IS NULL AND expires_at > now()`; 0 rows → reject |
| Lockout       | 3 invalidated challenges in 1 hour → account locked 30 min, email to the admin, alert to owners, audit event                                 |
| Email failure | Fails closed ("We couldn't send your code — try again in a minute"); no bypass. Break-glass CLI for owners (§10.4)                           |

**Flag disabled:** password login creates the session directly; lockout, rate limits, Turnstile after failures and new-device sign-in alerts still apply.

**Residual risk:** email OTP is only as strong as the admin's mailbox. Post-MVP: TOTP or passkeys as the preferred second factor.

### 10.3 Sessions, tokens and browser storage

|                                  | Customer                                                                                                                                                                                                        | Admin                                                                                             |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Access token                     | JWT, 15 min                                                                                                                                                                                                     | JWT, 10 min                                                                                       |
| Signing                          | EdDSA (Ed25519) customer key pair, `kid` header                                                                                                                                                                 | **Separate** admin key pair                                                                       |
| Claims                           | `iss`, `aud=storefront`, `sub`, `sid`, `iat`, `exp`, `jti`                                                                                                                                                      | `aud=admin`, same others — **no roles/permissions**                                               |
| Refresh token                    | Opaque 256-bit random; SHA-256 hash stored; rotated on every use; reuse of a rotated token revokes the whole session family (10s grace window returns the already-issued successor to absorb parallel requests) | Same                                                                                              |
| Idle / absolute lifetime         | 30 days sliding / 90 days                                                                                                                                                                                       | 60 min / 12 hours                                                                                 |
| Server-side check                | Session row checked on every request (not revoked, not expired)                                                                                                                                                 | Session + admin status + role permissions loaded per request (cached ≤30s, invalidated on change) |
| Cookies (set by the Next.js app) | `__Host-mm_at`, `__Host-mm_rt` — httpOnly, Secure, `SameSite=Lax`, `Path=/`                                                                                                                                     | `__Host-mma_at`, `__Host-mma_rt` — httpOnly, Secure, `SameSite=Strict`                            |
| Revocation triggers              | Logout, password change/reset, "sign out everywhere", admin action                                                                                                                                              | + disable, role change, admin "revoke sessions"                                                   |

- **Refresh** is performed by the Next.js server (single-flight per request) when the access token has <60s left; the browser never sees a token.
- **Logout:** BFF calls `/logout` (revokes the session), then clears cookies even if the API is unreachable.
- **CSRF:** Server Actions rely on Next's Origin/Host check; mutating Route Handlers verify `Origin` against an allowlist and require a custom header + JSON content type; cookies are SameSite Lax/Strict. The API is bearer-only and does not read cookies, so it has no CSRF surface.
- **BFF service keys:** each Next app calls the API with its own service key (`x-mm-bff-key`). The API trusts the forwarded client-IP header only on requests with a valid key, and **`/v1/admin/**` requires the admin BFF key** — a stolen admin JWT alone cannot be used against the API directly.
- **CORS:** API allows only `https://www.mamaandmini.pk` for public GET endpoints, without credentials; no other browser origins.
- **Key rotation:** JWT keys every 90 days via `kid` (old public key retained until the longest token TTL passes); BFF keys and webhook secrets on staff changes.

### 10.4 Roles, permissions and admin provisioning

| Permission                                                                                                                        | Owner | Store Manager | Catalog Manager | Order Agent |     Viewer     |
| --------------------------------------------------------------------------------------------------------------------------------- | :---: | :-----------: | :-------------: | :---------: | :------------: |
| `dashboard:read`                                                                                                                  |   ✓   |       ✓       |        ✓        |      ✓      |       ✓        |
| `order:read`                                                                                                                      |   ✓   |       ✓       |                 |      ✓      | ✓ (PII masked) |
| `order:update_status`, `order:edit` (notes, address)                                                                              |   ✓   |       ✓       |                 |      ✓      |                |
| `order:cancel` (from `packed`), `order:export`                                                                                    |   ✓   |       ✓       |                 |             |                |
| `order:correct` (out-of-sequence fix)                                                                                             |   ✓   |               |                 |             |                |
| `customer:read`                                                                                                                   |   ✓   |       ✓       |                 |      ✓      |       ✓        |
| `customer:read_pii`                                                                                                               |   ✓   |       ✓       |                 |      ✓      |                |
| `customer:manage` (disable, COD block)                                                                                            |   ✓   |       ✓       |                 |             |                |
| `product:read`, `inventory:read`                                                                                                  |   ✓   |       ✓       |        ✓        |      ✓      |       ✓        |
| `product:write`, `product:publish`, `product:import`, `inventory:adjust`, `catalog:structure`, `content:write`, `review:moderate` |   ✓   |       ✓       |        ✓        |             |                |
| `promo:read`                                                                                                                      |   ✓   |       ✓       |                 |             |       ✓        |
| `promo:write`, `settings:shipping`, `audit:read`                                                                                  |   ✓   |       ✓       |                 |             |                |
| `settings:write`, `admin_user:manage`                                                                                             |   ✓   |               |                 |             |                |

Rules: admins cannot change their own role; the last active Owner cannot be disabled or demoted; only Owners can grant Owner. Permissions are constants in `packages/contracts`; the role→permission mapping is seeded by migration and changes are audited.

**First admin:** there is no admin sign-up endpoint and no default credentials in any seed. `pnpm --filter @mm/api cli bootstrap-owner --email <owner>` runs once through a manually triggered GitHub Actions workflow in the protected `production` environment (nothing secret is printed — the result is an email); it refuses if an active Owner exists, creates the Owner as `invited`, emails a single-use set-password link (24h) and writes an audit event (`system:cli`). Further admins are invited from Team (single-use links, 72h, role fixed at invite).

**Break-glass:** when email delivery is down, the Owner runs `cli issue-break-glass-code --email <admin>` on their own machine with the production database URL (kept in their password manager); it prints a single-use 15-minute login code to that terminal only, and is audited and announced by email to all Owners once email recovers. Alternative: set `ADMIN_LOGIN_EMAIL_OTP=disabled` and redeploy (audited, banner shown), then re-enable.

### 10.5 Rate limits and abuse controls

| Endpoint                    | Limit                                                                  |
| --------------------------- | ---------------------------------------------------------------------- |
| Customer login              | 5/min per IP; 10 failures/15 min per account → 15-min lock + Turnstile |
| Admin login                 | 5/15 min per IP+email; 5 failures → 15-min lock + alert                |
| Admin OTP verify / resend   | 5 attempts per challenge, 20/hour per IP / see §10.2                   |
| Register                    | 5/hour per IP                                                          |
| Password reset request      | 3/hour per email, 10/hour per IP (same response always)                |
| Order placement             | 5 per 10 min per IP; ≤3 open COD orders per phone; Turnstile           |
| Order lookup / confirmation | 10/min per IP; 5 failures per order number per hour                    |
| Promo apply                 | 10/min per cart; 30/hour per IP                                        |
| Search / suggest            | 60/min per IP                                                          |
| Review submit               | 5/day per customer                                                     |
| Default                     | 300/min per IP (public), 600/min per admin session                     |

All limited responses return 429 with `Retry-After` and a problem-details body.

### 10.6 Other controls

- **Injection:** Drizzle parameterised queries only; lint bans `sql.raw` outside migrations; rich text sanitised with an allowlist; React escaping; CSV exports neutralise cells starting with `= + - @` tab/CR; email template variables escaped.
- **Uploads:** magic-byte type check, size/dimension limits, private bucket until processed, re-encoded (strips EXIF/GPS — important for children's photos), random object keys; review photos public only after approval with a consent checkbox.
- **SSRF (HHC image URLs):** HTTPS only, configurable host allowlist, DNS resolved and private/loopback/link-local/metadata ranges blocked, redirects re-checked, 10s timeout, 10 MB cap.
- **Headers:** HSTS (1 year, includeSubDomains; preload once stable); CSP — admin: nonce-based, self + Sentry only (admin pages are dynamic anyway); storefront: nonce-based on dynamic routes (cart, checkout, account, track), while cached catalog routes use a host-allowlist CSP (self + Turnstile + Sentry + chosen analytics) because Next.js nonces force dynamic rendering — an accepted trade-off since tokens are httpOnly and catalog pages render only sanitised content; revisit when hash-based CSP support in Next.js is stable. `frame-ancestors 'none'` (admin) / `'self'` (storefront), `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, restrictive `Permissions-Policy`, admin `X-Robots-Tag: noindex`.
- **Secrets:** only in Vercel environment variables and GitHub environment secrets, per environment; least-scoped keys (Resend sending-only key per env); Supabase service-role key only in the API project; gitleaks in pre-commit and CI; a CI step greps built client bundles for secret patterns.
- **PII:** inventory (names, phones, emails, addresses, IPs, review photos); masked in admin lists; permission-gated reveals; exports audited; pino redaction (authorization, cookies, passwords, codes, tokens, phone, email, address); Sentry with `sendDefaultPii: false` and scrubbing; no children's personal data collected (age groups are product attributes only).
- **Supply chain:** lockfile, Renovate grouped updates, `pnpm audit`/OSV scan, GitHub Actions pinned by SHA, CodeQL/Semgrep.

### 10.7 Threat model (concise)

| #   | Threat                                      | Target                  | Key controls                                                                                                               | Verified by                    |
| --- | ------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| T1  | Admin account takeover (stuffing, phishing) | Admin accounts          | argon2id, lockout, rate limits, email OTP, new-device alerts, 12h sessions, instant revocation                             | Auth tests, lockout tests      |
| T2  | Unprotected/misconfigured admin endpoint    | All admin data          | Global default-deny guards, separate admin signing key, admin BFF key, mandatory permission metadata, route inventory test | Route inventory + authz matrix |
| T3  | Privilege escalation / mass assignment      | Roles, prices, statuses | Strict schemas, self-role change blocked, last-owner rule, DB-loaded permissions                                           | Matrix + mass-assignment tests |
| T4  | IDOR on orders/addresses/reviews            | Customer PII            | Query-level scoping, 404 for foreign resources, tokens for guest confirmation, POST lookups                                | Cross-customer tests           |
| T5  | Price/promo/total tampering                 | Revenue                 | Server-side pricing and promo evaluation; client totals used only for change detection                                     | Tampering tests                |
| T6  | Oversell / promo over-redemption races      | Stock, promo budget     | Conditional atomic updates, row locks, CHECK constraints, unique redemptions                                               | Concurrency tests              |
| T7  | COD abuse (fake, bot, sabotage orders)      | Operations cost         | Turnstile, rate limits, per-phone caps, value caps, confirmation step, blocklist, risk flags                               | Abuse tests + refusal-rate KPI |
| T8  | XSS / token theft                           | Sessions                | Tokens never in JS, CSP, sanitisation, escaping                                                                            | ZAP + XSS payload tests        |
| T9  | CSRF via BFF                                | Customer/admin actions  | SameSite, Origin checks, custom header                                                                                     | Cross-origin POST tests        |
| T10 | OTP brute force / replay                    | Admin accounts          | Attempts, binding, single use, expiry, lockout                                                                             | OTP tests                      |
| T11 | Enumeration (accounts, promo codes, orders) | Privacy, promos         | Uniform responses/timing, rate limits                                                                                      | Enumeration tests              |
| T12 | Direct database access via Supabase APIs    | All data                | Data API off, grants revoked, RLS deny-all, service key server-only                                                        | Anon-key probe in CI/staging   |
| T13 | SSRF / malicious uploads                    | Internal network, users | SSRF guard, re-encoding, private-first storage                                                                             | SSRF + upload tests            |
| T14 | Secret leakage                              | Everything              | Env-only secrets, bundle scan, gitleaks, rotation                                                                          | CI scans                       |
| T15 | PII leakage via logs/exports                | Customers               | Redaction, masking, audited exports, retention                                                                             | Log review checklist           |
| T16 | Brand-spoofed phishing email                | Customers               | SPF, DKIM, DMARC enforcement                                                                                               | DNS checks                     |

### 10.8 Security test matrix (automated unless noted)

| Case                                                                                                 | Expected                                                                 |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| No token on any `/v1/admin/**` or `/v1/me/**` route                                                  | 401                                                                      |
| Customer token on admin route                                                                        | 401 (signature fails for admin key)                                      |
| Admin token without the route's permission (each role × each admin route, table-driven)              | 403                                                                      |
| Admin request without the admin BFF key                                                              | 401                                                                      |
| Expired access token / revoked session / disabled admin / downgraded role (next request)             | 401 / 401 / 401 / 403                                                    |
| Tampered JWT: `alg:none`, wrong key, wrong `aud`, unknown `kid`                                      | 401                                                                      |
| Rotated refresh token reused after grace window                                                      | 401 and whole family revoked                                             |
| Customer A reads/updates/deletes customer B's order, address, review, session                        | 404, no change                                                           |
| Guest lookup with wrong phone (×6)                                                                   | 404, then 429                                                            |
| Extra fields (`role`, `price`, `total`, `status`, `id`, `createdAt`) in any body                     | 400                                                                      |
| Client-supplied totals differ from server quote                                                      | Order uses server values; 409 `PRICE_CHANGED` if `expectedTotal` differs |
| 50 parallel redemptions of a promo with `max_uses=10`                                                | Exactly 10 succeed                                                       |
| 100 parallel orders for 10 units                                                                     | Exactly 10 succeed; stock 0; ledger consistent                           |
| OTP: wrong ×5, reuse, other browser, expired, resend <60s                                            | Invalidated / 401 / 401 / 401 / 429                                      |
| Cross-origin POST to a BFF route                                                                     | 403                                                                      |
| SSRF import URL (`169.254.169.254`, `localhost`, redirect to private IP)                             | Rejected                                                                 |
| SVG/HTML polyglot upload                                                                             | Rejected                                                                 |
| `<script>` in product description / review                                                           | Stored sanitised, rendered inert                                         |
| CSV export cell starting with `=`                                                                    | Neutralised                                                              |
| Supabase anon key REST query against app tables                                                      | Denied                                                                   |
| Admin Swagger in production                                                                          | Not reachable                                                            |
| Manual: OWASP ASVS L2 auth/session/access-control checklist by a reviewer who did not write the code | No open High findings                                                    |

### 10.9 Security acceptance criteria (launch-blocking)

1. Route inventory test and full authz matrix pass in CI; public-route snapshot reviewed by CODEOWNERS.
2. OWASP ZAP baseline + authenticated scan of staging: zero High, Mediums triaged with owners and dates.
3. No known Critical/High vulnerabilities in production dependencies without a documented mitigation.
4. gitleaks clean; client bundle secret scan clean.
5. Supabase anon probe denied; RLS enabled on every app table (catalog query check); app roles least-privilege (grant audit query).
6. Security headers verified on all three hosts.
7. `ADMIN_LOGIN_EMAIL_OTP=enabled` in production, or the owner's written acceptance of the risk.
8. Owner bootstrapped via CLI; no default or test accounts in production; no staging data in production.
9. Backup restore drill completed; SPF/DKIM/DMARC passing.
10. Manual ASVS-based review completed with no open High findings.

---

## 11. Email and operational workflows

**Setup:** Resend with a verified sending domain (SPF + DKIM records from Resend; DMARC starting `p=none` with reports, moving to `p=quarantine` after two clean weeks). Senders: `Mama & Mini <orders@mamaandmini.pk>` (orders), `Mama & Mini Security <security@mamaandmini.pk>` (auth); reply-to the support mailbox. Separate API keys and (where possible) domains per environment; staging never emails real customers (allowlisted recipients only). Check Resend plan limits against expected volume (~5–7 emails per order): the free tier's daily cap (verify current numbers) supports only roughly 15–20 orders/day, so the plan must be upgraded before order volume reaches that level — the Overview shows daily email usage against the configured cap.

| Email                                                                                                                                                         | Trigger                                                    | Recipient | Delivery        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------- | --------------- |
| Admin login code                                                                                                                                              | Admin login step 1 (flag on)                               | Admin     | Synchronous     |
| Admin invite / set password                                                                                                                                   | Invite or bootstrap                                        | Admin     | Queued          |
| Admin password reset                                                                                                                                          | Forgot password                                            | Admin     | Queued          |
| Admin new-device sign-in alert                                                                                                                                | Login from a device not seen in 30 days                    | Admin     | Queued          |
| Admin security alert                                                                                                                                          | Lockout, break-glass use, OTP disabled at boot             | Owners    | Queued          |
| Verify email / email change                                                                                                                                   | Register, email change                                     | Customer  | Queued          |
| Password reset                                                                                                                                                | Forgot password                                            | Customer  | Queued          |
| Order placed                                                                                                                                                  | Order created                                              | Customer  | Queued (outbox) |
| Order confirmed / packed / shipped (courier + tracking link) / delivered / delivery failed / cancelled (with reason) / return requested / returned / refunded | Matching status transition (per-status toggle, default on) | Customer  | Queued (outbox) |
| Review request                                                                                                                                                | 2 days after `delivered`                                   | Customer  | Scheduled job   |

**Templates:** React Email in `packages/emails` — brand header (logo), cream background, plum text, accessible rose CTA, order summary, "what happens next", WhatsApp and policy links, plain-text alternative, preview text; the agent's "Message to customer" is inserted as escaped text. Snapshot tests per template; manual rendering check in Gmail (Android), iOS Mail and Outlook web before launch.

**Outbox, retries, failure handling:**

1. The status transition transaction writes `order_events` + `email_messages(status=queued, idempotency_key=order:{id}:event:{eventId}:{template})` + a `jobs` row.
2. After commit, the same API invocation attempts the send via `waitUntil` (customer gets the email within seconds); if that attempt fails or the instance stops, the per-minute `pg_cron` tick picks the job up. Sends pass the same idempotency key to Resend, so a double attempt cannot produce two emails.
3. Retries on network/429/5xx at +1 min, +5 min, +30 min, +2 h, +6 h; no retry on permanent 4xx (invalid recipient).
4. Success → `email_sent` timeline event; final failure → `email_failed` event, item in Overview "Needs attention", and a "Resend" action on the order (creates a new message, audited).
5. Resend webhooks (signature-verified, 5-min replay window): delivered / bounced / complained / delayed update the message; a hard bounce marks the customer email undeliverable and shows the agent "Email bounced — call or WhatsApp the customer".
6. OTP emails are not queued (user is waiting); failures fail closed.

**Audit trail:** every send, failure, resend and webhook outcome is visible in the order timeline (customer emails) or the audit log (auth emails), with no email bodies or codes stored in logs.

---

## 12. Implementation roadmap

UX and responsive foundations start on day one and run in parallel with engineering foundations; a page is built only after its hi-fi design is signed off.

| Milestone                                  | Engineering / design tasks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Acceptance criteria                                                                                                                                                                                   | Effort | Depends on                |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------- |
| **M0 Repo, decisions & accounts**          | `git init`, move brand files to `docs/brand/`, commit this plan, create the private GitHub repo, `main` + `dev` branches; owner resolves §14.7 decisions, confirms trust claims/policies, courier zones/rates, provides an HHC CSV sample; owner creates Supabase (staging, production), Resend, Upstash, Sentry accounts and enters their secrets in Vercel/GitHub (I provide the exact variable list); three Vercel projects linked to the repo; ADRs for D1–D14                                                                     | Repo on GitHub with `main`/`dev`; decision log signed; sample CSV committed (anonymised); environments exist                                                                                          | S      | —                         |
| **M1 UX & design system (design in code)** | Mobile-first page compositions built directly as Storybook stories and preview deployments (no separate Figma phase), motion spec, copy deck; owner reviews each preview; owner runs the 5-mom checkout test on the staging build                                                                                                                                                                                                                                                                                                      | Owner sign-off on Home/PLP/PDP/Cart/Checkout and admin Orders/Product editor previews; ≥4/5 test success before launch; token v1 frozen                                                               | L      | M0                        |
| **M2 Engineering foundations**             | Monorepo + CI; `design-tokens`, `ui` primitives + Storybook; both Next apps with shells, headers, CSP, BFF session plumbing; API skeleton as a Vercel Function (cached handler, config validation, problem details, logging, request IDs, health, global guards, route inventory test, OpenAPI export/drift/Spectral); jobs outbox + tick endpoint + `pg_cron` schedule; Upstash rate limiter; Drizzle schema v1, roles/grants, append-only triggers, reference seeds; Supabase hardening; Sentry; `deploy-api.yml` (migrate → deploy) | CI green; route inventory enforced; every primitive has stories for all states; `dev` deploys all three apps to staging end-to-end; tick runs every minute in staging; Lighthouse ≥95 on the skeleton | L      | M0 (parallel with M1)     |
| **M3 Auth & admin platform**               | Admin auth + OTP flag + sessions + lockout; roles/permissions; invites; bootstrap and break-glass CLIs; audit log; customer register/verify/login/reset/sessions                                                                                                                                                                                                                                                                                                                                                                       | Auth rows of §10.8 pass; OTP E2E passes with mail capture; sessions revocable instantly                                                                                                               | M      | M2                        |
| **M4 Catalog, inventory & import**         | Categories tree, products/variants/options, media pipeline, inventory ledger + adjustments, collections, admin UIs, **HHC CSV import wizard**                                                                                                                                                                                                                                                                                                                                                                                          | Product with 3 variants + 5 images created in <5 min; 500-row import dry-run <30s with row-level errors; ledger sum = stock for all variants                                                          | L      | M3 (UI after M1 sign-off) |
| **M5 Storefront browse**                   | Home + content management, listings with filters/sort/pagination/URL state, search + suggest, PDP, metadata, JSON-LD, sitemap, robots, cache tags + revalidation                                                                                                                                                                                                                                                                                                                                                                       | Lighthouse mobile Perf ≥85, A11y ≥95, SEO ≥95 on Home/PLP/PDP; axe 0 serious/critical; visual QA gate green; revalidation <60s after admin publish                                                    | L      | M4, M1                    |
| **M6 Cart, checkout & orders**             | Server cart + merge, quote, promo engine, shipping zones/rates, COD rules + risk flags, Turnstile, order placement transaction, confirmation, guest tracking, "order placed" email                                                                                                                                                                                                                                                                                                                                                     | Oversell and promo concurrency tests pass; checkout E2E on Pixel/iPhone/desktop profiles; UAT median checkout <3 min                                                                                  | L      | M5                        |
| **M7 Admin orders, customers & dashboard** | Orders list/views/search, detail, state machine, timeline, notes, address edit, per-status emails via outbox + retries + webhooks, customers module, Overview                                                                                                                                                                                                                                                                                                                                                                          | Each transition = exactly one event + one email job; stale-version 409 handled in UI; failed email visible and resendable                                                                             | M–L    | M6                        |
| **M8 Accounts, wishlist, reviews**         | Account pages, addresses, order history + self-cancel, wishlist, reviews with photos + moderation, homepage review gating                                                                                                                                                                                                                                                                                                                                                                                                              | Reviews only for delivered items; EXIF stripped; IDOR rows of §10.8 pass                                                                                                                              | M      | M6                        |
| **M9 Hardening**                           | Full security matrix, ZAP, k6 load tests, manual screen-reader audit, device QA, backups + restore drill, alerts, runbooks, legal pages                                                                                                                                                                                                                                                                                                                                                                                                | All §13 gates green                                                                                                                                                                                   | M      | M7, M8                    |
| **M10 UAT & launch**                       | Import real catalog, staff training, soft launch (limited traffic), go-live, two weeks of hypercare                                                                                                                                                                                                                                                                                                                                                                                                                                    | §15 checklist complete; first 50 real orders processed end-to-end with no P1 incident                                                                                                                 | M      | M9                        |

### 12.1 Branching and delivery workflow

- **Branches:** `main` = production (deploys to the production Vercel environment). `dev` = integration/staging (all three apps deploy to staging from `dev`). Work happens on short-lived branches cut from `dev`: `feat/<area>-<name>`, `fix/<name>`, `chore/<name>`.
- **Per feature:** branch from latest `dev` → small, focused commits (Conventional Commits: `feat(orders): add status transition dialog`) → push → open a PR into `dev` with a description (what, why, how tested, screenshots for UI) → CI green → squash-merge → delete the branch → next feature starts from the updated `dev`.
- **Releases:** when a milestone is complete and verified on staging, a release PR `dev → main` (merge commit) is opened and merged; the production go-live itself waits until the owner has set production secrets (M0) and §15 is complete.
- **Approvals:** GitHub does not allow a PR's author to approve their own PR. Because PRs are opened from the authenticated GitHub account on this machine, I will open and merge them once CI passes rather than "approve" them; branch protection on `dev`/`main` therefore requires passing CI, not an approving review. If you want real approvals, add a second GitHub account or a reviewer and I'll leave PRs open for them.
- **Attribution:** no `Co-Authored-By` trailers, no AI/tool mentions in commit messages, PR titles/descriptions, code comments or repository files. Commits use the machine's existing Git identity.
- **Feature branch sequence (each is one PR into `dev`):**

| #   | Branch                                                                                                            | Milestone |
| --- | ----------------------------------------------------------------------------------------------------------------- | --------- |
| 1   | `chore/monorepo-setup` (workspace, tooling, CI, docs, brand files)                                                | M0/M2     |
| 2   | `feat/design-system` (tokens, `ui` primitives, Storybook, contrast test)                                          | M1/M2     |
| 3   | `feat/api-foundation` (Nest on Vercel, config, errors, guards, health, OpenAPI, jobs tick, rate limiter)          | M2        |
| 4   | `feat/database-schema` (Drizzle schema v1, roles/grants, triggers, seeds, `deploy-api.yml`)                       | M2        |
| 5   | `feat/app-shells` (storefront + admin layouts, headers/CSP, BFF session plumbing)                                 | M2        |
| 6   | `feat/admin-auth` (login, email OTP flag, sessions, roles/permissions, invites, bootstrap/break-glass CLI, audit) | M3        |
| 7   | `feat/customer-auth` (register, verify, login, reset, sessions)                                                   | M3        |
| 8   | `feat/catalog-admin` (categories, products, variants, media, collections)                                         | M4        |
| 9   | `feat/inventory` (ledger, adjustments, history)                                                                   | M4        |
| 10  | `feat/hhc-import` (CSV wizard, mappings, batched processing)                                                      | M4        |
| 11  | `feat/storefront-home` (home sections, content management, trust strip)                                           | M5        |
| 12  | `feat/storefront-listing-search` (listings, filters, sort, pagination, search)                                    | M5        |
| 13  | `feat/storefront-pdp` (PDP, variants, delivery estimate, SEO/JSON-LD, sitemap)                                    | M5        |
| 14  | `feat/shipping-settings` (countries, regions, cities, zones, rates)                                               | M6        |
| 15  | `feat/cart-checkout-cod` (cart, quote, COD rules, order placement, confirmation, tracking)                        | M6        |
| 16  | `feat/promotions` (promo engine, admin promo codes)                                                               | M6        |
| 17  | `feat/notifications` (email templates, outbox handlers, Resend webhooks)                                          | M6/M7     |
| 18  | `feat/admin-orders` (list, views, detail, transitions, timeline, exports)                                         | M7        |
| 19  | `feat/admin-customers-dashboard` (customers module, Overview)                                                     | M7        |
| 20  | `feat/account-wishlist` (account pages, addresses, order history, wishlist)                                       | M8        |
| 21  | `feat/reviews` (photo reviews, moderation, homepage gating)                                                       | M8        |
| 22  | `chore/hardening` (security matrix completion, load tests, a11y fixes, backups, runbooks)                         | M9        |

Things I cannot do from here and will hand to you with exact steps: creating Supabase/Resend/Upstash/Sentry accounts, pasting secrets into Vercel/GitHub settings, DNS changes for the `.pk` domain, the 5-mom usability test, and commissioning the final logo.

---

## 13. Testing and release gates

| Area                 | Tooling                                                                                | What is covered                                                                                                                                                                                                                                                                                                        | Launch gate                                                                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit                 | Vitest                                                                                 | Pricing, promo evaluation, shipping quote, order state machine, inventory math, phone/email normalisation, permission resolution, token utilities, `formatPKR`                                                                                                                                                         | ≥90% line coverage on domain modules; all pass                                                                                                    |
| Integration (API)    | Nest testing + real Postgres in CI                                                     | Repositories, transactions, constraints, triggers (UPDATE on `order_events` fails), migrations from zero, seeds                                                                                                                                                                                                        | All pass                                                                                                                                          |
| Contract             | OpenAPI export drift check, Spectral, oasdiff                                          | Spec matches code; no unapproved breaking changes                                                                                                                                                                                                                                                                      | Zero drift; zero Spectral errors                                                                                                                  |
| Security             | §10.8 matrix, route inventory, ZAP, dependency + secret scans                          | §10.9                                                                                                                                                                                                                                                                                                                  | §10.9 all met                                                                                                                                     |
| End-to-end           | Playwright (Pixel 7, iPhone 14, 1280 desktop)                                          | Browse → PDP → cart → guest COD checkout → confirmation → track; promo; out of stock; price change; register/login/history; admin OTP login; confirm → ship → deliver with emails captured; product create; import; inventory adjust; role-restricted UI                                                               | All critical paths pass on all three profiles                                                                                                     |
| Accessibility        | axe-core in Playwright; manual NVDA + Chrome, VoiceOver iOS, TalkBack Android          | Key pages and checkout; keyboard-only checkout                                                                                                                                                                                                                                                                         | 0 serious/critical axe issues; manual checkout passes on all three screen readers                                                                 |
| Performance          | Lighthouse CI (mobile, throttled), bundle budgets, Web Vitals (field, post-launch), k6 | Home/PLP/PDP/checkout; API catalog and checkout                                                                                                                                                                                                                                                                        | Lab: Perf ≥85, LCP ≤2.5s, CLS ≤0.1, TBT ≤200ms; ≤170 KB first-load JS; k6: catalog 50 rps p95 <300ms, order placement 10 rps p95 <800ms, 0 errors |
| Responsive visual QA | §5.11                                                                                  | Overflow, regressions, targets, tokens, contrast, devices                                                                                                                                                                                                                                                              | All §5.11 criteria met                                                                                                                            |
| SEO                  | Automated checks + Rich Results Test                                                   | Unique titles/descriptions, canonicals (filtered listings canonicalise to the base page except age landings), JSON-LD (Product, Offer in PKR, BreadcrumbList, Organization, WebSite search; AggregateRating only from genuine reviews), sitemap, robots (cart/checkout/account/search disallowed), 301s on slug change | 0 errors on key templates; sitemap valid                                                                                                          |
| Maintainability      | ESLint (boundaries), dependency-cruiser, knip, jscpd, `tsc --noEmit`                   | Layering, cycles, unused code, duplication, types                                                                                                                                                                                                                                                                      | 0 violations; duplication ≤3%                                                                                                                     |
| Email                | Template snapshots + manual client check                                               | All templates                                                                                                                                                                                                                                                                                                          | Renders correctly in Gmail Android, iOS Mail, Outlook web                                                                                         |

CI order on every PR: install → lint/format → typecheck → unit → build → integration (Postgres service) → contract checks → preview deploy → E2E + axe + Lighthouse against preview → security scans. Main is protected; merges require green CI and CODEOWNERS where applicable.

---

## 14. Operations and risks

### 14.1 Environments and delivery

| Env                          | Purpose                          | Data                                                                                                                                                                                 | Email                       |
| ---------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| Local                        | Development                      | Docker Postgres/Storage (Supabase CLI), seeded demo data                                                                                                                             | Mailpit                     |
| Preview (feature-branch PRs) | Review UI changes                | Storefront/admin previews point at the **staging API**; the API project does not build previews for feature branches (CI tests the API against a Postgres service container instead) | Staging rules               |
| Staging (`dev` branch)       | Integration, UAT, security scans | Separate Supabase project; branch-scoped Vercel env vars; demo data; never production PII                                                                                            | Allowlisted recipients only |
| Production (`main`)          | Live store                       | Real data                                                                                                                                                                            | Live                        |

Deploy order on a push to `dev` or `main`: `deploy-api.yml` runs migrations (expand-only) → deploys the API with the Vercel CLI → checks `/health/ready`; storefront and admin deploy through Vercel's Git integration. Rollback: Vercel instant rollback for any of the three projects; schema changes are rolled forward (contract migrations only after the new code is stable); destructive migrations require a fresh backup and approval.

### 14.2 Backups and recovery

- Supabase's Free plan has no usable managed backups (verify); until production moves to Pro, the **free safety net** is `backup.yml`: a nightly GitHub Actions `pg_dump`, encrypted, uploaded to separate storage (e.g., a free-tier object bucket), kept 30 days.
- At launch: Supabase Pro daily backups, and the PITR add-on when affordable (cost decision, §14.7).
- Weekly sync of the `media` buckets to separate storage (Storage objects are not covered by database backups — verify against the Supabase plan).
- Targets: RPO ≤24h without PITR (minutes with PITR); RTO ≤4h. Restore drill into staging before launch and quarterly; documented in `docs/runbooks/restore.md`.

### 14.3 Monitoring and alerts

| Signal                                                  | Alert when                                                                        |
| ------------------------------------------------------- | --------------------------------------------------------------------------------- |
| API 5xx rate                                            | >2% for 5 min                                                                     |
| Checkout/order p95 latency                              | >1.5s for 10 min                                                                  |
| Order placement failures                                | >3 in 10 min                                                                      |
| Business canary                                         | No orders in 6 consecutive daytime hours (10:00–22:00 PKT)                        |
| Email                                                   | >5 failures in 30 min, or oldest queued job >10 min                               |
| Uptime (1-min checks: Home, a PDP, API `/health/ready`) | 2 consecutive failures                                                            |
| Database                                                | CPU >80% 15 min, connections >80%, storage >80%                                   |
| Security                                                | Admin lockouts, OTP lockouts, break-glass use, OTP disabled at boot in production |
| Frontend errors                                         | Sentry spike rules per app                                                        |

### 14.4 Data retention (confirm with legal/accounting)

| Data                                  | Retention                                                             | Then                                          |
| ------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------- |
| Orders, items, events, refunds        | Period required for financial records (placeholder 6 years — confirm) | Anonymise customer PII, keep financial fields |
| Customer accounts                     | Until deletion request; inactive 3 years → notice                     | Anonymise                                     |
| Sessions, auth tokens, OTP challenges | 30 days / 24h after expiry                                            | Delete                                        |
| Carts                                 | 30 days of inactivity                                                 | Delete                                        |
| Audit logs                            | 2 years                                                               | Delete                                        |
| Email message records                 | 1 year                                                                | Delete                                        |
| Import files, rejected review photos  | 30 days                                                               | Delete                                        |
| Application logs                      | 30 days                                                               | Provider expiry                               |
| Logical backups                       | 30 days                                                               | Delete                                        |

Cleanup runs as pure-SQL `pg_cron` jobs (deletes/anonymisation) with row counts logged to a `maintenance_runs` table.

### 14.5 Key risks

| Risk                                                                                                   | Likelihood           | Impact                   | Mitigation                                                                                      |
| ------------------------------------------------------------------------------------------------------ | -------------------- | ------------------------ | ----------------------------------------------------------------------------------------------- |
| High COD refusal / fake order rate                                                                     | High                 | High                     | Confirmation step, caps, risk flags, blocklist, refusal-rate KPI on Overview                    |
| Trust claims not operationally true (e.g., courier doesn't allow open-and-check)                       | Medium               | High (trust, complaints) | Claim toggles off until confirmed; policy pages written with operations                         |
| Final logo not ready                                                                                   | Medium               | Medium                   | Interim monogram; logo is one swappable SVG component                                           |
| HHC data quality (images, categories, prices)                                                          | High                 | Medium                   | Import validation, saved mappings, Draft by default, cleanup time budgeted                      |
| Latency from Pakistan to the hosting region                                                            | Medium               | Medium                   | Measure before choosing; cache catalog; pre-rendered images                                     |
| Email deliverability (spam folder)                                                                     | Medium               | Medium                   | SPF/DKIM/DMARC, transactional only, plain-text parts, bounce handling                           |
| Admin mailbox compromise defeats email OTP                                                             | Low                  | High                     | New-device alerts, short sessions, TOTP/passkeys post-MVP                                       |
| Scope creep (payments, courier APIs, WhatsApp API)                                                     | High                 | Medium                   | Explicit post-MVP list; change requests go through M0-style decisions                           |
| Third-party scripts (pixels) hurting performance/privacy                                               | Medium               | Medium                   | Budgets in CI; load after interaction/consent; none in admin                                    |
| Small team overwhelmed by manual status updates                                                        | Medium               | Medium                   | Saved views, SLA ageing, bulk actions; courier integration next                                 |
| Unclear privacy/retention obligations in Pakistan                                                      | Medium               | Medium                   | Counsel review of privacy policy, terms and retention before launch                             |
| Vercel Hobby plan terms restrict use to non-commercial personal projects; a live store is commercial   | High (at launch)     | High (account action)    | Build and stage on Hobby; move the team to Vercel Pro before go-live (§14.6)                    |
| Serverless limits (cold starts, ~4.5 MB bodies, duration caps) on the NestJS API                       | Medium               | Medium                   | Cached Nest instance, lazy imports, signed direct uploads, batched jobs; measure p95 in staging |
| Free-tier ceilings (Supabase pausing inactive Free projects, DB size, Resend daily cap, Upstash quota) | High as volume grows | Medium–High              | Usage shown on Overview; upgrade triggers defined in §14.6                                      |
| Job scheduler depends on Supabase `pg_cron`/`pg_net`                                                   | Low                  | Medium                   | Immediate `waitUntil` sends cover the normal path; alert when the oldest queued job is >10 min  |

### 14.6 Cost plan and assumptions

**Cost plan (verify current pricing and limits at setup — these change):**

| Stage           | Vercel                                                                  | Supabase                                                                           | Upstash | Resend                                  | Sentry              | GitHub                        |
| --------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------- | --------------------------------------- | ------------------- | ----------------------------- |
| Build & staging | Hobby (free)                                                            | Free (staging + a production project kept warm)                                    | Free    | Free                                    | Free developer tier | Free (Actions minutes for CI) |
| Go-live minimum | **Pro** (needed for commercial use; one seat covers all three projects) | **Pro recommended** (backups, no pausing); Free + nightly dump is the bare minimum | Free    | Free until ~15–20 orders/day, then paid | Free                | Free                          |

The architecture stays the same across both rows — only plan tiers change.

**Assumptions**

1. Single store, single stock location, PKR only; prices are tax-inclusive (confirm with an accountant; no tax engine at launch).
2. Launch catalog under ~5,000 SKUs and order volume under ~500/day in year one (sizing assumption, not a limit).
3. English UI at launch; Urdu later.
4. Small team (owner + a few staff); no dedicated operations engineer.
5. HHC can provide CSV exports with at least SKU, title, description, price, category and image URLs.
6. Couriers are booked manually at launch; tracking numbers are entered by agents.
7. Most traffic is mobile, from social media and search.

### 14.7 Decisions still requiring owner input

| #   | Decision                                                                               | Recommendation                                                         |
| --- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 1   | Approve accessible working shades (`rose-600/700`, `mint-700`) alongside brand hexes   | Approve                                                                |
| 2   | Tagline vs. descriptor (C2)                                                            | "Love, Care & Everyday Joys" + "For Mama, Mini and Home" as descriptor |
| 3   | Which trust claims are true at launch, and exact return policy terms                   | Enable only confirmed claims                                           |
| 4   | Courier(s), shipping zones, rates, free-delivery threshold                             | Define 2–3 zones before M6                                             |
| 5   | COD caps, open orders per phone, confirmation SLA, WhatsApp support hours              | Values in §6.3 as starting points                                      |
| 6   | Refund methods for returns                                                             | Bank transfer / Easypaisa / JazzCash, recorded manually                |
| 7   | Hosting region (Mumbai vs Singapore vs Frankfurt)                                      | Decide by latency test from Lahore and Karachi                         |
| 8   | Paid tiers at go-live: Vercel Pro (commercial use), Supabase Pro (backups), PITR later | Vercel Pro + Supabase Pro at go-live                                   |
| 9   | Analytics/ads pixels and consent approach                                              | One adapter; load after consent/interaction                            |
| 10  | Legal review: privacy policy, terms, retention, tax-inclusive pricing                  | Before M10                                                             |
| 11  | Admin OTP in production; TOTP timing                                                   | Enabled at launch; TOTP shortly after                                  |
| 12  | Review photo policy for children (consent wording, moderation rules)                   | Consent checkbox + moderation guideline                                |
| 13  | Logo commissioning timeline                                                            | Before soft launch                                                     |
| 14  | Urdu / Roman-Urdu content timing                                                       | Post-launch, synonyms first                                            |

---

## 15. Launch checklist (go / no-go)

**Product & content**

- [ ] Final or approved interim logo in header, favicon (icon-only variant) and emails
- [ ] Catalog imported; every active product has ≥1 image with alt text, price, category, stock
- [ ] Homepage hero, banners and collections configured; review section hidden until ≥6 genuine photo reviews
- [ ] Policy pages (Delivery, Returns, Cash on Delivery, Privacy, Terms) published and reviewed
- [ ] Only operationally confirmed trust claims enabled

**Operations**

- [ ] Shipping zones, rates and city list configured; only Pakistan enabled
- [ ] COD caps, confirmation SLA and WhatsApp number/hours set
- [ ] Staff trained on the order workflow; each staff member has their own account and least-privilege role
- [ ] Test orders placed and cancelled end-to-end in production, then cleaned up

**Security**

- [ ] §10.9 criteria 1–10 all met
- [ ] Owner bootstrapped; no default/test accounts; admin OTP enabled (or risk accepted in writing)

**Quality**

- [ ] §13 gates green (E2E, a11y, performance, visual QA, SEO, maintainability)
- [ ] Real-device pass on mid-range Android, iPhone, iPad, 1366×768 laptop, 1920 desktop

**Infrastructure**

- [ ] DNS for www/admin/api with HTTPS; apex redirects to www
- [ ] SPF, DKIM, DMARC passing; Resend production key and webhook verified
- [ ] Backups + PITR confirmed; restore drill done
- [ ] Monitoring, uptime checks and alerts firing to the right people (test alert sent)
- [ ] Runbooks: deploy, rollback, restore, break-glass, incident response

**Go-live**

- [ ] Soft launch with limited traffic; hypercare owner named for two weeks
- [ ] Day-1 review of orders, errors, email delivery and refusal rate

---

## Verification of this plan once built

The plan is verified through the release gates in §13 and the launch checklist in §15. Concretely, after each milestone: run the CI pipeline (lint, types, unit, integration, contract, security route inventory), the Playwright E2E + axe + visual suites against the preview deployment at the device profiles listed, Lighthouse CI against the performance budgets, and the §10.8 security matrix against staging; milestone acceptance criteria in §12 define "done".
