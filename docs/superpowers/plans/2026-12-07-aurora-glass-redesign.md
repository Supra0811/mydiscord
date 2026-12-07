# Aurora Glass — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Discord-clone look with the approved "Aurora Glass" identity (Lume), using Spell UI components, motion and a violet/cyan glass system while preserving every feature and platform.

**Architecture:** Tailwind v4 + shadcn/Spell registry provide the component layer; existing semantic CSS classes are re-themed in place rather than rewritten. New reusable pieces (tokens, brand, Spell UI copies, motion) live in focused files under `src/lib` and `src/components`; page-level markup changes stay in the existing `src/ui` files. shadcn primitives (Tooltip, Dialog, ScrollArea) are used only where they replace code without changing behavior; the existing markup stays otherwise.

**Tech Stack:** React 18, TypeScript (strict), Vite 6, Tailwind CSS v4, shadcn CLI + `@spell` registry, `motion`, Vitest + Testing Library, `@fontsource-variable/*`, Firebase (unchanged), Electron/Capacitor (branding strings only).

**Spec:** `docs/superpowers/specs/2026-12-07-aurora-glass-redesign-design.md`

## Global Constraints

- Dark theme only. Brand name **Lume**, tagline **"Conversas que brilham"**.
- Keep all existing functionality, routes, state, shortcuts, ARIA labels and flows. No backend/Firebase/WebRTC/store changes.
- Accent presets: violet `#8b5cf6`, cyan `#22d3ee`, magenta `#e879f9`, amber `#fbbf24`; brand gradient `linear-gradient(135deg, #8b5cf6, #22d3ee)` is fixed.
- App user accent CSS variable is **`--accent-user`**; shadcn/Tailwind `--accent` stays a subtle surface color. Never collide them.
- Fonts: `Inter Variable` (UI), `Space Grotesk Variable` (display), bundled via `@fontsource-variable`.
- Mobile keeps today's behavior: bottom server rail + sidebar drawer, ~700 px breakpoint, members hidden 900–1199 px. No new navigation.
- Spell UI WebGL (Animated Gradient / Light Rays) only on auth/empty states, lazy, with CSS fallback. Never behind the chat.
- Respect `prefers-reduced-motion`; no transform/scale/WebGL motion when requested.
- WCAG AA contrast, visible `:focus-visible`, touch targets ≥40 px.
- Platform rebrand is limited to visible strings/config and raster icons; native logic untouched.
- `npm run build` and `npm test` must pass. Node ≥20.
- Visual work is verified with screenshots at 1440 px, 834 px and 390 px; authenticated screens use the two test accounts created in Task 7.

## Review Focus

1. **Legacy/invalid accent in `localStorage`** — an old Discord hex or garbage must map to a valid preset and never leave buttons/focus without a color. Test: Task 2 (`migrateAccent` cases).
2. **Reduced-motion users** — no WebGL, transforms or scale; content must still appear. Test: Task 6 (fallback rendering) and Task 13 (global media query check).
3. **Long content** — long server/channel/user names, long messages and wide attachments must truncate/wrap without breaking the new rail/sidebar/composer. Verification: Task 8–9 screenshot checks at 390 px, 834 px and 1440 px.
4. **No WebGL / context loss** — the auth background must degrade to a CSS gradient without crashing. Test: Task 6 (canvas absent in fallback).
5. **Mobile keyboard & drawer** — composer stays above the keyboard/safe area and the drawer stays keyboard-accessible. Verification: Task 13 manual checklist at 390 px plus safe-area check.

---

### Task 1: Tooling foundation (Tailwind, shadcn, tests)

**Files:**
- Modify: `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `src/main.tsx`
- Create: `src/index.css`, `src/lib/utils.ts`, `src/lib/utils.test.ts`, `vitest.config.ts`, `src/test/setup.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `cn(...inputs: ClassValue[]): string`; `npm test` runs Vitest; `@/*` alias; `@spell` registry configured.

- [ ] **Step 1: Install dependencies**

```bash
NODE_ENV=development npm install --include=dev
npm install tailwindcss @tailwindcss/vite motion clsx tailwind-merge @fontsource-variable/inter @fontsource-variable/space-grotesk
npm install -D @types/node vitest jsdom @testing-library/react @testing-library/user-event
```

- [ ] **Step 2: Write the failing `cn` test**

`src/lib/utils.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('merges conditional classes and drops falsy values', () => {
    expect(cn('a', false && 'b', ['c'], undefined)).toBe('a c');
  });
  it('lets later Tailwind utilities win', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4');
  });
});
```

- [ ] **Step 3: Run it and confirm it fails**

Run: `npx vitest run src/lib/utils.test.ts`
Expected: FAIL — cannot resolve `./utils`.

- [ ] **Step 4: Implement `cn`**

`src/lib/utils.ts`:
```ts
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

- [ ] **Step 5: Run it and confirm it passes**

Run: `npx vitest run src/lib/utils.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Configure Vite, TS aliases, and Vitest**

- `vite.config.ts`: add `tailwindcss()` and `resolve.alias['@'] = path.resolve(__dirname, './src')`.
- `tsconfig.json` and `tsconfig.app.json`: add `baseUrl: "."` and `paths: { "@/*": ["./src/*"] }`.
- `vitest.config.ts`: `environment: 'jsdom'`, `setupFiles: ['./src/test/setup.ts']`, same `@` alias, React plugin.
- `src/test/setup.ts`: import `@testing-library/jest-dom/vitest`; `afterEach(cleanup)`; mock `window.matchMedia` and `ResizeObserver` for `motion`.
- `package.json` scripts: `"test": "vitest run"`, `"test:watch": "vitest"`.

- [ ] **Step 7: Initialize Tailwind and shadcn**

- Create `src/index.css` with `@import "tailwindcss";`.
- Run `npx shadcn@latest init -d`.
- Merge shadcn's generated theme variables into `src/index.css`; do not delete the `@import "tailwindcss"`.
- In `components.json`, set aliases (`@/components`, `@/components/ui`, `@/lib/utils`) and add:
```json
"registries": { "@spell": "https://spell.sh/r/{name}.json" }
```

- [ ] **Step 8: Wire global styles and fonts**

`src/main.tsx` imports, in order:
```ts
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './index.css';
import './ui/styles.css';
```

- [ ] **Step 9: Verify build and tests**

Run: `npm test && npm run build`
Expected: tests PASS; build completes.

- [ ] **Step 10: Commit**

```bash
git add package.json package-lock.json vite.config.ts vitest.config.ts tsconfig.json tsconfig.app.json src/index.css src/lib/utils.ts src/lib/utils.test.ts src/test/setup.ts src/main.tsx components.json
git commit -m "chore: add tailwind, shadcn registry and vitest foundation"
```

---

### Task 2: Design tokens, accent logic, ambient background

**Files:**
- Modify: `src/index.css`, `src/ui/styles.css` (`:root` + accent references)
- Create: `src/lib/theme.ts`, `src/lib/theme.test.ts`, `src/components/brand/AuroraBackground.tsx`, `src/components/brand/AuroraBackground.test.tsx`

**Interfaces:**
- Consumes: `cn` from Task 1.
- Produces:
```ts
export type AccentId = 'violet' | 'cyan' | 'magenta' | 'amber';
export type AccentPreset = { id: AccentId; label: string; hex: string; foreground: string };
export const ACCENT_PRESETS: readonly AccentPreset[];
export const DEFAULT_ACCENT_HEX: string;
export function migrateAccent(stored: string | null | undefined): AccentPreset;
export function applyAccent(preset: AccentPreset, root?: HTMLElement): void;
```

- [ ] **Step 1: Write failing accent tests**

`src/lib/theme.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { ACCENT_PRESETS, DEFAULT_ACCENT_HEX, applyAccent, migrateAccent } from './theme';

describe('migrateAccent', () => {
  it.each([
    ['#5865f2', 'violet'],
    ['#23a559', 'cyan'],
    ['#eb459e', 'magenta'],
    ['#f0a020', 'amber'],
    ['#8B5CF6', 'violet'],
    ['#22d3ee', 'cyan'],
  ])('maps %s to %s', (stored, id) => {
    expect(migrateAccent(stored).id).toBe(id);
  });
  it('falls back to the default for null, empty and junk', () => {
    expect(migrateAccent(null).hex).toBe(DEFAULT_ACCENT_HEX);
    expect(migrateAccent('').hex).toBe(DEFAULT_ACCENT_HEX);
    expect(migrateAccent('nonsense').hex).toBe(DEFAULT_ACCENT_HEX);
  });
});

describe('applyAccent', () => {
  it('writes the user accent variables, not shadcn --accent', () => {
    const root = document.createElement('div');
    applyAccent(ACCENT_PRESETS[1], root);
    expect(root.style.getPropertyValue('--accent-user')).toBe(ACCENT_PRESETS[1].hex);
    expect(root.style.getPropertyValue('--accent-foreground')).toBe(ACCENT_PRESETS[1].foreground);
    expect(root.style.getPropertyValue('--accent')).toBe('');
  });
});
```

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/lib/theme.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `theme.ts`**

Presets exactly:
- violet `#8b5cf6`, cyan `#22d3ee`, magenta `#e879f9`, amber `#fbbf24`.
- `foreground`: white for violet/magenta/cyan, `#1a1206` for amber (AA on amber).
- Legacy map: `#5865f2→violet`, `#23a559→cyan`, `#eb459e→magenta`, `#f0a020→amber`.
- `migrateAccent` lowercases/trims input, returns matching preset for legacy or current hex, else default.
- `applyAccent` sets `--accent-user` and `--accent-foreground` on `root ?? document.documentElement`.

- [ ] **Step 4: Run and confirm it passes**

Run: `npx vitest run src/lib/theme.test.ts`
Expected: PASS.

- [ ] **Step 5: Add tokens to `src/index.css`**

Keep shadcn semantic variables but map them to Aurora values. Required:
- `--background: #07070b`, `--foreground: #e8eaf6`, `--card: rgba(20,20,32,.72)`, `--border: rgba(255,255,255,.08)`, `--muted-foreground: #9aa0b8`, `--primary: #8b5cf6`, `--primary-foreground: #ffffff`, `--ring: var(--accent-user)`.
- `--accent` (shadcn surface): `rgba(255,255,255,.06)` — **not** the user accent.
- Custom: `--accent-user: #8b5cf6`, `--brand-gradient`, `--surface`, `--surface-strong`, `--line`, `--glow`, `--radius-panel: 24px`.
- `@theme inline` mappings so `bg-background`, `text-foreground`, `border-border`, `font-display` work.
- `--font-sans: "Inter Variable", ...`; `--font-display: "Space Grotesk Variable", ...`.

- [ ] **Step 6: Rename app accent references**

In `src/ui/styles.css`, replace `var(--accent)` with `var(--accent-user)` (mechanical). Do not touch Tailwind's `--accent` in `src/index.css`. Verify with `grep -n "var(--accent)" src/ui/styles.css` → no results.

- [ ] **Step 7: Write the ambient background test**

`src/components/brand/AuroraBackground.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AuroraBackground } from './AuroraBackground';

describe('AuroraBackground', () => {
  it('renders a decorative, non-interactive backdrop', () => {
    render(<AuroraBackground />);
    const el = screen.getByTestId('aurora-background');
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });
});
```

- [ ] **Step 8: Implement `AuroraBackground`**

Props: `{ className?: string }`. Renders `<div data-testid="aurora-background" aria-hidden="true" className={cn('auroraBackground', className)} />`. CSS-only aurora lives in `src/ui/styles.css` (radial gradients, slow keyframes, `pointer-events: none`, `position: fixed`, `inset: 0`); pausing with `document.hidden` is optional CSS via `animation-play-state`.

- [ ] **Step 9: Run tests and build**

Run: `npm test && npm run build`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add src/index.css src/ui/styles.css src/lib/theme.ts src/lib/theme.test.ts src/components/brand/AuroraBackground.tsx src/components/brand/AuroraBackground.test.tsx
git commit -m "feat: add aurora tokens, accent presets and ambient background"
```

---

### Task 3: Lume brand identity (logo, favicon, metadata)

**Files:**
- Create: `src/lib/brand.ts`, `src/components/brand/Logo.tsx`, `src/components/brand/Logo.test.tsx`, `public/brand-mark.svg`, `public/favicon.svg`
- Modify: `index.html`, `README.md`

**Interfaces:**
- Consumes: `cn`.
- Produces: `BRAND` constant; `BrandMark({ size?: number; className?: string })`; `BrandWordmark({ className?: string })`.

- [ ] **Step 1: Write failing brand tests**

`src/components/brand/Logo.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandMark, BrandWordmark } from './Logo';
import { BRAND } from '../../lib/brand';

describe('brand', () => {
  it('exposes the approved name and tagline', () => {
    expect(BRAND.name).toBe('Lume');
    expect(BRAND.tagline).toBe('Conversas que brilham');
  });
  it('renders a decorative mark and the wordmark text', () => {
    render(<><BrandMark /><BrandWordmark /></>);
    expect(screen.getByTestId('brand-mark').getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('Lume')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/components/brand/Logo.test.tsx`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `brand.ts` and `Logo.tsx`**

- `BRAND = { name: 'Lume', tagline: 'Conversas que brilham' } as const`.
- `BrandMark`: inline SVG spark (four-point star) inside a rounded gradient orb; `data-testid="brand-mark"`, `aria-hidden="true"`, unique gradient id via `useId`.
- `BrandWordmark`: `<span className={cn('brandWordmark', className)}>Lume</span>` so tests find the text.

- [ ] **Step 4: Run and confirm it passes**

Run: `npx vitest run src/components/brand/Logo.test.tsx`
Expected: PASS.

- [ ] **Step 5: Create SVG assets**

- `public/brand-mark.svg`: standalone spark/orb with `#8b5cf6 → #22d3ee`.
- `public/favicon.svg`: 64×64 version with dark rounded-square background.
- `index.html`: title `Lume`, `theme-color` `#07070b`, `meta name="description"` with the tagline, favicon link to `/favicon.svg`, keep `/brand-logo.png` as fallback? Remove the old favicon reference; keep `brand-logo.png` file.
- `README.md`: update the H1 and first paragraph to Lume (leave technical docs intact).

- [ ] **Step 6: Verify build**

Run: `npm run build`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/brand.ts src/components/brand/Logo.tsx src/components/brand/Logo.test.tsx public/brand-mark.svg public/favicon.svg index.html README.md
git commit -m "feat: introduce Lume brand identity and assets"
```

---

### Task 4: Spell UI text motion components

**Files:**
- Create: `src/components/spellui/shimmer-text.tsx`, `src/components/spellui/shimmer-text.test.tsx`, `src/components/spellui/blur-reveal.tsx`, `src/components/spellui/blur-reveal.test.tsx`, `src/components/spellui/words-stagger.tsx` (optional)

**Interfaces:**
- Consumes: `cn`, `motion`.
- Produces: `ShimmerText({ children, className?, duration?, delay? })`; `BlurReveal({ children, className?, delay?, duration? })`.

- [ ] **Step 1: Add components through the registry**

```bash
npx shadcn@latest add @spell/shimmer-text
npx shadcn@latest add @spell/blur-reveal
```
Move generated files to `src/components/spellui/` and update imports to `@/lib/utils`.

- [ ] **Step 2: Write failing render tests**

```tsx
// shimmer-text.test.tsx
render(<ShimmerText>Bem-vindo</ShimmerText>);
expect(screen.getByText('Bem-vindo')).toBeTruthy();

// blur-reveal.test.tsx
render(<BlurReveal>Escolha seu nome</BlurReveal>);
expect(screen.getByText('Escolha seu nome')).toBeTruthy();
```

Also assert that `BlurReveal` renders a plain wrapper (no transform styles) when `useReducedMotion` is mocked to `true`. Use `vi.mock('motion/react', ...)` with a pass-through `motion.div`.

- [ ] **Step 3: Run and confirm they fail**

Run: `npx vitest run src/components/spellui`
Expected: FAIL — missing modules.

- [ ] **Step 4: Implement the components**

- Adapt Spell code to React 18/Vite; remove `"use client"`/Next directives.
- Both accept `className` and merge with `cn`.
- `BlurReveal` respects `useReducedMotion()` from `motion/react`: reduced → only opacity (no blur/translate).
- Keep animations one-shot on mount.

- [ ] **Step 5: Run and confirm they pass**

Run: `npx vitest run src/components/spellui`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/spellui
git commit -m "feat: add spell ui shimmer and blur reveal text components"
```

---

### Task 5: Spell UI controls and feedback

**Files:**
- Create: `src/components/spellui/rich-button.tsx`, `flow-button.tsx`, `label-input.tsx`, `badge.tsx`, `kbd.tsx`, `spinner.tsx`, `bars-spinner.tsx`, `fallback-avatar.tsx` (+ one `.test.tsx` per component with behavior)

**Interfaces:**
- Consumes: `cn`, `motion`.
- Produces:
```ts
RichButton({ variant?: 'primary'|'secondary'|'ghost'|'danger'; size?: 'sm'|'md'|'lg'; ...ButtonHTMLAttributes })
FlowButton(same props)
LabelInput({ label: string; value: string; onChange: (e: ChangeEvent<HTMLInputElement>) => void; type?: string; placeholder?: string; required?: boolean; minLength?: number; maxLength?: number; autoComplete?: string })
Badge({ children: ReactNode; variant?: 'default'|'success'|'warning'|'danger'|'info'; size?: 'sm'|'md' })
Kbd({ keys: string[]; className?: string })
Spinner({ size?: number; className?: string; label?: string })
BarsSpinner({ className?: string; label?: string })
FallbackAvatar({ name: string; size?: number; className?: string })
```

- [ ] **Step 1: Add components through the registry**

```bash
npx shadcn@latest add @spell/rich-button @spell/flow-button @spell/label-input @spell/badge @spell/kbd @spell/spinner @spell/bars-spinner @spell/fallback-avatar
```
Move to `src/components/spellui/`, adapt imports.

- [ ] **Step 2: Write failing tests**

- `label-input.test.tsx`: renders the label; typing calls `onChange`; clicking the visibility toggle changes input `type` from `password` to `text`.
- `fallback-avatar.test.tsx`: `name="Ana Silva"` shows `AS`; two renders with the same name produce the same inline style; empty name shows `?`.
- `kbd.test.tsx`: `keys={['Shift','Enter']}` renders both.
- `badge.test.tsx`: `variant="success"` includes `badgeSuccess` in `className`.
- `spinner.test.tsx`: has `role="status"` and the provided `aria-label`.
- `rich-button.test.tsx`: click calls `onClick`; `disabled` blocks it.

- [ ] **Step 3: Run and confirm they fail**

Run: `npx vitest run src/components/spellui`
Expected: FAIL — missing modules/behavior.

- [ ] **Step 4: Implement/adapt**

- `RichButton` and `FlowButton` render `<button type="button">` unless `type` is passed; forward `className`, `disabled`, `onClick`, `aria-*`.
- `LabelInput` uses a real `<label>` + `htmlFor`/`id` (from `useId`) so `getByLabelText` works; keeps Spell's floating label and eye toggle.
- `FallbackAvatar` computes initials (first letters of up to two words, uppercase) and a deterministic hue from `name` (e.g., char-code sum mod 360) → inline gradient. This replaces non-photo avatars later.
- `Spinner`/`BarsSpinner` include `role="status"` + visually hidden label.
- Use only the parts of Spell's styling that fit; remove unused props rather than leaving dead code (`noUnusedLocals`).

- [ ] **Step 5: Run and confirm they pass**

Run: `npx vitest run src/components/spellui && npm run build`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/spellui
git commit -m "feat: add spell ui controls, badges, kbds and loaders"
```

---

### Task 6: Spell UI backgrounds and interactive card

**Files:**
- Create: `src/components/spellui/animated-gradient.tsx`, `animated-gradient.test.tsx`, `light-rays.tsx` (optional), `tilt-card.tsx`, `tilt-card.test.tsx`

**Interfaces:**
- Consumes: `cn`, `motion`, `migrateAccent`-independent.
- Produces: `AnimatedGradient({ config?, className?, style? })`, `LightRays`, `TiltCard({ children, className?, disabled? })`.

- [ ] **Step 1: Add components**

```bash
npx shadcn@latest add @spell/animated-gradient @spell/light-rays @spell/tilt-card
```
Install any shader dependency the registry adds (likely `ogl`) only if the component needs it.

- [ ] **Step 2: Write failing fallback tests**

- `animated-gradient.test.tsx`: mock `motion/react`'s `useReducedMotion` to `true`; render; assert a `data-testid="animated-gradient-fallback"` exists and `container.querySelector('canvas')` is `null`.
- `tilt-card.test.tsx`: with reduced motion mocked `true`, rendering does not attach `onMouseMove` and still renders children; with `false`, children render too.

- [ ] **Step 3: Run and confirm they fail**

Run: `npx vitest run src/components/spellui`
Expected: FAIL.

- [ ] **Step 4: Implement fallback and lazy loading**

- `AnimatedGradient`: if `useReducedMotion()` or no WebGL context, render a CSS radial-gradient fallback (`data-testid="animated-gradient-fallback"`); otherwise mount the WebGL canvas lazily (`React.lazy`/dynamic import) and pause on `visibilitychange`.
- Use config `{ preset: 'custom', color1: '#07070b', color2: '#1b0b3a', color3: '#062a3a', speed: 18, swirl: 55 }` as the default export for auth.
- `TiltCard`: disabled on touch (`matchMedia('(pointer: coarse)')`) and reduced motion; subtle max tilt ~6°.
- `LightRays` is optional: ship only if it stays under ~20 KB gzipped and does not delay the login; otherwise delete the file and note it in the commit message.

- [ ] **Step 5: Run and confirm they pass**

Run: `npx vitest run src/components/spellui && npm run build`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/spellui package.json package-lock.json
git commit -m "feat: add animated gradient fallback and tilt card"
```

---

### Task 7: Auth and onboarding redesign

**Files:**
- Create: `src/ui/auth/Login.tsx`, `src/ui/auth/Login.test.tsx`, `src/ui/auth/Onboard.tsx`, `src/ui/auth/Onboard.test.tsx`
- Modify: `src/ui/App.tsx` (remove local `Login`/`Onboard`, import new files, loading state), `src/ui/styles.css` (auth/loading sections)

**Interfaces:**
- Consumes: brand, Spell UI text/controls/backgrounds, `BRAND`.
- Produces: `Login` with the same props as today (`onLogin`, `onSignup`, `onGoogle`, `onResetPassword`, `error`, `setError`); `Onboard` with `{ save, error, setError }`.

- [ ] **Step 1: Write failing Login tests**

```tsx
const props = { onLogin: vi.fn(), onSignup: vi.fn(), onGoogle: vi.fn(), onResetPassword: vi.fn(), error: '', setError: vi.fn() };
render(<Login {...props} />);
await user.type(screen.getByLabelText(/e-mail/i), 'a@b.com');
await user.type(screen.getByLabelText(/senha/i), 'segredo');
await user.click(screen.getByRole('button', { name: /entrar/i }));
expect(props.onLogin).toHaveBeenCalledWith('a@b.com', 'segredo');
```

Second test: click "Cadastre-se", button becomes "Criar conta", submit calls `onSignup`.
Third: "Continuar com Google" calls `onGoogle`.

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/ui/auth`
Expected: FAIL — modules not found.

- [ ] **Step 3: Move and restyle `Login`/`Onboard`**

- Copy the existing components verbatim into `src/ui/auth/Login.tsx` / `Onboard.tsx`, exporting them and importing `message` helper (move `message` to `src/lib/errors.ts` if it is local to `App.tsx`; keep behavior identical).
- Replace auth markup with: `AnimatedGradient` background + `AuroraBackground` fallback overlay, glass `authCard`, `BrandMark`/`BrandWordmark` + `ShimmerText` tagline, `BlurReveal` heading, `LabelInput` for email/password, `RichButton` submit, `FlowButton` Google, `Kbd` hint (`Enter`), `Spinner`/`BarsSpinner` loading.
- Preserve: password reset flow, create/sign-in toggle, error/success text, all aria labels.
- `App.tsx`: import from `./auth/Login` and `./auth/Onboard`; loading state renders `Spinner`/`ShimmerText` "Conectando…" on the aurora background.

- [ ] **Step 4: Run tests and build**

Run: `npm test && npm run build`
Expected: PASS.

- [ ] **Step 5: Create the two test accounts and seed data**

Using `npm run dev` in a browser:
1. Sign up `lume.qa.a@example.com` / a documented password → complete onboarding (`qa_alice`).
2. Sign up `lume.qa.b@example.com` / same password → complete onboarding (`qa_bob`).
3. As A: create server `QA Aurora`, text channel `#geral`, voice channel `Voz`, send 3 messages (one long, one with emoji, one with an image attachment if storage is configured).
4. As B: join via invite, join `#geral`, reply.
5. Start a DM A↔B, exchange 2 messages.
6. Record credentials in a local note (not committed) and note that Firebase Auth users must be deleted via the Firebase Console at cleanup.

- [ ] **Step 6: Visual verification**

Run dev server; screenshot login, create-account and onboarding at 1440, 834 and 390 px (with and without reduced motion emulation). Check: gradient loads, text readable, form usable, no console errors.

- [ ] **Step 7: Commit**

```bash
git add src/ui/auth src/ui/App.tsx src/ui/styles.css src/lib/errors.ts
git commit -m "feat: rebuild auth and onboarding with aurora glass"
```

---

### Task 8: App shell, rail, sidebar and members

**Files:**
- Modify: `src/ui/App.tsx` (shell markup ~871–1390), `src/ui/styles.css` (shell/rail/sidebar/header/members/toasts sections)

**Interfaces:**
- Consumes: brand, `AuroraBackground`, `Badge`, existing state/handlers.
- Produces: no new exports; same behavior and class names, plus wrapper classes `appFrame`, `appSurface`, `appMain`.

- [ ] **Step 1: Restructure the shell markup**

- Wrap the existing `<main className="shell">` content in `<div className="appFrame">` with `<AuroraBackground />` behind it.
- Add `appSurface` to rail/sidebar/main panels; keep every existing `className` used by CSS/behavior.
- Replace the `homeIcon` image with `BrandMark`; keep the button title/aria.
- Add `Badge` for unread counts and mention pills where counts are rendered today.
- Do not change event handlers, ordering, or mobile toggles.

- [ ] **Step 2: Re-theme shell CSS**

- New frame: inset 12 px, radius 24 px, border `--line`, shadow, `backdrop-filter`; remove Discord grays from `.serverRail`, `.channelSide`, `.mainPanel`, `.serverHeader`, `.channelList`, `.members`, `.selfPanel`.
- Rail: 76 px, squircle icons, active pill + gradient, hover elevation.
- Sidebar: 264 px, glass, active item gradient/left bar, labels 11 px uppercase tracking.
- Members: cards with hover, presence ring.
- Toasts/notices/incoming-call: glass + glow.
- Mobile: full-bleed frame, keep bottom rail and drawer exactly; safe-area padding.

- [ ] **Step 3: Check long-content behavior**

Add `min-width: 0` + ellipsis to channel/server/user names; add `overflow-wrap: anywhere` in message text containers. Verify at 390 px with a 40-char channel name and 40-char server name (temporarily via devtools).

- [ ] **Step 4: Build and screenshot**

Run: `npm run build`
Screenshots at 1440/834/390 px: shell with server, home/DMs, active channel, members, status menu, toast. Expected: no overflow, no console errors, drawer works.

- [ ] **Step 5: Commit**

```bash
git add src/ui/App.tsx src/ui/styles.css
git commit -m "feat: restyle shell, rail and sidebar with aurora glass"
```

---

### Task 9: Chat and DM surfaces with message motion

**Files:**
- Create: `src/lib/motion.ts`, `src/lib/motion.test.ts`
- Modify: `src/ui/Chat.tsx`, `src/ui/DmChat.tsx`, `src/ui/styles.css` (chat/header/messages/composer/pinned/search/typing/welcome sections)

**Interfaces:**
- Consumes: `Badge`, `Kbd`, `Spinner`, `motion`.
- Produces:
```ts
export const MOTION: { ease: [number, number, number, number]; hover: number; ui: number; modal: number };
export function fadeUp(reduced: boolean): Variants;
export function modalIn(reduced: boolean): Variants;
```

- [ ] **Step 1: Write failing motion tests**

`src/lib/motion.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { fadeUp, modalIn } from './motion';

it('removes transform when reduced motion is on', () => {
  expect(fadeUp(true).hidden).not.toHaveProperty('y');
  expect(fadeUp(false).hidden).toHaveProperty('y');
});
it('keeps modals fade-only when reduced', () => {
  expect(modalIn(true).hidden).not.toHaveProperty('scale');
  expect(modalIn(false).hidden).toHaveProperty('scale');
});
```

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/lib/motion.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `motion.ts`**

- `MOTION = { ease: [0.2, 0.8, 0.2, 1], hover: 0.12, ui: 0.2, modal: 0.32 }`.
- `fadeUp(false)`: hidden `{ opacity: 0, y: 8 }`, visible `{ opacity: 1, y: 0, transition: { duration: 0.2, ease: MOTION.ease } }`.
- `fadeUp(true)`: opacity only.
- `modalIn(false)`: hidden `{ opacity: 0, scale: 0.98 }`; reduced: opacity only.

- [ ] **Step 4: Restyle Chat and DM**

- Header: 64 px, glass, `Kbd` hint for search (`/` or `Esc` as already implemented), Badge for pin count.
- Messages: more spacing, hover surface, `messageAuthor` accent, mention highlight with gradient, reaction chips glass.
- Composer: floating pill, focus glow, circular icon buttons, `Kbd` hint (`Enter` / `Shift+Enter`); keep attachments, emoji, GIF, voice recorder behavior and all aria labels.
- Pinned drawer/search banner/typing/welcome: glass + tokens.
- Wrap each message in `motion.div` with `initial="hidden" animate="visible"` and `variants={fadeUp(reduced)}` keyed by message id — existing messages do not re-animate; only new mounts do. Disable layout animations.
- `DmChat` gets the same treatment plus `BlurReveal` on the welcome identity.

- [ ] **Step 5: Run tests, build and screenshot**

Run: `npm test && npm run build`
Screenshots at 1440/834/390 px: channel chat with 3+ messages, long message, reactions, pinned, search, typing, DM welcome, composer with attachment chip. Expected: readable, no overflow, motion subtle, no console errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/motion.ts src/lib/motion.test.ts src/ui/Chat.tsx src/ui/DmChat.tsx src/ui/styles.css
git commit -m "feat: restyle chat and DMs with glass surfaces and motion"
```

---

### Task 10: Voice, profile, modals, pickers, loading and empty states

**Files:**
- Modify: `src/ui/VoiceRoom.tsx`, `src/ui/UserProfileDialog.tsx`, `src/ui/App.tsx` (modals, empty state, notices), `src/ui/EmojiPicker.tsx`, `src/ui/GifPicker.tsx`, `src/ui/VoiceRecorder.tsx`, `src/ui/MessageAttachments.tsx`, `src/ui/Avatar.tsx`, `src/ui/styles.css`

**Interfaces:**
- Consumes: `TiltCard`, `FallbackAvatar`, `Spinner`/`BarsSpinner`, `Badge`, `BlurReveal`.
- Produces: `Avatar` renders `FallbackAvatar` when there is no `src` (same public props).

- [ ] **Step 1: Update `Avatar` fallback**

`Avatar.tsx`: when `src` is missing, render `FallbackAvatar` with the same `name` and size; keep the status dot wrapper and class names. Add a test `src/ui/Avatar.test.tsx`: renders initials for a missing photo; renders `<img>` when `src` is present.

- [ ] **Step 2: Restyle voice surfaces**

- Voice room: dark stage, soft glow, rounded tiles, pill controls; connecting state uses `BarsSpinner` + text.
- Mini player: glass card, status dot glow, controls consistent.
- Preserve PiP classes and behavior.

- [ ] **Step 3: Restyle profile, modals, pickers, notices**

- Profile: wrap the dialog body in `TiltCard` (disabled on touch/reduced motion); gradient cover; presence badge.
- Modals (create server/channel, settings, confirmations): glass, radius 20, backdrop blur, `modalIn` entrance.
- Emoji/GIF pickers and voice recorder: glass panels, consistent radii/borders.
- Empty state: aurora + `BrandMark` + `BlurReveal` heading + `RichButton` CTA; optional `LightRays` only if shipped.
- Notices/toasts: glass + `Badge`; error text uses `--danger`.
- Loading: `BarsSpinner` + "Conectando…" with `ShimmerText`.

- [ ] **Step 4: Run tests and build**

Run: `npm test && npm run build`
Expected: PASS.

- [ ] **Step 5: Visual verification**

Screenshots: voice room (waiting + connected), mini player, profile, create-server modal, settings, emoji/GIF panels, empty state, toast. Expected: consistent glass system, readable, no clipped controls.

- [ ] **Step 6: Commit**

```bash
git add src/ui/VoiceRoom.tsx src/ui/UserProfileDialog.tsx src/ui/App.tsx src/ui/EmojiPicker.tsx src/ui/GifPicker.tsx src/ui/VoiceRecorder.tsx src/ui/MessageAttachments.tsx src/ui/Avatar.tsx src/ui/Avatar.test.tsx src/ui/styles.css
git commit -m "feat: restyle voice, profile, modals and pickers"
```

---

### Task 11: Accent picker integration and migration

**Files:**
- Create: `src/ui/AccentPicker.tsx`, `src/ui/AccentPicker.test.tsx`
- Modify: `src/ui/App.tsx` (accent init ~167, save ~847, settings ~1569–1624), `src/ui/styles.css` (`.accentChoices`, `.accentChoice`)

**Interfaces:**
- Consumes: `ACCENT_PRESETS`, `migrateAccent`, `applyAccent`.
- Produces: `AccentPicker({ value, onChange }: { value: string; onChange: (hex: string) => void })`.

- [ ] **Step 1: Write failing picker tests**

```tsx
render(<AccentPicker value={ACCENT_PRESETS[0].hex} onChange={fn} />);
expect(screen.getAllByRole('button')).toHaveLength(4);
expect(screen.getByRole('button', { name: /ciano/i }).getAttribute('aria-pressed')).toBe('false');
await user.click(screen.getByRole('button', { name: /ciano/i }));
expect(fn).toHaveBeenCalledWith(ACCENT_PRESETS[1].hex);
```

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/ui/AccentPicker.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `AccentPicker`**

Buttons with `aria-label={preset.label}`, `aria-pressed={value === preset.hex}`, `className={cn('accentChoice', selected && 'chosen')}`, inline `backgroundColor`, title with the hex.

- [ ] **Step 4: Wire migration and apply**

- On app start: `applyAccent(migrateAccent(localStorage.getItem('chat-accent')))`; write the migrated hex back to `localStorage`.
- Settings: `useState` initialized with `migrateAccent(...).hex`; render `<AccentPicker value={accent} onChange={setAccent} />`.
- On save: persist and `applyAccent(migrateAccent(accent))`.
- Remove the old hex array.

- [ ] **Step 5: Verify all presets**

Run tests/build; in the browser, pick each preset and confirm buttons, focus rings, active channel and badges update with AA contrast. Reload to confirm persistence. Set `chat-accent` to `#23a559` in devtools and reload → cyan.

- [ ] **Step 6: Commit**

```bash
git add src/ui/AccentPicker.tsx src/ui/AccentPicker.test.tsx src/ui/App.tsx src/ui/styles.css
git commit -m "feat: add aurora accent presets with legacy migration"
```

---

### Task 12: Platform rebrand and raster assets

**Files:**
- Create: `scripts/brand-assets.mjs`
- Modify: `package.json` (script), `electron/main.cjs`, `portapp/package.json`, `android/app/src/main/res/values/strings.xml`, `capacitor.config.ts`, generated `public/brand-logo.png` and Android mipmaps

**Interfaces:**
- Consumes: `public/brand-mark.svg`/`public/favicon.svg` from Task 3.
- Produces: `npm run brand:assets` generates rasters; visible platform names become Lume.

- [ ] **Step 1: Add the raster script**

- Install `sharp` as a devDependency.
- `scripts/brand-assets.mjs` reads `public/brand-mark.svg` and writes:
  - `public/brand-logo.png` (1024×1024, transparent or dark rounded background).
  - Android: `mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png` (48/72/96/144/192) and `ic_launcher_round.png` (same sizes, circular mask), `ic_launcher_foreground.png` (108/162/216/324/432).
- `package.json`: `"brand:assets": "node scripts/brand-assets.mjs"`.

- [ ] **Step 2: Run it and verify output**

Run: `npm run brand:assets`
Then verify with a one-off `node -e` using `sharp(...).metadata()` that each output exists and has the expected dimensions.

- [ ] **Step 3: Update platform strings/config**

- `electron/main.cjs`: `'Meu Discord'` → `'Lume'` in tray labels/tooltips and window `title`; `backgroundColor: '#07070b'`.
- `portapp/package.json`: `productName: "Lume"`, description and macOS usage texts (`O Lume ...`), `dmg.title`/`shortcutName` → Lume. Keep `appId`/`name` unchanged.
- `android/app/src/main/res/values/strings.xml`: `app_name` and `title_activity_main` → `Lume`; keep `package_name`/`custom_url_scheme`.
- `capacitor.config.ts`: `appName: 'Lume'`; keep `appId`.
- Generate `portapp/build` icons from a 1024 PNG with `electron-icon-builder` (add as a devDependency in `portapp` or run via `npx`). If the tool cannot produce both `.icns` and `.ico` on this machine, leave the existing binaries and record it as a builder follow-up; do not hand-craft invalid files.

- [ ] **Step 4: Verify no old brand remains in visible surfaces**

```bash
grep -rn "Meu Discord" electron portapp/package.json capacitor.config.ts android/app/src/main/res/values index.html src | grep -v node_modules
```
Expected: no hits (comments/internal package ids excluded).

- [ ] **Step 5: Build and smoke test**

Run: `npm run build`
Run Electron: `npm run electron` (or the project's documented two-terminal flow) and check window title/tray.
Android: `npx cap sync android` and confirm `app_name`/icons in the generated resources; native APK build only if the local SDK is available.

- [ ] **Step 6: Commit**

```bash
git add scripts/brand-assets.mjs package.json package-lock.json electron/main.cjs portapp/package.json capacitor.config.ts android/app/src/main/res public/brand-logo.png
git commit -m "chore: rebrand electron, android and capacitor to lume"
```

---

### Task 13: Accessibility, performance, final verification and cleanup

**Files:**
- Modify: `src/ui/styles.css` (focus, reduced motion, contrast fixes), any component needing aria/labels
- Create: `docs/superpowers/plans/2026-12-07-aurora-glass-verification.md` (results, screenshots list, cleanup steps)

**Interfaces:**
- Consumes: everything.
- Produces: verification record; no functional API changes.

- [ ] **Step 1: Global reduced motion and focus pass**

- Add `@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; } }` plus component-level guards.
- Add `:focus-visible { outline: 2px solid var(--accent-user); outline-offset: 2px; }` and ensure no `outline: none` remains without a replacement.
- Verify tab order through rail → sidebar → header → composer → modals; check `aria-label`s still resolve.

- [ ] **Step 2: Contrast and target sizes**

Check text on `--surface`, muted text, buttons with each of the 4 presets, badges, error text. Fix failing pairs (target AA 4.5:1 body / 3:1 large). Ensure icon buttons are ≥40×40 px.

- [ ] **Step 3: Performance sanity**

- Confirm the WebGL background is not mounted on chat/DM/voice.
- Pause/stop the gradient when the tab is hidden; no layout thrash in the message list.
- Compare `dist/assets/*.js` size before/after; if the auth background pushes the entry chunk up >150 KB gzip, lazy-load it behind `React.lazy` and a CSS fallback.

- [ ] **Step 4: Full screenshot matrix**

With the two QA accounts:
- 1440 px: login, onboarding, shell, channel chat, DM, voice, profile, settings, create-server, emoji/GIF, empty state.
- 834 px: shell, chat, members hidden.
- 390 px: login, shell with drawer, chat composer, voice.
- Reduced motion emulation for login and chat.
Expected: consistent Aurora Glass, no overflow, no clipped modals, no console errors.

- [ ] **Step 5: Full functional checklist**

- Login/logout, password reset, Google button (if configured), onboarding.
- Create server/channel, invite, join, send/react/pin/search messages, attachments, emoji/GIF, voice notes.
- DM, voice call UI, mute/deafen/camera/screen-share toggles, mini player, PiP on Android if available.
- Settings: each accent preset, migration from `#23a559`, reload persistence.
- Mobile drawer opens/closes, backdrop works, composer stays above the keyboard/safe area.

- [ ] **Step 6: Build platforms**

Run: `npm test && npm run build`
Electron smoke: window/tray title = Lume, dark background.
Android: `npx cap sync android`; build debug APK if the SDK is installed (`cd android && ./gradlew assembleDebug`). Record result either way.

- [ ] **Step 7: Clean up QA data**

- Delete messages/DM/server documents created for QA (via the app where possible; otherwise Firestore Console).
- Delete `lume.qa.a@example.com` and `lume.qa.b@example.com` in Firebase Authentication Console.
- Remove the local credentials note.
- Write the cleanup + verification record to `docs/superpowers/plans/2026-12-07-aurora-glass-verification.md`.

- [ ] **Step 8: Commit**

```bash
git add src docs/superpowers/plans/2026-12-07-aurora-glass-verification.md
git commit -m "chore: accessibility, performance and verification pass"
```

---

## Self-Review Notes

- Spec coverage: brand (3, 12), tokens/accent (2, 11), Spell UI map (4–6, 9–10), shell/chat/DM/voice/modals (7–10), motion/a11y/perf (9, 13), platforms (3, 12), verification/test data (7, 13).
- Naming collisions resolved: app user accent is `--accent-user`; shadcn `--accent` remains a surface.
- `AnimatedCheckbox` is intentionally dropped: the app has no checkbox UI today; add it only if a real toggle appears (do not invent a settings control just to use the component).
- Deliberately left to the builder: exact glow/blur intensity, final logo geometry, whether `LightRays`/`Marquee`/`WordsStagger` survive, raster tool fallback for `.icns`/`.ico`.
- Known limitation: page-level visual claims are verified by screenshots, not automated visual regression; unit tests target logic and reusable components.
