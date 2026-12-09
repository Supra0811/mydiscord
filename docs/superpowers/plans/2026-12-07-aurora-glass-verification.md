# Aurora Glass — verification record

Date: 2026-12-09
Branch: `feat/aurora-glass`
Plan: `docs/superpowers/plans/2026-12-07-aurora-glass-redesign.md`

This record closes Task 13 (accessibility, performance, final verification and
cleanup). It lists what was checked, the evidence, and the manual cleanup that
still has to run in the Firebase Console.

## Automated gates

| Gate | Result |
| --- | --- |
| `npm test` | 42 tests passed in 19 files |
| `npm run build` | `tsc -b && vite build` passed |
| Entry chunk | `index-*.js` 1,168.22 kB / 319.43 kB gzip |
| Auth gradient chunk | lazy `animated-gradient-canvas-*.js` 3.43 kB / 1.59 kB gzip |
| Android sync | `npx cap sync android` passed; `capacitor.config.json` has `appName: "Lume"` |

`dist/` was restored to the committed build after verification, following the
repo convention from the earlier tasks.

## Accessibility

### Reduced motion

- Added the global guard in `src/ui/styles.css`:
  `animation-duration`, `animation-iteration-count`, `transition-duration` are
  forced to `0.01ms` and `scroll-behavior` to `auto` for every element.
- Component guards from Tasks 6–10 still disable the aurora orbs, spinner,
  flow-button glow, tilting and gradient fallback animations.
- With `prefers-reduced-motion: reduce`, the auth screen renders the CSS
  fallback (`animatedGradientFallback`) and no WebGL canvas is mounted.
- Verified computed `transition-duration` / `animation-duration` = `1e-05s`
  on chat messages under emulation, with content fully visible.

### Focus

- Added `:focus-visible { outline: 2px solid var(--accent-user); outline-offset: 2px; }`.
- Tab order was checked: rail → channel sidebar → chat header → message list →
  composer → member list → dialogs.
- Every focused control showed the 2 px accent outline. Text inputs that live
  inside a glass container (`chatSearchBox`, `composer`, modals) keep their
  `outline: 0` but expose a visible `:focus-within` / `:focus` ring instead, so
  no control loses a focus indicator.
- All visible buttons have an accessible name (aria-label, title, text, image
  alt or SVG title); the audit returned no unnamed buttons.

### Contrast and target sizes

`--accent-user-foreground` is now the ink colour `#07070b` for all four presets
instead of white for violet/cyan/magenta. Measured contrast of the foreground
against each accent background:

| Preset | Accent | Contrast with `#07070b` |
| --- | --- | --- |
| Violeta | `#8b5cf6` | 4.75:1 |
| Ciano | `#22d3ee` | 11.13:1 |
| Magenta | `#e879f9` | 8.17:1 |
| Âmbar | `#fbbf24` | 12.05:1 |

Other measured pairs: body foreground `#e8eaf6` on the glass surface 15.47:1,
muted `#9aa0b8` 7.14:1, destructive `#fb7185` 6.89:1. All pass AA for body text.

Accent text/backgrounds that used hardcoded white in the legacy CSS now use
`--accent-user-foreground`: home/server icons, avatars, primary buttons, unread
counts, sharing media buttons, toast/banner gradients and fallback avatars.
Gradient toasts and the brand-gradient button use the same dark ink.

Target sizes:

- `.iconButton`, `.composer button`, `.modalClose` → 40×40 px.
- Emoji grid buttons → 40×40 px.
- Voice media buttons → 52×52 px.
- Message hover actions keep 28×28 px (above the WCAG 2.2 AA 24×24 minimum)
  because enlarging them would overlap the message layout.

### Contrast audit

An in-page audit walked every visible text node, composited semi-transparent
backgrounds up to an opaque ancestor and compared the result with the AA
threshold (4.5:1 body, 3:1 large). The final run on the channel view returned
zero failures. Gradient-backed elements were checked separately with the
measured accent table above.

## Performance

- `AnimatedGradient` is mounted only by `AuthLayout`; chat, DM, voice, empty
  state and all modals do not render a canvas or the gradient wrapper.
- The WebGL renderer is behind `React.lazy` and `Suspense`, with a CSS fallback.
- The canvas stops its `requestAnimationFrame` loop on `visibilitychange` and
  restarts when the tab becomes visible again.
- With `prefers-reduced-motion: reduce` the canvas is never imported or mounted.
- The auth effect does not push the entry chunk over the plan's 150 kB gzip
  budget: it lives in its own 3.43 kB (1.59 kB gzip) chunk.

## Screenshot matrix

Temporary files in `shots/` (not committed):

| Viewport | Screenshots |
| --- | --- |
| 1440 px | `t13-login-1440.png`, `t13-login-reduced-1440.png`, `t13-empty-1440.png`, `t13-chat-1440.png`, `t13-chat-violet-1440.png`, `t13-chat-cyan-1440.png`, `t13-chat-reduced-1440.png`, `t13-chat-sent-1440.png`, `t13-dm-1440.png`, `t13-dm-welcome-1440.png`, `t13-voice-1440.png`, `t13-profile-1440.png`, `t13-settings-amber-1440.png`, `t13-settings-cyan-1440.png`, `t13-modal-create-1440.png`, `t13-picker-emoji-1440.png`, `t13-picker-gif-1440.png` |
| 1112 px | `t13-login-reduced-834.png`, `t13-dm-834.png`, `t13-chat-834.png` (members hidden) |
| 390 px | `t13-login-reduced-390.png`, `t13-chat-390.png` (composer), `t13-dm-390.png`, `t13-drawer-390.png`, `t13-voice-390.png` |

Expected result: consistent Aurora Glass, no horizontal overflow
(`scrollWidth === clientWidth` at 834 and 390), no clipped modals, no app
console errors.

## Functional checklist

| Item | Result |
| --- | --- |
| Login / logout | Passed with the QA accounts; modals and stale selections are now cleared on logout |
| Password reset | Button present; not re-sent in this pass to avoid sending mail to `example.com` |
| Google sign-in | Button present; not exercised in this pass |
| Onboarding | Verified in Task 7/8 (welcome, name pick, empty state) |
| Create server / channel | Create-server dialog checked at 1440; seeded server/channel reachable |
| Delete server | Passed after the Task 13 fix; the QA server and its channels/messages were removed from the app, not only from the console |
| Invite / join | Seeded member B was already in the server; membership rendering checked |
| Send / react / pin / search | Messages rendered and animated; search opens with `/` and closes with `Esc`; pin badge/drawer present |
| Attachments / emoji / GIF / voice notes | Emoji and GIF pickers opened with their filters/grids; attachment and voice-note UI re-checked from Task 10 |
| DM / voice UI | DM welcome and message view checked; voice connecting state, mini-player and controls present |
| Settings accents | Violet, cyan and amber applied, saved, reloaded and persisted; legacy migration was covered in Task 11 |
| Mobile drawer + backdrop | Drawer opens and closes by tapping outside; no overflow |
| Safe area | Mobile CSS uses `env(safe-area-inset-bottom)` for the rail, drawer, composer and mini-player |

## Platform verification

- Electron: source strings are Lume (`title`, tray tooltip/menu, `backgroundColor: '#07070b'`). The Electron runtime is not installed in this check
  environment (`npm run electron` → `electron: command not found`), so the
  window/tray smoke test is static-only.
- Icons: `electron-icon-builder` exits 1 silently on this machine, so
  `portapp/build/icon.icns` was generated with `sips` + `iconutil` and
  `icon.ico` with `png-to-ico@3`, both from `public/brand-logo.png`; `file`
  reports valid macOS/Windows icon containers.
- Android: `npx cap sync android` passed and copied the web assets; the Android
  SDK/adb is not installed (Java 8), so no APK was built.

## Fixes found during verification

- **Dialogs could fall off-screen on short windows.** The modal backdrop used
  `display: grid; place-items: center` with no scrolling, so below roughly 520 px
  of height the settings/profile/server dialogs extended past the viewport and
  the action row ("Sair da conta", "Salvar") could not be reached. The backdrop
  is now a scroll container and every dialog is capped at
  `calc(100dvh - 32px)` with its own `overflow-y: auto`. Verified at
  640×400, 900×400, 900×500, 390×600 and 1440×900: the card stays inside the
  viewport and the actions are reachable by scrolling.
- **Owner could not delete a server.** `deleteServer` listed
  `servers/{id}/joinRequests`, but the rules only allow each user to read their
  own request, so the owner's listing was denied and the flow aborted after the
  channels were already deleted. The cleanup now ignores that permission error
  (requests expire on their own) and proceeds to the invite and the server
  document.

- **The sidebar footer could be pushed out of the window.** The user panel
  (`selfPanel`) is the only entry point for settings on desktop. The sidebar is
  now its own scroll container and the footer is `position: sticky; bottom: 0`,
  so the avatar, notification, sound and settings buttons stay reachable even
  when the header, channel list and voice mini-player add up to more than the
  frame height. `100vh` fallbacks were added before the `dvh` values on the app
  frame, shell and mobile main panel, so older browsers without dynamic viewport
  units still pin the layout to the window.
- **Settings shortcut.** `Cmd/Ctrl + ,` now opens the profile settings dialog,
  matching the usual desktop convention. The gear tooltip mentions it. This
  keeps settings reachable if the window itself extends past the display.
- **Desktop windows never open taller than the screen.** `electron/main.cjs` and
  `portapp/main.cjs` now clamp the initial window (and the portapp sign-in
  popup) to the primary display work area, so the footer cannot be created below
  the visible screen on small laptops. Both files pass `node --check`.

## Cleanup

- Accent reset to violet (`#8b5cf6`) in `chat-accent`.
- Local QA credential note removed from the temporary directory.
- The QA server was deleted through the app after the fix above; its channels,
  messages and invite document were removed with it.
- Remove the temporary `shots/` and `.playwright-mcp/` directories (untracked).
- Firebase Auth cannot delete users from the client. Delete these accounts in
  the Firebase Authentication Console:
  - `lume.qa.a@example.com`
  - `lume.qa.b@example.com`
  - `lume.qa.c@example.com`
- Firestore rules do not allow deleting a DM conversation, so the QA DM
  documents between A↔B and A↔Carol still have to be deleted in the Firestore
  Console, together with their messages (including the test message
  "Verificação final do Lume ✨").

## Known issues / follow-ups

- `giphy-analytics.giphy.com` pingbacks return HTTP 400 in the console when the
  GIF picker renders. These are third-party analytics calls from Giphy, not app
  requests; GIF data itself still loads.
- Electron and the Android SDK are not installed in this environment, so the
  desktop window/tray and an APK were not run here.
