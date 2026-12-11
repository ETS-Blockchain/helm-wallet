# Composition Spec

## Surface: Shell, Home & Send

Shaped 2026-12-03 from a critique of the current UI. Direction: a basic user who wants to send ɛ should not be shown node-operator information. Node features stay, behind an Advanced mode.

### Decisions (confirmed)

| Question | Decision |
|----------|----------|
| Scope of this pass | Shell, Home, Send, Activity and Settings. Receive and Accounts follow the same patterns. |
| Advanced / Node access | "Advanced mode" toggle in Settings, off by default. When on, a "Node" tab appears. |
| Layout shell | Narrow centered column (about 480-560px) with top tabs. Bottom tab bar on mobile. Advanced uses full width. |
| Send success | In-place "Payment sent" screen with a Pending status. |
| Fee | Optional per-payment fee in the selected base unit. It is deducted from change, shown in Review as Fee and Total, and recorded with the activity entry. Empty means zero. |
| Primary user | First-timer who wants to send. |
| Primary action | Send ɛ to an address. |
| Unit | 1 helm = 1 ɛ. The smallest unit is a micro-helm (0.000001 ɛ). The node's integer is a micro-helm count, so 1,235,789 from the node is shown as 1.235789 ɛ in helm, or 1,235,789 µɛ in micro-helm. |
| Unit choice | Settings → Base unit chooses Helm or Micro-helm for balances, activity and Send entry. The choice is stored on this device. Micro-helm is a whole-number unit; helm accepts decimals. |
| Unit label | Helm amounts use "ɛ"; micro-helm amounts use "µɛ". The words "units" and "HELM" are not used in amount labels. |
| Decimals | In helm, up to 6 decimal places are shown and accepted on Send. Fee stays 0. Display trims trailing zeros but keeps at least 2 decimals (1.50 ɛ, 1.235789 ɛ). Micro-helm accepts whole numbers only. |
| Accent and fonts | Left to the designer. Default: keep the existing teal as the single accent and the existing sans; revisit at build time after reading the project's tokens. |
| Refresh | Auto-refresh balance every 1 minute while the tab is visible. |
| Recipient helpers | In scope: QR scan on the To field, and saved recipient names (local only). |
| Camera | Enabled for the app's own origin: Permissions-Policy is `camera=(self)` (changed in `server/index.ts`). Microphone, geolocation and payment stay blocked. The CSP is unchanged, so the QR decoder must be bundled or use the browser's BarcodeDetector. |
| Draft on auto-lock | Cleared. A half-filled Send form is discarded when the wallet locks. |
| Node unreachable (Advanced off) | The header refresh control switches to a broken-link glyph and the Home error offer **Retry only**. No link to node settings in Wallet mode; users who need it turn on Advanced mode in Settings. |

### Composition

**Recipe:** none matches (wallet app shell, not dashboard/landing/auth). Custom composition; closest reference is `recipe-dashboard.md` for the shell only.
**Why:** The current UI shows node labels, hashes and trust prose on every screen. Wallet mode shows only what changes a user decision (stale balance, unreachable node, pending payment).

### Layout skeleton

Desktop: shell and Home
┌───────────────────────────────────────────────────────────┐
│ [logo]  [Acct chip ▾]                 ● [⚙] [Lock]        │
├───────────────────────────────────────────────────────────┤
│          ┌─ Home ─ Send ─ Receive ─ Activity ─┐           │
│          └────────────────────────────────────┘           │
│          ┌────────────────────────────────────┐           │
│          │ [backup nudge, dismissible]        │           │
│          │           1.235789  ɛ              │           │
│          │         Updated 2 min ago  ↻       │           │
│          │        (↗ Send)    (↙ Receive)     │           │
│          │ Recent activity          View all  │           │
│          │ ↗ cb93…a969          −1.223444    │           │
│          │   Dec 2 · Pending                  │           │
│          │ ↗ cb93…a969             −0.00001 │           │
│          └────────────────────────────────────┘           │
└───────────────────────────────────────────────────────────┘
(Advanced on: a "Node" tab appears after a divider; that page uses full width.)

Desktop: Send → Review → Sent
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│ [Acct chip]     │    │ ‹ Back          │    │       ✓         │
│ To              │    │ You send        │    │  Payment sent   │
│ [ address ][⎘]  │    │    5.00 ɛ   │    │  5.00 → cb93…  │
│ Recent: (a)(b)  │    │ To   cb93…a969  │    │  ● Pending      │
│ Amount          │    │ Fee  0          │    │ [View activity] │
│ [   0   ][Max]  │    │ Total 5.00      │    │ [Send another]  │
│ Available 1.2M  │    │ Irreversible.   │    └─────────────────┘
│ [ Review ]      │    │ [ Send ]        │
│ 🔒 Signed here  │    │ 🔒 Signed here  │
└─────────────────┘    └─────────────────┘

Mobile
┌──────────────────┐   ┌──────────────────┐
│ [logo] ● [⚙][🔒] │   │ ‹ Send           │
│ [Acct chip ▾]    │   │ To               │
│                  │   │ [address] [paste]│
│   1.235789 ɛ     │   │ Amount           │
│   Updated 2 min ↻│   │ [ 0 ]      [Max] │
│ (↗Send)(↙Receive)│   │ Available 1.2M   │
│ Recent activity  │   │ [   Review   ]   │
│ ↗ cb93…  −1.2M   │   │ 🔒 Signed here   │
├──────────────────┤   └──────────────────┘
│ Home Send Recv Act│
└──────────────────┘

### Content inventory

| Priority | Shell | Home | Send |
|----------|-------|------|------|
| P0 | Logo, tabs (Home/Send/Receive/Activity/Settings), account chip, connection status, Lock | Balance + ticker, "Updated" age + refresh, Send/Receive actions, short address + copy, 3-5 recent activity rows, backup nudge (only while unsaved) | To (Paste, Scan), Amount (Available, Max), Review, review step (To, Amount, Fee, Total, Send), "Signed on this device" line |
| P1 | Account switcher sheet | "View all activity", stale indicator (amber text, after threshold) | Saved names and recent recipients, full address on expand, whole-units hint on focus |
| P2 | Node tab (Advanced only) | Full address, node status, technical details (moved to Advanced) | Raw details, node info (moved to Advanced) |

Moved out of Wallet mode: "Network hint" pill, "Unlocked" pills, vault card in the sidebar, node connection card, "Payment source" block, footer disclaimer (to Settings/About).

### Component inventory

| Region | Component | Contract ref |
|--------|-----------|--------------|
| header | Logo, account chip, refresh control (also carries connection state), Lock | components.md → Nav bar |
| tabs | Top tabs (bottom bar on mobile) | components.md → Nav bar |
| account switcher | Sheet/popover listing accounts with balances, Add account, Import with private key | components.md → Menus |
| Home | Balance, two action buttons, activity list, dismissible banner | components.md → Buttons, Content cards |
| Send | Address input with Paste/Scan, amount input with Max, Review/Send buttons | forms.md |
| Send success | In-place confirmation with two actions | components.md → Buttons |
| Activity row | Direction icon, short address, amount, time, Pending badge; opens a transaction-detail dialog with status, dates, fee/total, full address and hash | components.md → Content cards |

### State lattice

| State | Home | Send |
|-------|------|------|
| idle | Required: balance and activity | Required: empty form |
| loading | Required: skeletons mirror balance and rows, 200ms delay | Required: skeleton for available balance only |
| empty | Required: first-run "Receive your first ɛ" prompt | N/A |
| error | Required: node unreachable = amber dot, last known balance as amber text, Retry only (no node-settings link in Wallet mode) | Required: invalid address, amount over balance, non-whole units; inline on blur with a specific fix; node rejection shows a reason and Retry |
| partial | Required: balance loaded, activity failed = "Activity unavailable, retry" row | Optional: only if recent recipients fail to load |
| conflict | N/A | Optional: balance changed in another tab; re-check on Review and warn |
| offline | Required: cached balance with its age | Required: disable Review/Send with a stated reason; never queue a payment silently |
| success | N/A | Required: in-place "Payment sent" with Pending status |
| locked | Required: auto-lock after 15 minutes (existing behavior) | Required: draft is cleared on lock; after unlock the form is empty |

See state-design.md for contracts.

### Typography hierarchy plan

| Role | Size / weight | Notes |
|------|---------------|-------|
| Balance | 48/56, semibold | tabular-nums, tracking -0.02em |
| Unit label | 20, regular, muted | "ɛ" beside the balance |
| Send amount input | 32, medium | tabular-nums; "ɛ" suffix; decimal point accepted |
| Tab labels / H1 | 15, medium | active tab is the page title; keep a visually hidden h1 |
| Body | 14/20 | |
| Secondary | 13, muted | no text under 12px anywhere |
| Labels | 12, sentence case | at most one uppercase label per screen |
| Monospace | 13 | only full addresses and hashes, on demand; short addresses use body font |

### Motion shape (MOTION_INTENSITY 5)

| Element | Motion | Duration |
|---------|--------|----------|
| Home first paint | Balance fades in, rows stagger (max 5) | 200ms + 30ms stagger |
| Balance refresh | Auto every 1 minute; quiet crossfade only if the value changed, no counting | 150ms |
| Header refresh | Spins while the view's refresh runs; swaps glyph only when the connection breaks | 150ms |
| Send → Review → Sent | Slide 8px + fade; Back reverses | 200ms enter, 150ms exit |
| Sent check mark | One draw-on stroke (only expressive moment) | 300ms |
| Switcher sheet / popovers | Fade + scale 95→100% from trigger | 150ms |

All motion is disabled or reduced to opacity under `prefers-reduced-motion`.

### Signature detail (proposed)

Deterministic generated avatar derived from each address, used on the account chip, Activity rows and Receive. It replaces the current "+" tile, which reads as "add account".

### Accent budget

About three teal placements above the fold: primary button, active tab, the balance. All other status is neutral text, except the header refresh control, which turns amber only when the connection fails. No pills except the Pending badge.

### Open questions (unresolved, answer before build)

1. Stale threshold: refresh is every 1 minute. Proposal: mark stale (amber text) after 3 missed refreshes, about 3 minutes.
2. Max: fee is 0, so Max = full balance. Always correct?
3. Minimum supported width (proposal: 360px) and whether the mobile bottom tab bar is wanted.
4. Stack: CSS only or Motion/GSAP (proposal: CSS only).
5. Data source: real node API or mocked states first?
6. Accessibility beyond baseline, e.g. screen-reader announcement for pending → confirmed.
7. Saved names storage: inside the encrypted vault (recommended, so names are not readable from browser storage and are erased with the vault) or in plain local storage?

Resolved 2026-12-03: refresh interval (1 minute); accent and fonts (designer's call, default keep teal and current sans); unit (node integer is micro-helm, 1 helm = 1 ɛ, label "ɛ", up to 6 decimals); QR scan and saved names in scope; draft cleared on lock; node-unreachable popover offers Retry only; camera enabled for the app origin.


### Acceptance bar

All items must be green before build reports done.

- [ ] Wallet mode shows no node label, hash, "network hint" or trust prose; each trust disclosure appears once, on the header refresh control or inside Advanced.
- [ ] Advanced mode is off by default, toggled in Settings, and adds a Node tab only when on.
- [ ] Home first paint shows balance, Send/Receive, and recent activity without scrolling at 1280x800 and 375x812.
- [ ] Send shows To and Amount before any account or node information; Paste and Max present; errors inline with a specific fix.
- [ ] Review step shows To (short, expandable), Amount, Fee (optional), Total and an irreversible warning; Sent screen shows Pending and two actions.
- [ ] Send accepts an optional fee, rejects a fee larger than the balance, reduces change and Max by the fee, and records it in Activity details.
- [ ] No pills other than the Pending badge; the connection state lives on the header refresh control rather than a separate status label; "Unlocked" is not displayed.
- [ ] Settings appears in the primary tabs on desktop and mobile; no separate gear control remains in the header; Settings uses the same content column as Home and Send.
- [ ] Balance at 48px+ with tabular-nums, shown in the selected unit; no text under 12px; at most one uppercase label per screen.
- [ ] Content column 480-560px on Home, Send, Activity and Settings; Advanced uses full width.
- [ ] Every state in the lattice is designed, including offline Send being disabled with a reason.
- [ ] Teal limited to about 4 placements above the fold.
- [ ] Keyboard-operable end to end with visible focus; Pending→Confirmed announced to screen readers; `prefers-reduced-motion` honored.
- [ ] Amounts use the selected unit consistently on Home, Send, Review, Sent, Activity and account menus. Helm shows ɛ with up to 6 decimals (trailing zeros trimmed, minimum 2); micro-helm shows grouped whole µɛ.
- [ ] Base unit is selectable in Settings and persists per device. Send accepts up to 6 decimals in helm; a 7th decimal, a negative, or zero shows a specific inline error. Micro-helm rejects decimals with a specific fix. Parsing and Max use integer math on micro-helm, never floating point. Max fills the exact balance in the selected unit.
- [ ] The "ɛ" and "µɛ" glyphs render in the chosen font at every size used (48, 32, 20, 14); if the font lacks them, the fallback is visually matched. Screen readers announce amounts with the selected unit name ("helm" or "micro-helm"), not "epsilon".
- [ ] Copy no longer says "units", "whole units" or "decimals are unsupported".
- [ ] Activity shows both sent payments and incoming funds; received entries show a first-seen time and remain listed after being spent.
- [ ] Selecting an Activity row (on Home or Activity) opens full transaction details instead of only switching to the Activity tab.
- [ ] To field has Paste, Scan and saved names: typing a saved name or picking a recent recipient fills the full address; Review shows the name with the short address.
- [ ] Scan opens only on user action, shows a permission-denied state with a manual-entry fallback, and works on a valid address QR; an invalid QR shows a specific error.
- [ ] Save-name prompt appears after a successful send to an unsaved address ("Save this recipient?"); names can be renamed and removed; names are erased with the wallet.
- [ ] The camera stream stops when the scan dialog closes, on navigation, and on lock; no stream survives any of them.
- [ ] Locking clears the Send draft (To, Amount, Review step); nothing from it remains in the DOM or storage after unlock.
- [ ] Node-unreachable popover and Home error show a Retry action only, with plain wording and no node jargon.
- [ ] Dates in local time, relative with exact time on hover.

---

## Surface: Send (simplified)

Shaped 2026-12-09. Applies to the Send entry, Review and Sent states. Supersedes the Send rows of "Surface: Shell, Home & Send" where they conflict; the shell, Home and Activity sections there still stand.

Direction: a first-time, mobile-first sender should see exactly two decisions — who, and how much. Everything else is one click away or gone.

### Composition

**Recipe:** none matches (wallet transfer form, not dashboard/landing/auth). Custom composition; shell reference only is `recipe-dashboard.md`.

**Why:** The existing page front-loads optional and operator-facing detail (fee, helper prose, advanced block, recipient chips). Mobile-first authoring at 360–390px forces the cut: To, Amount, Review. Fee, saved recipients and technical detail move behind a disclosure, a trigger, or out of Wallet mode.

**Signature bet:** the receipt line — hairline-ruled label/value rows (with `tabular-nums`) instead of nested cards, on Review and Sent. The amount is the only visual anchor on the surface.

**Deltas from the earlier section (deprecated choices):**

- ~~Fee field visible by default~~ — deprecated 2026-12-09, moved behind an "Add a fee (optional)" disclosure under the CTA. Review still shows Fee and Total.
- ~~Saved names + recent recipients as a visible row~~ — deprecated 2026-12-09, collapsed into one "Saved" trigger under the To field.
- ~~Helper text under To ("A 64-character address…")~~ — deprecated 2026-12-09, removed; format guidance appears only inside an error's fix text.
- ~~Advanced details disclosure on Send~~ — deprecated 2026-12-09, removed from this surface; technical detail lives in Advanced mode only.
- Primary user is now first-timer, **mobile-first**; desktop is the adaptation.

### Layout skeleton

Desktop (≥ 1024px) — shell unchanged, one 520px column

```
┌──────────────────────────────────────────────────────────────┐
│ [logo]  [ Account ▾ ]                  ● Connected   [ Lock ]│
├──────────────────────────────────────────────────────────────┤
│        Home    Send    Receive    Activity    Settings       │
├──────────────────────────────────────────────────────────────┤
│              ┌────────────────────────────────┐              │
│              │ Send ɛ                         │              │
│              │ ┌ notice (only if any) ──────┐  │              │
│              │ └────────────────────────────┘  │              │
│              │ To                              │              │
│              │ ┌────────────────────────────┐  │              │
│              │ │ address or saved name      │  │              │
│              │ └────────────────────────────┘  │              │
│              │ [Paste]  [Scan]  [Saved]        │              │
│              │ ┌ error (only on error) ─────┐  │              │
│              │ └────────────────────────────┘  │              │
│              │ Amount                     [Max]│              │
│              │ ┌────────────────────────────┐  │              │
│              │ │ 0.00                    ɛ  │  │              │
│              │ └────────────────────────────┘  │              │
│              │ Available 16.55 ɛ               │              │
│              │                                 │              │
│              │ ┌────────────────────────────┐  │              │
│              │ │           Review           │  │              │
│              │ └────────────────────────────┘  │              │
│              │ 🔒 Signed on this device        │              │
│              │ ▸ Add a fee (optional)          │              │
│              └────────────────────────────────┘              │
└──────────────────────────────────────────────────────────────┘
```

Mobile (360–430px) — same order, bottom tab bar (pending open question 1)

```
┌────────────────────────┐
│ [logo] [Acct ▾]  [🔒]  │
├────────────────────────┤
│ Send ɛ                 │
│ ┌ notice (if any) ───┐ │
│ └────────────────────┘ │
│ To                     │
│ ┌────────────────────┐ │
│ │ address…           │ │
│ └────────────────────┘ │
│ [Paste] [Scan] [Saved] │
│ ┌ error (if any) ────┐ │
│ └────────────────────┘ │
│ Amount          [Max]  │
│ ┌────────────────────┐ │
│ │ 0.00            ɛ  │ │
│ └────────────────────┘ │
│ Available 16.55 ɛ      │
│                        │
│ ┌────────────────────┐ │
│ │       Review       │ │
│ └────────────────────┘ │
│ 🔒 Signed on this      │
│    device              │
│ ▸ Add a fee (optional) │
├────────────────────────┤
│ Home  Send  Rcv  Act   │
└────────────────────────┘
```

Review (same column at both sizes) — receipt rows, no cards

```
┌────────────────────────────────┐
│ ‹ Back                         │
│ Review                         │
│                                │
│ You send            5.00 ɛ     │
│ ─────────────────────────────  │
│ To                  test       │
│                     cb93…a969  │
│ Fee                 0          │
│ Total               5.00 ɛ     │
│                                │
│ Payments can't be undone.      │
│ ┌────────────────────────────┐ │
│ │            Send            │ │
│ └────────────────────────────┘ │
│ 🔒 Signed on this device       │
└────────────────────────────────┘
```

Sent (replaces the column in place)

```
┌────────────────────────────────┐
│              ✓                 │
│        Payment sent            │
│     5.00 ɛ → cb93…a969         │
│     ● Pending                  │
│ Save this recipient?  [Save]   │
│ ┌────────────────────────────┐ │
│ │       View activity        │ │
│ └────────────────────────────┘ │
│        Send another            │
└────────────────────────────────┘
```

### Content inventory

| Priority | Send entry | Review | Sent |
|----------|------------|--------|------|
| P0 | Title "Send ɛ"; To input; Paste; Scan; Saved trigger; Amount + Max; Available caption; Review; "Signed on this device"; reserved error slot | Amount sent; recipient name + short address; Fee; Total; irreversibility line; Send; Back | Check + "Payment sent"; amount → short address; Pending status; View activity; Send another |
| P1 | Fee disclosure + fee input + suggested fee; saved names/recents (popover); contextual notice (offline/stale/conflict); full address on demand | Full address on expand | "Save this recipient?" when unsaved |
| P2 | Address-format explanation (only inside error fix text); advanced/node detail (removed from surface) | Raw payload details | Full hash and timestamp |

Source account is shown by the header chip only; it is not duplicated in the form. No node label, hash, profile URL or trust prose appears on this surface in any state.

### Component inventory

| Region | Component | Contract ref |
|--------|-----------|--------------|
| shell header | Logo, account chip (labelled "From" here), connection status, Lock | components.md → Nav bar |
| navigation | Top tabs (desktop), bottom tab bar (mobile, pending Q1) | components.md → Nav bar |
| To | Labelled input + Paste/Scan/Saved actions; saved-names popover (list, rename, remove, empty state) | forms.md; components.md → Menus |
| Amount | Quantity input with muted unit suffix, Max action, Available caption | forms.md |
| Fee | Disclosure → input + Apply suggested fee | forms.md |
| Notice | Offline / stale balance / balance-changed banner | state-design.md → Offline, Conflict |
| Primary action | Review (entry), Send (review), View activity (sent) | components.md → Buttons |
| Review | Receipt rows, irreversibility line, Back | components.md → Buttons |
| Sent | Confirmation mark, Pending status, save-recipient prompt | components.md → Content cards |
| Error | Inline field error: icon + cause + fix, `aria-invalid` + `aria-describedby` | forms.md; accessibility.md |

### State lattice

| State | Verdict | Notes |
|-------|---------|-------|
| idle | Required | Empty form; focus order To → Amount → Review; available balance shown. |
| loading | Required | Balance caption skeleton matching its line height, after 200ms; fields stay usable; Review resolves with balance. Send keeps its label with an inline spinner. |
| empty | Required | No account: "Add an account to send ɛ" + CTA. Saved popover: "No saved names yet" + how names are saved. The blank form itself is idle, not empty. |
| error | Required | Inline on blur after first entry and on Review: invalid address with format fix; zero/negative/7th decimal; amount > available; fee > available; node rejection with reason + Retry. Broadcast rejection keeps the form content. |
| partial | Optional — recipient store can degrade | Recent recipients fail: popover still lists saved names plus one-line "Recent recipients unavailable · Retry". A failed save-recipient prompt never blocks View activity. |
| conflict | Required | Balance changed in another tab: notice in slot, re-check on Review, block Send until the new balance is acknowledged. |
| offline | Required | Review/Send disabled with a visible reason; never queue a payment. |
| success | Required | In place: Pending, amount → short address, View activity + Send another. Pending → Confirmed announced politely. |
| submitting | Required | Persist `submitting` before exactly one broadcast; label "Sending…" preserved; ambiguous outcome → status-unknown with Activity link, never auto-retry. |
| locked | Required | Draft cleared, including the Review step; nothing remains in DOM or storage; unlock lands on an empty form with focus on To. |
| stale balance | Required | Available caption turns amber with age and Refresh; Send stays possible with confirmation; conflict re-check before signing. |

See `state-design.md` for contracts (200ms skeleton delay, 5s upper bound, cause + fix errors, no silent queuing).

### Typography hierarchy

| Role | Mobile | Desktop | Weight / notes |
|------|--------|---------|----------------|
| Surface title | 24/32 | 24/32 | semibold, tracking −0.02em |
| Field label | 13 | 13 | medium, sentence case, no uppercase |
| Address input | 16 | 15 | regular; 16px on mobile prevents iOS zoom |
| Amount input | 32/40 | 36/44 | medium, `tabular-nums`; unit suffix muted at 16 |
| Balance caption | 13 | 13 | regular, muted; amber when stale |
| Error text | 13/18 | 13/18 | regular, danger + icon, never color alone |
| Primary button | 15 | 15 | semibold |
| Reassurance line | 13 | 13 | muted, 12px icon |
| Review amount | 36/44 | 40/48 | semibold, `tabular-nums` |
| Review label / value | 14 / 16 | 14 / 16 | labels muted, values `tabular-nums` |
| Rules | 1px `--color-line` | 1px | separates Total only; no card border |

Minimum rendered size 12px; sentence case throughout; zero uppercase labels on this surface.

### Motion shape (MOTION_INTENSITY 5)

| Element | Motion | Duration |
|---------|--------|----------|
| Form first paint | None (high-frequency surface) | — |
| Error slot | Fade + 4px rise, height reserved so Review never jumps | 120ms |
| Notice slot | Fade + height reveal | 150ms |
| Balance skeleton | 200ms fade-in, then a 1.4s shimmer while loading | 200ms / 1.4s |
| Fee disclosure | Height + opacity, chevron rotates | 200ms in / 150ms out |
| Saved popover | Fade + scale 98→100 from trigger | 150ms |
| Send → Review | 8px slide + fade; Back reverses | 200ms in / 150ms out |
| Review → Sent | Same slide; check mark draws once | 200ms + 300ms draw |
| Submitting | Spinner inside the button, label preserved | ≤ 5s, then timeout copy |
| Pending → Confirmed | Dot color + text swap | 150ms |
| Reduced motion | All of the above opacity-only or instant | — |

### Open questions (unresolved, answer before build)

1. Mobile navigation: bottom tab bar (proposal) or top tabs? Default: bottom bar.
2. Source account: header chip labelled "From" only (default) or a compact "From: Account" line above To?
3. Saved names storage: vault-encrypted (default, erased with the wallet) or plain local storage?
4. Fee disclosure position: under the CTA (default) or a "Fee (optional)" row under Amount?
5. Validation timing: blur after first entry + Review (default) or Review-only?
6. Minimum width 360px and baseline a11y (visible focus, `aria-invalid` + `aria-describedby`, polite live region for Pending → Confirmed, 44px targets, reduced motion) — confirm.
7. Accent, type, stack, data: existing teal `#0f766e`, system sans, CSS-only transitions, real gateway/node API with mocked fixtures for the states above (default; no new dependencies).

Defaults applied for the 2026-12-09 build: 1 bottom tab bar; 2 header chip only; 3 saved names stay vault-encrypted; 4 fee under the CTA; 5 blur after first entry plus Review; 6 360px floor and baseline a11y confirmed; 7 existing tokens and CSS-only motion.

### Acceptance bar

All items must be green before build reports done.

- [ ] At 375×667 the entry state shows To, its actions, Amount with Available, and Review without scrolling; only the primary button uses the accent fill.
- [ ] First paint shows exactly two fields (To, Amount). Fee, saved recipients and any technical detail are one click away or absent.
- [ ] No helper prose is visible at idle; address-format guidance appears only inside an error's fix text.
- [ ] Fee is collapsed by default, defaults to zero, opens with height/opacity motion, and Review shows Fee plus Total; a fee larger than the balance is rejected inline and deducted from change and Max.
- [ ] "Saved" opens saved names and recent recipients; choosing a name fills the full address; Review shows the name with the short address; names can be renamed and removed; the popover has an empty state.
- [ ] No node label, hash, profile URL, "network hint" or trust prose appears on this surface in any state.
- [ ] Review uses receipt rows (hairline rules, `tabular-nums`), shows To/Amount/Fee/Total and the irreversibility line, and Back returns the untouched form.
- [ ] Exactly one primary action per state: Review → Send → View activity.
- [ ] Sent is in place, shows Pending with amount → short address, and offers View activity and Send another; the save-recipient prompt appears only for an unsaved address.
- [ ] Errors are inline at the field with cause + fix, `aria-invalid` and `aria-describedby`, and focus moves to the first invalid field on Review.
- [ ] Offline disables Review/Send with a visible reason and queues nothing; conflict re-checks the balance before signing.
- [ ] `submitting` is persisted before exactly one broadcast, the label stays "Sending…" with an inline spinner, and an ambiguous outcome shows status unknown with no automatic retry.
- [ ] Locking clears the draft including the Review step; nothing remains in DOM or storage; unlock lands on an empty form focused on To.
- [ ] A stale balance is amber text with age and Refresh, not a pill; Pending is a dot + text and the only status marker.
- [ ] All touch targets ≥ 44px, visible focus everywhere, no text under 12px, amounts use `tabular-nums`, and `prefers-reduced-motion` collapses every listed motion.
- [ ] Only the motions listed in Motion shape are implemented; no form entrance animation.

### Revision 2026-12-09 — always-visible fee slider

Supersedes the fee-disclosure rows above. The fee is part of the payment decision, so it is never collapsed.

- The fee appears between Amount and Review on every entry state. There is no disclosure and no fee text field.
- The control is a range slider over the node's rate stops: No fee, Min, Median, Suggested, Max. Duplicate rates collapse to one stop; a zero rate is always labelled "No fee".
- A flat or zero node signal never disables the slider. When the node's highest rate is at or below the suggested rate, the wallet adds a `Max` stop at the next rate above it (1 per vB when every rate is zero), so the user can always raise as well as lower the fee.
- The suggested rate is selected automatically once the recipient and amount are valid. The user can lower or raise the fee across the available stops.
- The absolute fee for the selected stop is shown beside the slider, in the selected base unit with up to six decimals. Its small unit is lifted off the text baseline so it optically centers on the value instead of reading as a subscript.
- The rate and absolute fee are announced together through `aria-valuetext`; the slider is 44px high and keyboard operable with arrow keys, Home, and End.
- Review is disabled while the suggestion is being fetched. A failed suggestion shows its reason and a Retry action; the user may still send with no fee.
- The review shows the selected Fee and the resulting Total. Changing the amount or recipient resets the fee to the newly suggested rate.
- The old “exactly two fields” and “fee collapsed by default” acceptance items are superseded by this revision. To and Amount remain the only text inputs; Fee is a slider.
- Motion: no disclosure reveal. The slider thumb and absolute fee update immediately; the loading label uses the existing status text, not a new animation.

