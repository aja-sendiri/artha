# Research: Outgoing Email Layout Redesign & Sender Identity

## Current State & Issues

1. **Visual mismatch with Artha Auth OTP templates:**
   - `backend/src/lib/email-layout.ts` currently renders a sharp-cornered box (`border:2px solid #1054ad`), solid blue header banner with diamond glyphs (`◆ ◇ ◆ ◇ ◆`), ASCII envelope/box/receipt art, dashed dividers (`1px dashed #b9c7dc`, `2px dashed #1054ad`), and footer inside the card.
   - By contrast, Artha's approved Supabase Auth templates (`backend/src/templates/email/confirm-signup-otp.html` and `magic-link-otp.html`) use a soft background (`#f4f7fb`), rounded white card (`#ffffff`, `border:1px solid #e2e8f0`, `border-radius:16px`), 4px top Cobalt Blue gradient bar (`linear-gradient(90deg,#115ab2 0%,#2563eb 55%,#38bdf8 100%)`), subtle solid dividers, soft blue accent box (`#eff6ff`, `#bfdbfe`, `#114488`), footer outside the card, and `@media (prefers-color-scheme: dark)` support.
2. **Sender identity uses workspace name instead of user name:**
   - `backend/src/jobs/handlers/send-email.repository.ts` queries `w.name as workspace_name` without reading the owner's name from `public.profiles.full_name` or `auth.users.raw_user_meta_data`.
   - `backend/src/jobs/handlers/send-email.ts` passes `fromName: context.workspace_name`.
   - `backend/src/jobs/handlers/send-email.content.ts` builds subjects (`Pesan dari Workspace Utama`, `Pesanan barang ... dari Workspace Utama`, `Tagihan ... dari Workspace Utama`), closing signature, and card header from `context.workspace_name`.
   - `renderEmailHtml` prints `sender` inside the blue banner **and** inside `title` (`Pesan dari Workspace Utama`), causing duplicate heading text.
3. **Database schema availability (`0001_initial_schema.sql`):**
   - `public.profiles` already has `full_name text` and `business_name text`, populated on signup via `handle_new_user()` from `new.raw_user_meta_data ->> 'full_name'` and `business_name`.
   - `auth.users.raw_user_meta_data` may also carry `name` for Google OAuth accounts.
   - **No database migration is required.**

## Email Client Compatibility (Primary Sources)

Verified against Google Developers Gmail CSS docs and Can I email:

- **`<style>` placement & limit (`developers.google.com/gmail/design/css`):**
  - Place `<style>` inside `<head>` only; Gmail strips `<style>` inside `<body>`, `<link>`, `@import`, and `@font-face`.
  - Combined `<style>` content must stay below `16,384` characters with valid CSS syntax.
  - Non-Google accounts inside the Gmail mobile app strip `<style>` and `@media`, falling back strictly to inline `style` attributes.
- **Property support (`caniemail.com`):**
  - `border-radius`: Supported in Gmail (keep standard single-value corners, e.g. `16px`, `15px 15px 0 0`, `12px`).
  - `linear-gradient()`: Supported in Gmail with a solid `background-color:#115ab2` fallback.
  - `prefers-color-scheme`: **Not supported** by Gmail (stripped during sanitization; Gmail mobile applies its own inversion). Still beneficial for Apple Mail, iOS/macOS Mail, and Outlook clients that support it.

## Brand Asset Reuse

- Existing public logo from `backend/src/templates/email/README.md`:
  `https://mptklzwbekayskonfnpx.supabase.co/storage/v1/object/public/brand-assets/artha-logo.png` (`128x128` PNG, displayed at `40x40` or `36x36`).
- Reuse the logo + `Artha` wordmark for **system owner notifications** (`sender === 'Artha'`).
- For **contact emails** sent on behalf of the user, keep the card personal (sender's display name, no Artha logo overpowering the top of the card, subtle footer attribution `Dikirim oleh {sender} dengan bantuan Artha` outside the card).

## Primary Sources

- `backend/src/templates/email/confirm-signup-otp.html`
- `backend/src/templates/email/magic-link-otp.html`
- `backend/src/templates/email/README.md`
- `backend/src/lib/email-layout.ts`
- `backend/src/lib/email-rich-html.ts`
- `backend/src/jobs/handlers/send-email.dto.ts`
- `backend/src/jobs/handlers/send-email.repository.ts`
- `backend/src/jobs/handlers/send-email.content.ts`
- `backend/src/jobs/handlers/send-email.ts`
- `backend/src/db/migrations/0001_initial_schema.sql`
- Google Developers Gmail CSS documentation: `https://developers.google.com/gmail/design/css`
- Can I email compatibility data: `https://www.caniemail.com` (`border-radius`, `linear-gradient`, `prefers-color-scheme`)
