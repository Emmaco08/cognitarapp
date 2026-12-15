# Shared · screen interactions and motion

[Motion rules](../../appmotion.md) · [Screen index](../index.md) · [Ordered tracks](shared.json) · [Playback samples](../transitions.md)

Each example records one entry. Use the actual navigation intent for push, return, tab, sheet, or local update. All rows run from a common time origin. `i` begins at 0 in each group, `:#` groups numbered actions and ↻ means continuous. A negative delay starts partway through a cycle. Counts depend on the fixture. Reference paths are in the role JSON. Use the effect links for exact values and curves. The handler links below are candidate source lines. Resolve active guards from [the dispatcher](../../design-reference/actions.js#L62).

## shared-intro

**Your exams, anywhere.** · [Light](../../design-reference/handoff/measured/light-390/shared-intro.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-intro.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-intro.json)

First open. Assemble the launch mark and morph into the orbiting globe in one canvas. Keep controls hidden until the opening release. Continue or swipe advances within the same screen. Skip carries the artwork to School.

Cold start. The particle clock and release of the paused text are in appmotion.md.

Procedural layer · `universe`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `go` → [school](shared.md#shared-school) (root with bridge)

**Control handlers** · `slide` [actions.js:80](../../design-reference/actions.js#L80) · `theme` [actions.js:79](../../design-reference/actions.js#L79) · `advance` [actions.js:81](../../design-reference/actions.js#L81)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span › strong` | [M001 · set-type](../effects.md#m001) | 0 | 1 | 830 |
| `span › em` | [M001 · set-type](../effects.md#m001) | 105 | 1 | 830 |
| `div.verse › p` | [M002 · rise](../effects.md#m002) | 240 | 1 | 740 |

## shared-intro.1

**Read at your pace.** · [Light](../../design-reference/handoff/measured/light-390/shared-intro.1.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-intro.1.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-intro.1.json)

Exam tools. Morph the globe into a book with moving leaves. Replace both clipped lines of type and the body. Keep canvas, chapter controls and theme mounted.

In-place chapter change. The canvas morph runs concurrently.

Procedural layer · `universe`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `go` → [school](shared.md#shared-school) (root with bridge)

**Control handlers** · `slide` [actions.js:80](../../design-reference/actions.js#L80) · `theme` [actions.js:79](../../design-reference/actions.js#L79) · `advance` [actions.js:81](../../design-reference/actions.js#L81)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span › strong` | [M001 · set-type](../effects.md#m001) | 0 | 1 | 830 |
| `span › em` | [M001 · set-type](../effects.md#m001) | 105 | 1 | 830 |
| `div.verse › p` | [M002 · rise](../effects.md#m002) | 240 | 1 | 740 |
| `button.forward[advance] › svg.ic` | [M003 · js](../effects.md#m003) | 0 | 1 | 360 |

## shared-intro.2

**See your progress.** · [Light](../../design-reference/handoff/measured/light-390/shared-intro.2.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-intro.2.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-intro.2.json)

Results. Reuse the last particle positions for the five rising bars. The direction of travel follows the swipe. Do not start another logo sequence.

In-place chapter change. The canvas morph runs concurrently.

Procedural layer · `universe`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `go` → [school](shared.md#shared-school) (root with bridge)

**Control handlers** · `slide` [actions.js:80](../../design-reference/actions.js#L80) · `theme` [actions.js:79](../../design-reference/actions.js#L79) · `advance` [actions.js:81](../../design-reference/actions.js#L81)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span › strong` | [M001 · set-type](../effects.md#m001) | 0 | 1 | 830 |
| `span › em` | [M001 · set-type](../effects.md#m001) | 105 | 1 | 830 |
| `div.verse › p` | [M002 · rise](../effects.md#m002) | 240 | 1 | 740 |
| `button.forward[advance] › svg.ic` | [M003 · js](../effects.md#m003) | 0 | 1 | 360 |

## shared-intro.3

**Plan with Copilot.** · [Light](../../design-reference/handoff/measured/light-390/shared-intro.3.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-intro.3.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-intro.3.json)

Copilot chapter. Turn the bar field into a three-dimensional woven knot. This chapter uses the onboarding renderer. The robot appears later inside Copilot.

In-place chapter change. The canvas morph runs concurrently.

Procedural layer · `universe`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `go` → [school](shared.md#shared-school) (root with bridge)

**Control handlers** · `slide` [actions.js:80](../../design-reference/actions.js#L80) · `theme` [actions.js:79](../../design-reference/actions.js#L79) · `advance` [actions.js:81](../../design-reference/actions.js#L81)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span › strong` | [M001 · set-type](../effects.md#m001) | 0 | 1 | 830 |
| `span › em` | [M001 · set-type](../effects.md#m001) | 105 | 1 | 830 |
| `div.verse › p` | [M002 · rise](../effects.md#m002) | 240 | 1 | 740 |
| `button.forward[advance] › svg.ic` | [M003 · js](../effects.md#m003) | 0 | 1 | 360 |

## shared-intro.4

**Keep work in sync.** · [Light](../../design-reference/handoff/measured/light-390/shared-intro.4.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-intro.4.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-intro.4.json)

School cloud. Re-form the knot into counter-moving figure-eight streams. Keep the typography reveal independent of the evolving particle field.

In-place chapter change. The canvas morph runs concurrently.

Procedural layer · `universe`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `go` → [school](shared.md#shared-school) (root with bridge)

**Control handlers** · `slide` [actions.js:80](../../design-reference/actions.js#L80) · `theme` [actions.js:79](../../design-reference/actions.js#L79) · `advance` [actions.js:81](../../design-reference/actions.js#L81)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span › strong` | [M001 · set-type](../effects.md#m001) | 0 | 1 | 830 |
| `span › em` | [M001 · set-type](../effects.md#m001) | 105 | 1 | 830 |
| `div.verse › p` | [M002 · rise](../effects.md#m002) | 240 | 1 | 740 |
| `button.forward[advance] › svg.ic` | [M003 · js](../effects.md#m003) | 0 | 1 | 360 |

## shared-intro.5

**One school. One login.** · [Light](../../design-reference/handoff/measured/light-390/shared-intro.5.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-intro.5.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-intro.5.json)

Account chapter. Form a lock with a lifting shackle. The final arrow or forward swipe continues to School through the artwork bridge. Reverse swipes return to the preceding chapter.

In-place chapter change. The canvas morph runs concurrently.

Procedural layer · `universe`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `go` → [school](shared.md#shared-school) (root with bridge)

**Control handlers** · `slide` [actions.js:80](../../design-reference/actions.js#L80) · `theme` [actions.js:79](../../design-reference/actions.js#L79) · `advance` [actions.js:81](../../design-reference/actions.js#L81)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span › strong` | [M001 · set-type](../effects.md#m001) | 0 | 1 | 830 |
| `span › em` | [M001 · set-type](../effects.md#m001) | 105 | 1 | 830 |
| `div.verse › p` | [M002 · rise](../effects.md#m002) | 240 | 1 | 740 |
| `button.forward[advance] › svg.ic` | [M003 · js](../effects.md#m003) | 0 | 1 | 360 |

## shared-school

**Find your school.** · [Light](../../design-reference/handoff/measured/light-390/shared-school.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-school.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-school.json)

Enter School ID. On Skip or completion receive the outgoing art. Returning users without a saved school get the replay launch instead. Lookup disables Continue during resolution. Valid ID → Login with the bridge. Bad ID → invalid sheet.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · sheet `id` · `lookup` → [login](shared.md#shared-login) (root)

**Control handlers** · `theme` [actions.js:79](../../design-reference/actions.js#L79)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `svg › path` | [M004 · etch](../effects.md#m004) | 0 + 18i | 29 | 1550 |
| `svg › path` | [M005 · inkShift](../effects.md#m005) | 0 − 140i | 29 | 4000 ↻ |
| `div.gateArt › span` | [M006 · seal](../effects.md#m006) | 220 | 1 | 900 |
| `section.screen.gate.lookup › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `div.scroll › div.gateArt` | [M008 · js](../effects.md#m008) | 175 | 1 | 610 |
| `div.scroll › div.gateTitle` | [M008 · js](../effects.md#m008) | 219 | 1 | 610 |
| `div.scroll › label` | [M008 · js](../effects.md#m008) | 263 | 1 | 610 |
| `div.scroll › div.field` | [M008 · js](../effects.md#m008) | 307 | 1 | 610 |
| `button.primary[lookup]` | [M008 · js](../effects.md#m008) | 351 | 1 | 610 |
| `button.link[sheet:id]` | [M008 · js](../effects.md#m008) | 395 | 1 | 610 |

## shared-school.help

**Your School ID** · [Light](../../design-reference/handoff/measured/light-390/shared-school.help.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-school.help.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-school.help.json)

Help and the ID explanation open the same sheet. Keep School underneath. Close, drag or Got it returns focus to the opening control.

Layer over the settled parent. Only the new overlay tracks are listed.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `div.medallion::before` | [M011 · beat](../effects.md#m011) | 0 | 1 | 2000 ↻ |
| `div.medallion::after` | [M011 · beat](../effects.md#m011) | 600 | 1 | 2000 ↻ |
| `section.sheet › div.medallion` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › div.note` | [M012 · js](../effects.md#m012) | 147 | 1 | 450 |
| `button.primary[close]` | [M012 · js](../effects.md#m012) | 183 | 1 | 450 |

## shared-school.invalid

**School not found** · [Light](../../design-reference/handoff/measured/light-390/shared-school.invalid.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-school.invalid.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-school.invalid.json)

Invalid school resolution. Keep the typed ID and current school form under the search medallion. Try again dismisses the sheet for correction.

Layer over the settled parent. Only the new overlay tracks are listed.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `div.medallion::before` | [M011 · beat](../effects.md#m011) | 0 | 1 | 2000 ↻ |
| `div.medallion::after` | [M011 · beat](../effects.md#m011) | 600 | 1 | 2000 ↻ |
| `section.sheet › div.medallion` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › div.note` | [M012 · js](../effects.md#m012) | 147 | 1 | 450 |
| `button.primary[close]` | [M012 · js](../effects.md#m012) | 183 | 1 | 450 |

## shared-login

**Welcome back.** · [Light](../../design-reference/handoff/measured/light-390/shared-login.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-login.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-login.json)

Show the resolved school, rotating ellipses and identity medallion. Reveal toggles the field in place. Change school uses the bridge toward School with forward body motion because the origin is Login. Success → role Home with arrival choreography. A paused account opens a denial sheet.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `changeSchool` → [school](shared.md#shared-school) (root) · `signin` → authenticated Home (arrival) · `go` → [register](shared.md#shared-register) (push)

**Control handlers** · `theme` [actions.js:79](../../design-reference/actions.js#L79) · `loginHelp` [experience.js:63](../../design-reference/experience.js#L63) · `reveal` [actions.js:82](../../design-reference/actions.js#L82)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.gateArt.personal › svg` | [M013 · turnGate](../effects.md#m013) | 0 | 1 | 27000 ↻ |
| `svg › ellipse` | [M004 · etch](../effects.md#m004) | 0 + 18i | 29 | 1550 |
| `svg › ellipse` | [M005 · inkShift](../effects.md#m005) | 0 − 140i | 29 | 4000 ↻ |
| `div.gateArt.personal › span` | [M006 · seal](../effects.md#m006) | 220 | 1 | 900 |
| `section.screen.gate.welcomeBack › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `div.gateArt.personal` | [M008 · js](../effects.md#m008) | 175 | 1 | 610 |
| `div.scroll › div.gateTitle` | [M008 · js](../effects.md#m008) | 219 | 1 | 610 |
| `div.scroll › label` | [M008 · js](../effects.md#m008) | 263 | 1 | 610 |
| `div.field.loginField` | [M008 · js](../effects.md#m008) | 307, 395 | 2 | 610 |
| `div.scroll › div.loginLabels` | [M008 · js](../effects.md#m008) | 351 | 1 | 610 |
| `#caps` | [M008 · js](../effects.md#m008) | 439 | 1 | 610 |
| `#loginProblem` | [M008 · js](../effects.md#m008) | 483 | 1 | 610 |
| `button.primary[signin]` | [M008 · js](../effects.md#m008) | 527 | 1 | 610 |
| `button.link[go:register]` | [M008 · js](../effects.md#m008) | 571 | 1 | 610 |

## shared-login.error

**Welcome back.** · [Light](../../design-reference/handoff/measured/light-390/shared-login.error.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-login.error.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-login.error.json)

The screen stays mounted. Collapse the artwork, replace the icon, shake the invalid input and bring in the alert together. Keep the username. Clear and remask a rejected password. Focus the first missing field for an empty submission. Clear feedback on edit.

In-place validation. Keep focus and form context.

**Available paths** · `changeSchool` → [school](shared.md#shared-school) (root) · `signin` → authenticated Home (arrival) · `go` → [register](shared.md#shared-register) (push)

**Control handlers** · `theme` [actions.js:79](../../design-reference/actions.js#L79) · `loginHelp` [experience.js:63](../../design-reference/experience.js#L63) · `reveal` [actions.js:82](../../design-reference/actions.js#L82)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.gateArt.personal` | [M014 · height](../effects.md#m014) | 0 | 1 | 470 |
| `div.gateArt.personal` | [M015 · margin-bottom](../effects.md#m015) | 0 | 1 | 470 |
| `div.gateArt.personal` | [M016 · margin-top](../effects.md#m016) | 0 | 1 | 470 |
| `span › svg.ic` | [M017 · seal](../effects.md#m017) | 0 | 1 | 420 |
| `div.field.loginField` | [M018 · js](../effects.md#m018) | 0 | 1 | 340 |
| `#loginProblem` | [M019 · js](../effects.md#m019) | 0 | 1 | 310 |

## shared-login.help

**Trouble signing in?** · [Light](../../design-reference/handoff/measured/light-390/shared-login.help.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-login.help.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-login.help.json)

Forgot password opens recovery guidance. Try again dismisses back to the form. Change school resets the saved school and transitions to School.

Layer over the settled parent. Only the new overlay tracks are listed.

**Available paths** · `changeSchool` → [school](shared.md#shared-school) (root)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › div.note` | [M012 · js](../effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › div.gap` | [M012 · js](../effects.md#m012) | 147, 219 | 2 | 450 |
| `button.primary[close]` | [M012 · js](../effects.md#m012) | 183 | 1 | 450 |
| `button.secondary[changeSchool]` | [M012 · js](../effects.md#m012) | 255 | 1 | 450 |

## shared-register

**Student registration** · [Light](../../design-reference/handoff/measured/light-390/shared-register.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-register.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-register.json)

Push from Login. Enter student details. Show validation feedback in place. A valid request resets navigation to Pending. Never sign in automatically.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `register` → [pending](shared.md#shared-pending) (root)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |

## shared-pending

**Registration** · [Light](../../design-reference/handoff/measured/light-390/shared-pending.png) · [Dark](../../design-reference/handoff/measured/dark-390/shared-pending.png) · [Geometry](../../design-reference/handoff/measured/light-390/shared-pending.json)

Show the approval waiting state. Back to sign in uses the login link. Check approval with the service on the next authentication attempt.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `go` → [login](shared.md#shared-login) (push)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
