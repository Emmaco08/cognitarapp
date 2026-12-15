# V11 Strict Visual & Motion Design Rules

Authoritative baseline: `mobile-design` @ `bbcbf8595603aba32a3cc50557bb7303659f7d46` (`design-reference/handoff/tokens.json`, `STRICT_DESIGN.md`).

## Semantic Monochrome Palette

| Token | Light | Dark |
| --- | --- | --- |
| `paper` | `#ffffff` | `#141414` |
| `ink` | `#121212` | `#f8f8f8` |
| `muted` | `#646464` | `#acacac` |
| `wash` | `#f5f5f5` | `#202020` |
| `rule` | `#e6e6e6` | `#343434` |
| `shade` | `#eaeaea` | `#333333` |
| `heroSurface` | `#141414` | `#212121` (with `1px #393939` border) |

- Pure monochrome aesthetic throughout. No purple/rainbow gradients, no unrequested colour pills.
- Reserve the CogniTara Luminary C + Wordmark strictly for launch. Inside the app, display the connected school's name/crest and user initials/avatar.
- Exclude all prototype demo chrome (desktop frame, role switcher, jump sidebar, demo passwords).

## Typography

- **Body:** `Plus Jakarta Sans`, weight `500`, size `14`, line-height `1.5`, tracking `-0.018em`.
- **Display:** `Plus Jakarta Sans`, weight `730`-`770`, tracking `-0.048em` to `-0.065em`.
- **Editorial Accent:** `Georgia` italic (iOS / Web) / system `serif` italic (Android), `1.12em`-`1.13em`, tracking `-0.055em`.
- **Numbers / Timers / Micro Labels:** `Geist Mono` (`tabular-nums`), micro uppercase `11px` tracking `+0.105em`, input `16px` (prevents iOS focus zoom).
- Bundle supplied `PlusJakartaSans-Variable.ttf` and `GeistMono-Variable.ttf` plus instantiated static TTF weights (`400, 500, 600, 700, 800`) and preserve both `*-OFL.txt` licences in `mobile/assets/fonts/`.

## Geometry & Spacing

- Reference viewport: `390 x 844` logical dp; responsive verification at `320 x 640` (inset `16dp`) and `430 x 932` (inset `22dp`).
- Primary / Secondary buttons: `minHeight: 54`, `borderRadius: 17` (`80` pill on auth gates).
- Text fields: `minHeight: 54`, `borderRadius: 15` (`17` on auth gates), `1px` `rule` border (`1.5px` `ink` when invalid or focused).
- Exam option tiles: `minHeight: 56`-`60`, `borderRadius: 16`-`19`, inverted `ink` bg + `paper` text when selected.
- Bottom sheet: `maxHeight: 90%`, `borderRadius: 29`-`30`, top grabber `40 x 4`, drag-to-dismiss + backdrop blur.
- Safe areas applied **once** at frame boundaries; bottom nav and action docks stay pinned outside `ScrollView`.

## Motion Timings (ms) & Reduced Motion

- Standard easing: `cubic-bezier(0.2, 0.85, 0.23, 1)`
- Page transition: `375ms`; login feedback enter: `310ms`; field shake: `340ms`; tour spotlight: `520ms`; tour text: `370ms`; Copilot headline interval: `6900ms` (`620ms` transition); large particle morph: `1180ms`; small particle morph: `435ms`.
- Stop decorative animations when screens blur or app backgrounds (`AppState !== 'active'`).
- When `AccessibilityInfo.isReduceMotionEnabled()` is true: render static visible endpoints immediately, disable shake/headline rotation/particle animation, never block interaction.
