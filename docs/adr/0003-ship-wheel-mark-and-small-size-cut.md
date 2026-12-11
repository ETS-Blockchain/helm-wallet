# ADR 0003: Ship's-wheel mark on a navy tile, with a heavier cut below 32px

- Status: Accepted
- Date: 2026-12-10

## Context

The wallet's mark was a teal coin carrying the Helm currency ɛ, in
`public/logo.svg`, `public/logo-tile.svg`, `public/favicon.svg` and the
`HelmMark` component. It encoded the currency, but at small sizes it read as
an "e" or an "H", and it had nothing to do with the wallet's name.

A replacement was designed as an eight-spoke ship's wheel on a navy tile
(`#0B1F3A`) with an ice mark (`#E8F4FF`). Its geometry is exact at 48px and
above. At 16px and 24px its 6-unit strokes fall below one pixel and the
spokes, ring and knobs collapse into an asterisk.

## Decision

- The mark is the eight-spoke ship's wheel. The tile is navy with an ice mark
  and a 36-unit corner radius on a 160-unit box. Both use the designed
  geometry unchanged: at 512px the master rasterises pixel-identical to the
  reference.
- At 32 CSS px and below the mark uses a heavier cut: ring radius 27 with
  10-unit strokes, 8.5-unit knobs, 13-unit hub. The cut keeps all eight
  spokes.
- `public/favicon.svg` carries the tile with the cut and is the SVG icon
  linked from `index.html`. `public/logo-tile.svg` and `public/logo.svg`
  carry the master. `scripts/generate-icons.mjs` rasterises both PNG icons
  from those SVGs.
- `HelmMark` draws the same mark in `currentColor` and switches geometry at
  `size <= 32`.
- The app's accent and `theme-color` stay teal. The mark is navy and ice; the
  interface is not.
- The shipped icons carry no provenance metadata. The reference SVG's C2PA
  manifest is not redistributed.
- The onboarding panel's vault-dial watermark loses its eight spokes, so it
  does not read as a second copy of the mark.

## Considered options

- **Four spokes below 32px.** Rejected after rendering true-pixel rasters:
  with a ring it reads as a crosshair, rotated 45° as a close glyph, and
  without a ring as a plus. The app already ships scan and QR icons that a
  ringed crosshair resembles.
- **One geometry at every size.** Rejected: the master is unreadable at 16px.
- **A hairline border on the tile in dark schemes.** Rejected: the tile has
  no edge against dark browser chrome, and the mark stays readable without
  one.
- **Moving the accent to navy.** Rejected for now: no palette token changes,
  so the mark and the interface stay separate colours.
- **Reusing the Helm protocol's own mark.** Rejected: the wallet is a client
  of the protocol, not the protocol.
- **A wordmark lockup asset.** Rejected: the wordmark is live text in the
  header.

## Consequences

- The mark no longer encodes the currency ɛ. ɛ stays the display unit in
  amounts (`src/lib/helm/units.ts`).
- A ship's wheel is a common object: helm.sh, the Kubernetes package manager,
  uses one too. The wallet's mark is its own and does not reuse the Helm
  protocol's mark.
- The tile has no edge on dark browser chrome or a dark home screen.
- `theme-color` still advertises teal while the icon is navy.
- The cut and the master are separate geometry in both the SVG files and
  `HelmMark`. Nothing generates one from the other, so the numbers have to
  change together.
