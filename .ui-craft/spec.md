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
| Node unreachable (Advanced off) | The connection popover and Home error offer **Retry only**. No link to node settings in Wallet mode; users who need it turn on Advanced mode in Settings. |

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
| P1 | Account switcher sheet, connection popover (status + Retry) | "View all activity", stale indicator (amber text, after threshold) | Saved names and recent recipients, full address on expand, whole-units hint on focus |
| P2 | Node tab (Advanced only) | Full address, node status, technical details (moved to Advanced) | Raw details, node info (moved to Advanced) |

Moved out of Wallet mode: "Network hint" pill, "Unlocked" pills, vault card in the sidebar, node connection card, "Payment source" block, footer disclaimer (to Settings/About).

### Component inventory

| Region | Component | Contract ref |
|--------|-----------|--------------|
| header | Logo, account chip, connection status label, Lock | components.md → Nav bar |
| tabs | Top tabs (bottom bar on mobile) | components.md → Nav bar |
| account switcher | Sheet/popover listing accounts with balances, Add account, Import with private key | components.md → Menus |
| connection | Status label + popover (one line + Retry) | components.md → Menus |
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
| Connection dot | Color change only; subtle pulse while reconnecting | 150ms (pulse 1.2s) |
| Send → Review → Sent | Slide 8px + fade; Back reverses | 200ms enter, 150ms exit |
| Sent check mark | One draw-on stroke (only expressive moment) | 300ms |
| Switcher sheet / popovers | Fade + scale 95→100% from trigger | 150ms |

All motion is disabled or reduced to opacity under `prefers-reduced-motion`.

### Signature detail (proposed)

Deterministic generated avatar derived from each address, used on the account chip, Activity rows and Receive. It replaces the current "+" tile, which reads as "add account".

### Accent budget

About four teal placements above the fold: primary button, active tab, the balance, the connection dot. All other status is neutral text. No pills except the Pending badge.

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

- [ ] Wallet mode shows no node label, hash, "network hint" or trust prose; each trust disclosure appears once (connection popover) or inside Advanced.
- [ ] Advanced mode is off by default, toggled in Settings, and adds a Node tab only when on.
- [ ] Home first paint shows balance, Send/Receive, and recent activity without scrolling at 1280x800 and 375x812.
- [ ] Send shows To and Amount before any account or node information; Paste and Max present; errors inline with a specific fix.
- [ ] Review step shows To (short, expandable), Amount, Fee (optional), Total and an irreversible warning; Sent screen shows Pending and two actions.
- [ ] Send accepts an optional fee, rejects a fee larger than the balance, reduces change and Max by the fee, and records it in Activity details.
- [ ] No pills other than the Pending badge; the connection state is a readable status label, not a bare dot; "Unlocked" is not displayed.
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
