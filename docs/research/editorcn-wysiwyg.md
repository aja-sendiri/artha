# Research: `editorcn` (`rtecn.space`) WYSIWYG for Draft Message Editing

## Summary

- **Source:** `https://www.rtecn.space` (`shadcn-labs/editorcn`, **MIT License**, `28` registry items).
- **Stack match:** The registry exposes a dedicated **`radix-nova`** style endpoint (`https://www.rtecn.space/r/styles/radix-nova/<name>.json`) that depends on `radix-ui@^1.4.3`, matching Artha's `frontend/components.json` (`"style": "radix-nova"`) and `frontend/package.json` (`"radix-ui": "^1.9.1"`). The default fallback `/r/editor.json` targets `@base-ui/react`, which Artha does **not** use.
- **Engine:** Tiptap v3 (`@tiptap/core@>=3.30.5 <4`, `@tiptap/react@>=3.0.1 <4`, `@tiptap/pm@>=3.0.0 <4`, `@tiptap/starter-kit@>=3.0.0 <4`).
- **Best-fit registry items for Artha's Approval Edit Sheet:**
  1. **`rich-text-field`** (`4` files, depends on `editor`): Compact form-field wrapper with label, description, error, optional `CharacterCount`, `Placeholder`, and minimal toolbar (**Bold, Italic, Link, BulletList, OrderedList**).
  2. **`email-composer`** (`4` files, depends on `editor`): Uses the same minimal email toolbar plus **Underline** (**Bold, Italic, Underline, Link, BulletList, OrderedList**), matching `STARTER_KIT` with `blockquote`, `code`, `codeBlock`, `heading`, `horizontalRule`, `strike`, and `trailingNode` disabled.
  3. **`editor`** (`47` files, `19` npm deps): Full toolbar editor base with `style.css` (`382` lines), link popover menu, bubble menu, and unused extras (`twitter-control.tsx` `479` lines, `youtube-control.tsx` `261` lines, `color-selector.tsx` `254` lines, `language-icons.tsx` `181` lines).
  4. **`static-renderer`** (`6` files, adds `@tiptap/static-renderer` + `xss@^1.0.17` + `856`-line `style.css`): Optional read-only renderer.

## Registry Verification (`radix-nova`)

Verified directly from `https://www.rtecn.space/r/registry.json` and `https://www.rtecn.space/r/styles/radix-nova/*.json` on `2026-12-30`:

| Item | Files | Key Dependencies | Notes |
| --- | --- | --- | --- |
| `editor` | 47 | 19 deps (`@tiptap/*` v3, `@floating-ui/dom`, `radix-ui`, `cva`, `clsx`, `tailwind-merge`) | Includes `editor/primitives/tooltip.tsx` (`568` lines, exceeds Artha's `500`-line hard cap) and `@layer theme, base, components, utilities;` inside `style.css` (`382` lines). |
| `rich-text-field` | 4 | 7 Tiptap deps + `editor` registry dep | Controlled `JSONContent` value/`onChange`, `CharacterCount`, `Placeholder`, compact `min-h-24 max-h-60` scroll area. |
| `email-composer` | 4 | 6 Tiptap deps + `lucide-react` + `editor` registry dep | Adds `Underline` control; disables non-email blocks (headings, code blocks, blockquotes, horizontal rules). |
| `static-renderer` | 6 | `@tiptap/core`, `@tiptap/pm`, `@tiptap/static-renderer`, `xss@^1.0.17` | Heavy `856`-line CSS; overkill if only rendering 6 email-safe tags. |

## Artha Integration Constraints

1. **File-size gate (`backend/scripts/check-file-size.ts`):**
   - Scans `frontend/src/**/*.{ts,tsx,js,jsx}` excluding only `frontend/src/components/ui/`.
   - Installing raw `editorcn/editor` into `frontend/src/components/editor/` introduces `tooltip.tsx` (`568` lines, **FAIL**) and 5 files over the `350`-line soft warning (`style.css`, `twitter-control.tsx`, `use-link-menu.ts`, `resizable-node-view.tsx`, `icons.tsx`).
   - Either add `frontend/src/components/editor/` to `excludePrefixes` (treating it like vendored UI primitives) **or** install only the minimal `editorcn` `radix-nova` email subset.
2. **Backend email pipeline (`backend/src/lib/email-layout.ts` & `backend/src/jobs/handlers/send-email.content.ts`):**
   - Currently stores plain text in `action_drafts.payload.message` (and optional `payload.email_body`).
   - `renderEmailHtml()` escapes **every** line via `escapeHtml(line)`, so saving raw HTML into `payload.message` would send literal `<p>` and `<strong>` tags to recipients.
   - `OutgoingEmail` already carries both `text` (plain-text fallback) and `html` (rich HTML body).
3. **Approval read-only preview (`frontend/src/features/approvals/components/approval-payload-preview.tsx`):**
   - Currently renders `{parsed.message}` inside `<div className="... whitespace-pre-wrap break-words">`.
   - Needs safe rich rendering if formatted HTML is stored.
4. **Security (OWASP XSS & Email Injection):**
   - Any HTML accepted from the client must be strictly allowlist-sanitized on the **backend** before persistence and email delivery (allow only `p`, `br`, `strong`, `b`, `em`, `i`, `u`, `ul`, `ol`, `li`, and `a` with `http://`, `https://`, or `mailto:` `href`).
   - On the frontend preview, render sanitized HTML without raw unescaped `dangerouslySetInnerHTML` (either parse into React elements or sanitize with a vetted allowlist library).
5. **Attribution (`docs/competition.md`):**
   - Adding Tiptap packages and `editorcn` components requires logging `shadcn-labs/editorcn` (MIT) and Tiptap (MIT) in `docs/competition.md`.

## Primary Sources

- `editorcn` homepage & registry index: `https://www.rtecn.space/r/registry.json`
- `editorcn` `radix-nova` editor bundle: `https://www.rtecn.space/r/styles/radix-nova/editor.json`
- `editorcn` `radix-nova` rich-text-field template: `https://www.rtecn.space/r/styles/radix-nova/rich-text-field.json`
- `editorcn` `radix-nova` email-composer template: `https://www.rtecn.space/r/styles/radix-nova/email-composer.json`
- `editorcn` `radix-nova` static-renderer bundle: `https://www.rtecn.space/r/styles/radix-nova/static-renderer.json`
- `editorcn` GitHub repository & MIT license: `https://github.com/shadcn-labs/editorcn`
- Artha frontend config: `frontend/components.json`, `frontend/package.json`
- Artha approval edit & email flow: `frontend/src/features/approvals/components/approval-edit-form.tsx`, `frontend/src/features/approvals/components/approval-payload-preview.tsx`, `backend/src/modules/approvals/approvals.request.ts`, `backend/src/modules/approvals/approvals-edit.ts`, `backend/src/jobs/handlers/send-email.content.ts`, `backend/src/lib/email-layout.ts`
