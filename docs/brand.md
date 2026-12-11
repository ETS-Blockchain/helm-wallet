# Brand

The Helm Wallet mark, the tile it sits on, and the rules for using them.
Protocol vocabulary is in [glossary.md](./glossary.md). The reasoning behind
these choices is in
[ADR 0003](./adr/0003-ship-wheel-mark-and-small-size-cut.md).

<img src="../public/logo-tile.svg" width="96" height="96" alt="The Helm Wallet tile" />

## Language

**Mark**:
The eight-spoke ship's wheel on its own, with no tile around it.
_Avoid_: logo (it covers all three of these), symbol, glyph

**Tile**:
The **mark** on a navy rounded square. This is the app icon.
_Avoid_: logo, badge, plate

**Wordmark**:
"Helm Wallet" as text. The app renders it as live text; there is no wordmark
asset.
_Avoid_: logotype, lockup

## Colour

| Role | Value |
|---|---|
| Tile | `#0B1F3A` |
| Mark on the tile | `#E8F4FF` |
| Mark with no tile, light scheme | `#0B1F3A` |
| Mark with no tile, dark scheme | `#E8F4FF` |

The interface keeps its teal accent (`#0f766e` light, `#5eead4` dark) and
`index.html` keeps `theme-color: #0f766e`. The mark is navy and ice; the
interface is not.

## Geometry

Both cuts are drawn in the tile's 160-unit box, centred on (80, 80).

| | Master | Cut |
|---|---|---|
| Used at | above 32 CSS px | 32 CSS px and below |
| Ring radius / stroke | 25 / 6 | 27 / 10 |
| Spoke length / stroke | 44 / 6 | 44 / 10 |
| Knob distance / radius | 47 / 6.5 | 47 / 8.5 |
| Hub radius | 9 | 13 |
| Scale inside the tile | 1.15 | 1 |

The master is the designed geometry, unchanged: at 512px it rasterises
pixel-identical to the reference it came from. The cut keeps all eight spokes
and only thickens them, because below 32px the master's strokes fall under one
pixel and the wheel collapses into an asterisk.

## Files

| File | Carries | Used for |
|---|---|---|
| `public/logo-tile.svg` | tile + master | README, and any use above 32px |
| `public/logo.svg` | master, no tile | external use above 32px; follows `prefers-color-scheme` |
| `public/favicon.svg` | tile + cut | the browser tab; linked from `index.html` |
| `public/favicon-32.png` | tile + cut, 32×32 | PNG favicon fallback |
| `public/apple-touch-icon.png` | full-bleed tile + master, 180×180 | iOS home screen |
| `HelmMark` in `src/app/icons.tsx` | cut at `size <= 32`, master above | header, loading screen, onboarding plate |

## Rules

- Use the cut at 32 CSS px and below, and the master above it. `HelmMark`
  switches at `size <= 32`. The master is verified at 48px and above; do not
  hand-scale it into a small icon.
- The navy tile is the only tile. Do not put the mark on a light tile.
- Do not add a border or an outline to the tile in any scheme. It has no edge
  against dark browser chrome, and that is accepted.
- `apple-touch-icon.png` stays full bleed with no corner radius: iOS applies
  its own mask.
- Do not ship provenance metadata in an icon. The reference SVG carried a C2PA
  manifest; the shipped files carry none.
- Do not create a wordmark asset.
- The geometry numbers exist twice, in `public/*.svg` and in `HelmMark`.
  Nothing generates one from the other, so change them together.
- After changing an icon SVG, run `npm run icons` so the PNGs match it.

## Known limits

- `public/logo.svg` follows the reader's colour scheme, so it cannot follow
  the app's explicit Light or Dark override. Inside the app the mark is
  `HelmMark`, which takes `currentColor` from the surface it sits on.
- The tile has no edge against dark browser chrome or a dark home screen. The
  mark itself stays readable.
- `theme-color` still advertises teal while the icon is navy.
