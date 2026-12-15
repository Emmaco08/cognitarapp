# Teacher · screen interactions and motion

[Motion rules](../../appmotion.md) · [Screen index](../index.md) · [Ordered tracks](teacher.json) · [Playback samples](../transitions.md)

Each example records one entry. Use the actual navigation intent for push, return, tab, sheet, or local update. All rows run from a common time origin. `i` begins at 0 in each group, `:#` groups numbered actions and ↻ means continuous. A negative delay starts partway through a cycle. Counts depend on the fixture. Reference paths are in the role JSON. Use the effect links for exact values and curves. The handler links below are candidate source lines. Resolve active guards from [the dispatcher](../../design-reference/actions.js#L62).

## teacher-home

**Good morning, Chidi.** · [Light](../../design-reference/handoff/measured/light-390/teacher-home.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-home.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-home.json)

Root staff dashboard. Animate the hero and quick actions. Create opens the methods sheet. Paper rows open the paper desk. Keep shortcuts to imports, monitoring and reports within teacher scope.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `nav` → [profile](teacher.md#teacher-profile) (root) · sheet `alerts` · sheet `create` · `nav` → [papers](teacher.md#teacher-papers) (root) · `nav` → [classes](teacher.md#teacher-classes) (root) · `go` → [reports](teacher.md#teacher-reports) (push) · `go` → [live](teacher.md#teacher-live) (push) · `paper` → [paper](teacher.md#teacher-paper) (push) · `go` → [import](teacher.md#teacher-import) (push) · `go` → [analytics](teacher.md#teacher-analytics) (push) · `nav` → [home](teacher.md#teacher-home) (root) · `nav` → [copilot](teacher.md#teacher-copilot) (root)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.scroll › div.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `div.hero.teachHero › div.folio` | [M047 · driftPaper](../effects.md#m047) | 0 | 1 | 6000 ↻ |
| `div.folio › div.leaf` | [M048 · spreadPaper](../effects.md#m048) | 0 | 1 | 6000 ↻ |
| `div.folio › div.leaf` | [M049 · spreadPaper](../effects.md#m049) | 0 | 1 | 6000 ↻ |
| `div.folio › div.leaf` | [M050 · spreadPaper](../effects.md#m050) | 0 | 1 | 6000 ↻ |
| `span.pulseDot::before` | [M051 · liveBlink](../effects.md#m051) | 0 | 1 | 2000 ↻ |
| `span.paperState.onlineState::before` | [M051 · liveBlink](../effects.md#m051) | 0, 0 | 2 | 2000 ↻ |
| `button.on[nav:home] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.dash › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button[nav:papers]` | [M027 · js](../effects.md#m027) | 100 | 1 | 440 |
| `button[nav:classes]` | [M027 · js](../effects.md#m027) | 145 | 1 | 440 |
| `button[go:reports]` | [M027 · js](../effects.md#m027) | 190 | 1 | 440 |
| `button.monitorLink[go:live]` | [M053 · js](../effects.md#m053) | 40 | 1 | 430 |
| `button.paperTile[paper:#]` | [M053 · js](../effects.md#m053) | 76, 112, 148 | 3 | 430 |

## teacher-profile

**Profile** · [Light](../../design-reference/handoff/measured/light-390/teacher-profile.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-profile.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-profile.json)

Root account tab. Keep the identity, avatar, settings and grouped links together. Open the tour over this page, change theme in place, or show sign-out confirmation. Confirm sign-out → Login with no back path to the account.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · sheet `alerts` · `go` → [editMe](teacher.md#teacher-editme) (push) · `tourOpen` → [tour.01](teacher.md#teacher-tour01) (tour) · `go` → [live](teacher.md#teacher-live) (push) · `go` → [reports](teacher.md#teacher-reports) (push) · `go` → [analytics](teacher.md#teacher-analytics) (push) · `go` → [progression](teacher.md#teacher-progression) (push) · `go` → [workspace](teacher.md#teacher-workspace) (push) · `go` → [memory](teacher.md#teacher-memory) (push) · `go` → [password](teacher.md#teacher-password) (push) · `go` → [system](teacher.md#teacher-system) (push) · `nav` → [home](teacher.md#teacher-home) (root) · `nav` → [papers](teacher.md#teacher-papers) (root) · `nav` → [copilot](teacher.md#teacher-copilot) (root) · `nav` → [classes](teacher.md#teacher-classes) (root) · `nav` → [profile](teacher.md#teacher-profile) (root)

**Control handlers** · `theme` [actions.js:79](../../design-reference/actions.js#L79) · `logout` [experience.js:65](../../design-reference/experience.js#L65)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `section.screen › nav.nav::before` | [M054 · left](../effects.md#m054) | 0 | 1 | 420 |
| `button[go:editMe] › span.avatar` | [M055 · seal](../effects.md#m055) | 0 | 1 | 550 |
| `button.tourLaunch.replayTour[tourOpen]` | [M024 · guideIn](../effects.md#m024) | 250 | 1 | 550 |
| `svg › g` | [M025 · findNorth](../effects.md#m025) | 0 | 1 | 1300 |
| `button.cell.appear[go:live]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:reports]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:analytics]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:progression]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `button.cell.appear[go:workspace]` | [M021 · rise](../effects.md#m021) | 145 | 1 | 450 |
| `button.cell.appear[go:memory]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:password]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:system]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `button.on[nav:profile] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `div.scroll › div.deck` | [M053 · js](../effects.md#m053) | 40, 76 | 2 | 430 |

## teacher-editMe

**Edit profile** · [Light](../../design-reference/handoff/measured/light-390/teacher-editMe.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-editMe.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-editMe.json)

Push from Profile. Pick or remove a photo locally. Validate the name and contact details. Save returns through Back to the original offset and shows Profile updated. Cancel preserves prior values.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `choosePic` [studio.js:54](../../design-reference/studio.js#L54) · `removePic` [studio.js:55](../../design-reference/studio.js#L55) · `saveMe` [studio.js:56](../../design-reference/studio.js#L56)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `#photo › span.avatar` | [M032 · seal](../effects.md#m032) | 0 | 1 | 570 |
| `div.scroll › div.cell.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.cell.appear` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 32 | 1 | 405 |

## teacher-password

**Password** · [Light](../../design-reference/handoff/measured/light-390/teacher-password.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-password.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-password.json)

Push from Profile. Reject an incorrect current password, short or unchanged password and mismatched confirmation in place. Success → Back with confirmation toast. Do not replay launch.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `savePW` [experience.js:64](../../design-reference/experience.js#L64)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## teacher-system

**Connection & updates** · [Light](../../design-reference/handoff/measured/light-390/teacher-system.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-system.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-system.json)

Push from Profile. Preserve the current page while the update sheet is open. During an active sitting suppress installation. On a real install, reflect actual progress. Connectivity interruptions use the app-level overlay.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `update` [studio.js:64](../../design-reference/studio.js#L64)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › span.tile` | [M033 · seal](../effects.md#m033) | 0 | 1 | 610 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[update]` | [M021 · rise](../effects.md#m021) | 145 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[update]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 32 | 1 | 405 |

## teacher-papers

**Papers** · [Light](../../design-reference/handoff/measured/light-390/teacher-papers.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-papers.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-papers.json)

Root paper library. Filter, search and change layout without leaving the library. Search and class selection open sheets. Applying the class closes the sheet and renders a forward body entrance. Layout changes use a local repaint. Tap a draft or live row → Paper. The add control opens creation methods.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · sheet `create` · `paper` → [paper](teacher.md#teacher-paper) (push) · `go` → [import](teacher.md#teacher-import) (push) · `go` → [jamb](teacher.md#teacher-jamb) (push) · `go` → [entrance](teacher.md#teacher-entrance) (push) · `go` → [reports](teacher.md#teacher-reports) (push) · `nav` → [home](teacher.md#teacher-home) (root) · `nav` → [papers](teacher.md#teacher-papers) (root) · `nav` → [copilot](teacher.md#teacher-copilot) (root) · `nav` → [classes](teacher.md#teacher-classes) (root) · `nav` → [profile](teacher.md#teacher-profile) (root)

**Control handlers** · `tab` [actions.js:84](../../design-reference/actions.js#L84) · `filterClasses` [faculty.js:159](../../design-reference/faculty.js#L159) · `layout` [faculty.js:161](../../design-reference/faculty.js#L161) · `paperSearch` [faculty.js:162](../../design-reference/faculty.js#L162)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.paperState.onlineState::before` | [M051 · liveBlink](../effects.md#m051) | 0, 0, 0 | 3 | 2000 ↻ |
| `button.cell.appear[go:import]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:jamb]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:entrance]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:reports]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `button.on[nav:papers] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.paperTile[paper:#]` | [M053 · js](../effects.md#m053) | 40 + 36i | 4 | 430 |
| `div.scroll › div.deck` | [M053 · js](../effects.md#m053) | 184 | 1 | 430 |

## teacher-papers.methods

**Create an exam** · [Light](../../design-reference/handoff/measured/light-390/teacher-papers.methods.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-papers.methods.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-papers.methods.json)

Sheet over Home or Papers. Choosing blank, import, JAMB or Common Entrance closes it immediately and pushes the corresponding destination. Cancel keeps library state.

Layer over the settled parent. Only the new overlay tracks are listed.

**Available paths** · `go` → [create](teacher.md#teacher-create) (push) · `go` → [import](teacher.md#teacher-import) (push) · `go` → [jamb](teacher.md#teacher-jamb) (push) · `go` → [entrance](teacher.md#teacher-entrance) (push)

**Control handlers** · `planWizard` [conversation.js:298](../../design-reference/conversation.js#L298)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `button.cell.appear[go:entrance]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › div.methodGrid` | [M012 · js](../effects.md#m012) | 111 | 1 | 450 |
| `button.cell.appear[go:entrance]` | [M012 · js](../effects.md#m012) | 147 | 1 | 450 |

## teacher-paper

**Paper details** · [Light](../../design-reference/handoff/measured/light-390/teacher-paper.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-paper.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-paper.json)

Push the paper desk. Show question order, settings and actions. Live papers must be stopped before editing. The start prompt validates readiness, then opens confirmation. Successful publication refreshes this desk and toasts. More opens paper actions. Draft assistance opens a choice sheet first. Selecting a task then resets to Copilot with paper context.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [organise](teacher.md#teacher-organise) (push) · `go` → [preview](teacher.md#teacher-preview) (push) · `go` → [bank](teacher.md#teacher-bank) (push) · `importHere` → [import](teacher.md#teacher-import) (push) · `go` → [paperSettings](teacher.md#teacher-papersettings) (push) · `inSection` → [compose](teacher.md#teacher-compose) (push) · `editQ` → [compose](teacher.md#teacher-compose) (push) · `addQ` → [compose](teacher.md#teacher-compose) (push)

**Control handlers** · `morePaper` [builder.js:128](../../design-reference/builder.js#L128) · `draftAssist` [assistant.js:76](../../design-reference/assistant.js#L76), [mentor.js:111](../../design-reference/mentor.js#L111) · `startPrompt` [builder.js:132](../../design-reference/builder.js#L132)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.questionItem[editQ:#]` | [M053 · js](../effects.md#m053) | 40, 76 | 2 | 430 |

## teacher-paperSettings

**Exam settings** · [Light](../../design-reference/handoff/measured/light-390/teacher-paperSettings.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-paperSettings.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-paperSettings.json)

Push from a draft. Keep values local while editing. Validate time, title and settings. Save returns to Paper via Back. Errors leave the form intact.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `saveExam` [builder.js:121](../../design-reference/builder.js#L121)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## teacher-create

**New exam** · [Light](../../design-reference/handoff/measured/light-390/teacher-create.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-create.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-create.json)

Push from creation methods or workspace. Validate the details in place. A saved draft enters Paper with Papers as the sole return target, even if opened from Home.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `saveExam` [builder.js:121](../../design-reference/builder.js#L121)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## teacher-organise

**Structure** · [Light](../../design-reference/handoff/measured/light-390/teacher-organise.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-organise.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-organise.json)

Push from the paper desk. Sections and groups open editors in sheets. Reorder locally and prevent removal while dependent questions remain. Add inside a section or group → Compose with that scope selected.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `inSection` → [compose](teacher.md#teacher-compose) (push)

**Control handlers** · `part` [builder.js:139](../../design-reference/builder.js#L139) · `newGroup` [builder.js:154](../../design-reference/builder.js#L154)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › article.examPart` | [M053 · js](../effects.md#m053) | 40 | 1 | 430 |
| `button.facultyRow[part:#]` | [M053 · js](../effects.md#m053) | 76 | 1 | 430 |

## teacher-organise.section

**New section** · [Light](../../design-reference/handoff/measured/light-390/teacher-organise.section.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-organise.section.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-organise.section.json)

Section sheet. Validate the name and selection rules before applying. Close and update the existing structure. Do not restart the parent entrance.

Layer over the settled parent. Only the new overlay tracks are listed.

**Control handlers** · `savePart` [builder.js:146](../../design-reference/builder.js#L146)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › label` | [M012 · js](../effects.md#m012) | 111, 183, 327 | 3 | 450 |
| `section.sheet › label.check` | [M012 · js](../effects.md#m012) | 255, 291 | 2 | 450 |
| `section.sheet › div.gap` | [M012 · js](../effects.md#m012) | 435 | 1 | 450 |
| `button.primary[savePart:#]` | [M012 · js](../effects.md#m012) | 471 | 1 | 450 |

## teacher-organise.group

**New group** · [Light](../../design-reference/handoff/measured/light-390/teacher-organise.group.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-organise.group.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-organise.group.json)

Group sheet. Preserve the selected section, shared question content and optional figure. Save updates the structure in place. Cancel discards edits.

Layer over the settled parent. Only the new overlay tracks are listed.

**Control handlers** · `fxOpen` [visual.js:174](../../design-reference/visual.js#L174) · `addGroupPic` [builder.js:156](../../design-reference/builder.js#L156) · `saveBundle` [builder.js:158](../../design-reference/builder.js#L158)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › label` | [M012 · js](../effects.md#m012) | 111, 183, 291, 363 | 4 | 450 |
| `section.sheet › p.hint.explainer` | [M012 · js](../effects.md#m012) | 255 | 1 | 450 |

## teacher-compose

**New question** · [Light](../../design-reference/handoff/measured/light-390/teacher-compose.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-compose.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-compose.json)

Open a new or existing question inside the selected paper. Preserve text and selection when invoking the formula builder, passage editor, media picker or preview sheet. Mark a correct option in place. Save returns via Back. Save & next enters a fresh editor and retains the group.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `formula` [visual.js:174](../../design-reference/visual.js#L174) · `passageOpen` [work.js:69](../../design-reference/work.js#L69) · `figurePick` [work.js:70](../../design-reference/work.js#L70) · `correct` [actions.js:124](../../design-reference/actions.js#L124), [admission.js:109](../../design-reference/admission.js#L109) · `fxOpen` [visual.js:174](../../design-reference/visual.js#L174) · `saveNext` [builder.js:172](../../design-reference/builder.js#L172), [builder.js:177](../../design-reference/builder.js#L177) · `inspectQ` [builder.js:171](../../design-reference/builder.js#L171), [work.js:74](../../design-reference/work.js#L74) · `saveQ` [builder.js:172](../../design-reference/builder.js#L172), [work.js:75](../../design-reference/work.js#L75)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.answerEntry` | [M023 · js](../effects.md#m023) | 0 + 32i | 4 | 405 |

## teacher-compose.math

**Formula builder** · [Light](../../design-reference/handoff/measured/light-390/teacher-compose.math.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-compose.math.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-compose.math.json)

Use a separate formula layer above the editor. Swap templates and symbol palettes without leaving the current field. Restore the caret and animate only the rendered token on insertion. Never show markup in the normal editor.

Layer over the settled parent. Only the new overlay tracks are listed.

**Control handlers** · `fxClose` [visual.js:177](../../design-reference/visual.js#L177) · `fxSwitch` [visual.js:176](../../design-reference/visual.js#L176) · `insertFormula` [visual.js:189](../../design-reference/visual.js#L189) · `styleText` [visual.js:182](../../design-reference/visual.js#L182) · `putSymbol` [visual.js:178](../../design-reference/visual.js#L178), [visual.js:188](../../design-reference/visual.js#L188)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#formulaLayer` | [M056 · fade](../effects.md#m056) | 0 | 1 | 210 |
| `#formulaLayer › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |

## teacher-bank

**Question bank** · [Light](../../design-reference/handoff/measured/light-390/teacher-bank.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-bank.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-bank.json)

Push the question bank. Select rows, choose the destination section and copy. Missing selections show feedback in place. Success returns to the desk with the updated question count.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `copyQuestions` [builder.js:179](../../design-reference/builder.js#L179)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## teacher-preview

**Answer key** · [Light](../../design-reference/handoff/measured/light-390/teacher-preview.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-preview.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-preview.json)

Push the first preview question. Ordinary papers use forward entry for Next and back entry for Previous. Common Entrance uses a forward entry for both controls, as defined in admission.js. Preserve the underlying draft and current desk offset.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `nextPreview` [actions.js:102](../../design-reference/actions.js#L102), [admission.js:112](../../design-reference/admission.js#L112)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `div.option.on › svg.ic` | [M057 · seal](../effects.md#m057) | 0 | 1 | 380 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |

## teacher-jamb

**JAMB CBT** · [Light](../../design-reference/handoff/measured/light-390/teacher-jamb.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-jamb.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-jamb.json)

Push the JAMB builder. Preserve the selected mode while choosing subjects, topics and optional files. Validate available questions. A successful build goes through the draft creation flow.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `jambFilePick` [imports.js:117](../../design-reference/imports.js#L117) · `buildJamb` [imports.js:118](../../design-reference/imports.js#L118)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |

## teacher-import

**Import** · [Light](../../design-reference/handoff/measured/light-390/teacher-import.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-import.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-import.json)

Push from the library or the selected paper. Choose a file, parse, review and apply. Keep failures in the review flow. Distinguish adding to the target draft from creating a fresh paper.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `browseFile` [imports.js:83](../../design-reference/imports.js#L83) · `template` [imports.js:82](../../design-reference/imports.js#L82) · `readImport` [imports.js:84](../../design-reference/imports.js#L84)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## teacher-live

**Live support** · [Light](../../design-reference/handoff/measured/light-390/teacher-live.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-live.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-live.json)

Monitor scoped sittings. Filters refresh locally. Open a session for one learner or a confirmation for a bulk action. Background updates must preserve scroll, selection and any active dialog.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `report` → [report](teacher.md#teacher-report) (push)

**Control handlers** · `refreshLive` [faculty.js:192](../../design-reference/faculty.js#L192), [records.js:113](../../design-reference/records.js#L113) · `pauseAll` [actions.js:132](../../design-reference/actions.js#L132), [records.js:115](../../design-reference/records.js#L115) · `monitor` [faculty.js:191](../../design-reference/faculty.js#L191), [records.js:113](../../design-reference/records.js#L113) · `session` [actions.js:129](../../design-reference/actions.js#L129), [faculty.js:190](../../design-reference/faculty.js#L190), [records.js:113](../../design-reference/records.js#L113) · `forceAll` [faculty.js:201](../../design-reference/faculty.js#L201), [records.js:113](../../design-reference/records.js#L113)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.monitorHero::after` | [M058 · radarPulse](../effects.md#m058) | 0 | 1 | 4000 ↻ |
| `button.cell.appear[session:active]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[report:#]` | [M021 · rise](../effects.md#m021) | 145, 0, 0 | 3 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[session:active]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `button.cell.appear[report:#]` | [M023 · js](../effects.md#m023) | 32, 64, 96 | 3 | 405 |

## teacher-live.session

**David John** · [Light](../../design-reference/handoff/measured/light-390/teacher-live.session.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-live.session.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-live.session.json)

Show the active learner, time and controls above Live. Pause or resume, adjust time, reset warnings or confirm force submission. Reflect acknowledged changes in the student view and refresh monitoring without pushing a page.

Layer over the settled parent. Only the new overlay tracks are listed.

**Control handlers** · `toggleAttempt` [faculty.js:193](../../design-reference/faculty.js#L193), [records.js:113](../../design-reference/records.js#L113) · `minutes` [faculty.js:194](../../design-reference/faculty.js#L194), [faculty.js:195](../../design-reference/faculty.js#L195), [records.js:113](../../design-reference/records.js#L113) · `adjust` [faculty.js:194](../../design-reference/faculty.js#L194), [faculty.js:196](../../design-reference/faculty.js#L196), [records.js:113](../../design-reference/records.js#L113) · `resetWarnings` [faculty.js:200](../../design-reference/faculty.js#L200), [records.js:113](../../design-reference/records.js#L113) · `forceOne` [faculty.js:201](../../design-reference/faculty.js#L201), [records.js:113](../../design-reference/records.js#L113)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `button.cell.appear[resetWarnings]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[forceOne]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › p.hint.explainer` | [M012 · js](../effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › div.gap` | [M012 · js](../effects.md#m012) | 147, 363 | 2 | 450 |
| `button.primary[toggleAttempt]` | [M012 · js](../effects.md#m012) | 183 | 1 | 450 |
| `section.sheet › div.subtitle` | [M012 · js](../effects.md#m012) | 219 | 1 | 450 |
| `section.sheet › div.row` | [M012 · js](../effects.md#m012) | 255 | 1 | 450 |
| `section.sheet › label` | [M012 · js](../effects.md#m012) | 291 | 1 | 450 |
| `section.sheet › div.pair` | [M012 · js](../effects.md#m012) | 399 | 1 | 450 |
| `button.cell.appear[resetWarnings]` | [M012 · js](../effects.md#m012) | 435 | 1 | 450 |
| `button.cell.appear[forceOne]` | [M012 · js](../effects.md#m012) | 471 | 1 | 450 |

## teacher-classes

**Classes** · [Light](../../design-reference/handoff/measured/light-390/teacher-classes.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-classes.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-classes.json)

Root teacher directory. A classroom switch uses the tab entrance. Track filters open a sheet. Student → Person. Add → Add student. Keep progression and analytics tied to the active class.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

Procedural layer · `weave`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `addPerson` → [addPerson](teacher.md#teacher-addperson) (push) · `go` → [analytics](teacher.md#teacher-analytics) (push) · `go` → [progression](teacher.md#teacher-progression) (push) · `person` → [person](teacher.md#teacher-person) (push) · `nav` → [home](teacher.md#teacher-home) (root) · `nav` → [papers](teacher.md#teacher-papers) (root) · `nav` → [copilot](teacher.md#teacher-copilot) (root) · `nav` → [classes](teacher.md#teacher-classes) (root) · `nav` → [profile](teacher.md#teacher-profile) (root)

**Control handlers** · `classroom` [faculty.js:163](../../design-reference/faculty.js#L163) · `pupilTrack` [faculty.js:164](../../design-reference/faculty.js#L164)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button.cell.appear[person:Ada%20Okafor]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[person:David%20John]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `button.on[nav:classes] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `div.scroll › div.courseHeader` | [M053 · js](../effects.md#m053) | 40 | 1 | 430 |

## teacher-person

**Student profile** · [Light](../../design-reference/handoff/measured/light-390/teacher-person.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-person.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-person.json)

Push from Classes. Inspect the selected learner. Edit permitted details in context or open progression for one student. Back restores the same class.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `report` → [report](teacher.md#teacher-report) (push) · `progressOne` → [progression](teacher.md#teacher-progression) (push)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.teacherId › span.avatar` | [M055 · seal](../effects.md#m055) | 0 | 1 | 550 |
| `button.cell.appear[report:#]` | [M021 · rise](../effects.md#m021) | 80, 110, 145, 0 | 4 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[report:#]` | [M023 · js](../effects.md#m023) | 0 + 32i | 4 | 405 |

## teacher-addPerson

**Add student** · [Light](../../design-reference/handoff/measured/light-390/teacher-addPerson.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-addPerson.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-addPerson.json)

Push the student form. Photo selection stays local. Validate policy and identifiers. Success returns via Back with direct-registration or approval-pending feedback.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `studentPhoto` [faculty.js:167](../../design-reference/faculty.js#L167) · `savePerson` [actions.js:145](../../design-reference/actions.js#L145), [faculty.js:168](../../design-reference/faculty.js#L168)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.avatar[studentPhoto]` | [M055 · seal](../effects.md#m055) | 0 | 1 | 550 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## teacher-progression

**Progression** · [Light](../../design-reference/handoff/measured/light-390/teacher-progression.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-progression.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-progression.json)

Push from a class, student or Profile. Review the selected learners and destination before confirming. Apply resets to Classes and shows a toast.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `allStudents` [directory.js:110](../../design-reference/directory.js#L110), [faculty.js:177](../../design-reference/faculty.js#L177) · `reviewMoves` [directory.js:110](../../design-reference/directory.js#L110), [faculty.js:178](../../design-reference/faculty.js#L178)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## teacher-reports

**Results & grades** · [Light](../../design-reference/handoff/measured/light-390/teacher-reports.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-reports.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-reports.json)

Push reports. Choose a submission to open the selected script. Preserve filters on return. Exports and printing use platform actions.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `report` → [report](teacher.md#teacher-report) (push)

**Control handlers** · `tab` [actions.js:84](../../design-reference/actions.js#L84) · `csvLedger` [faculty.js:187](../../design-reference/faculty.js#L187) · `printLedger` [faculty.js:188](../../design-reference/faculty.js#L188)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[report:#]` | [M021 · rise](../effects.md#m021) | 110, 145, 0, 0 | 4 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[report:#]` | [M023 · js](../effects.md#m023) | 0 + 32i | 4 | 405 |

## teacher-report

**Student result** · [Light](../../design-reference/handoff/measured/light-390/teacher-report.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-report.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-report.json)

Push a learner result. Review a question in a sheet. Release or withhold via confirmation only when permitted. Refresh the current result after acknowledgement.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · sheet `release`

**Control handlers** · `review` [actions.js:98](../../design-reference/actions.js#L98), [faculty.js:189](../../design-reference/faculty.js#L189), [room.js:151](../../design-reference/room.js#L151)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `svg › circle` | [M059 · draw](../effects.md#m059) | 0 | 1 | 1100 |
| `button.cell.appear[review:#]` | [M021 · rise](../effects.md#m021) | 145, 0, 0, 0, 0 | 5 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `button.cell.appear[review:#]` | [M023 · js](../effects.md#m023) | 32 + 32i | 5 | 405 |

## teacher-analytics

**Class analytics** · [Light](../../design-reference/handoff/measured/light-390/teacher-analytics.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-analytics.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-analytics.json)

Push class analysis. Paper statistics open contextual detail. Keep score and submission data scoped to the authorised class.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `person` → [person](teacher.md#teacher-person) (push)

**Control handlers** · `examStats` [faculty.js:186](../../design-reference/faculty.js#L186)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `div.chart › div` | [M060 · bars](../effects.md#m060) | 0, 50, 150.0 | 3 | 800 |
| `div.chart › div.hot` | [M060 · bars](../effects.md#m060) | 100 | 1 | 800 |
| `button.cell.appear[examStats:#]` | [M021 · rise](../effects.md#m021) | 145, 0, 0, 0 | 4 | 450 |
| `button.cell.appear[person:Ada%20Okafor]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[person:David%20John]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.deck` | [M053 · js](../effects.md#m053) | 40 | 1 | 430 |
| `button.cell.appear[examStats:#]` | [M023 · js](../effects.md#m023) | 0 + 32i | 4 | 405 |
| `button.cell.appear[person:Ada%20Okafor]` | [M023 · js](../effects.md#m023) | 128 | 1 | 405 |
| `button.cell.appear[person:David%20John]` | [M023 · js](../effects.md#m023) | 160 | 1 | 405 |

## teacher-workspace

**School tools** · [Light](../../design-reference/handoff/measured/light-390/teacher-workspace.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-workspace.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-workspace.json)

Push the teacher shortcut hub from Profile. Blank paper, import, JAMB, Common Entrance, reports and monitoring each route to their own workspace. Preserve caller on return.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [create](teacher.md#teacher-create) (push) · `go` → [import](teacher.md#teacher-import) (push) · `go` → [jamb](teacher.md#teacher-jamb) (push) · `go` → [entrance](teacher.md#teacher-entrance) (push) · `go` → [live](teacher.md#teacher-live) (push) · `go` → [reports](teacher.md#teacher-reports) (push) · `go` → [analytics](teacher.md#teacher-analytics) (push) · `nav` → [classes](teacher.md#teacher-classes) (root)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[go:create]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:import]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:jamb]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:entrance]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `button.cell.appear[go:live]` | [M021 · rise](../effects.md#m021) | 145 | 1 | 450 |
| `button.cell.appear[go:reports]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:analytics]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[nav:classes]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[go:create]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `button.cell.appear[go:import]` | [M023 · js](../effects.md#m023) | 32 | 1 | 405 |
| `button.cell.appear[go:jamb]` | [M023 · js](../effects.md#m023) | 64 | 1 | 405 |
| `button.cell.appear[go:entrance]` | [M023 · js](../effects.md#m023) | 96 | 1 | 405 |
| `button.cell.appear[go:live]` | [M023 · js](../effects.md#m023) | 128 | 1 | 405 |
| `button.cell.appear[go:reports]` | [M023 · js](../effects.md#m023) | 160 | 1 | 405 |
| `button.cell.appear[go:analytics]` | [M023 · js](../effects.md#m023) | 192 | 1 | 405 |
| `button.cell.appear[nav:classes]` | [M023 · js](../effects.md#m023) | 224 | 1 | 405 |

## teacher-entrance

**Common Entrance** · [Light](../../design-reference/handoff/measured/light-390/teacher-entrance.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-entrance.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-entrance.json)

Show delegated Common Entrance papers. Open an authorised desk. Hide administrator-only creation and admissions controls.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `openEntry` → [entryDesk](teacher.md#teacher-entrydesk) (push)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0 | 1 | 2750 ↻ |
| `button.cell.appear[openEntry:#]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[openEntry:#]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |

## teacher-entryDesk

**Entrance paper** · [Light](../../design-reference/handoff/measured/light-390/teacher-entryDesk.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-entryDesk.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-entryDesk.json)

Keep the delegated paper selected throughout structure, bank, editor, preview and drafting. Enable changes only within the granted tier. Never reuse an unrelated ordinary draft.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [organise](teacher.md#teacher-organise) (push) · `go` → [preview](teacher.md#teacher-preview) (push) · `go` → [bank](teacher.md#teacher-bank) (push) · `inSection` → [compose](teacher.md#teacher-compose) (push) · `editQ` → [compose](teacher.md#teacher-compose) (push) · `addQ` → [compose](teacher.md#teacher-compose) (push)

**Control handlers** · `ceAssist` [admission.js:137](../../design-reference/admission.js#L137)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `button.cell.appear[editQ:#]` | [M021 · rise](../effects.md#m021) | 145, 0, 0, 0 | 4 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[editQ:#]` | [M023 · js](../effects.md#m023) | 0 + 32i | 4 | 405 |

## teacher-copilot

**Copilot** · [Light](../../design-reference/handoff/measured/light-390/teacher-copilot.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-copilot.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-copilot.json)

Root staff tab. Empty chat enters with particle art and contextual suggestions. Existing conversation restores the thread near the latest turn. Keep the composer mounted through sending, progress, cancellation, plans and replies.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

Procedural layer · `dots `. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `chatMenu` → [library](teacher.md#teacher-library) (push) · `commands` → [toolbox](teacher.md#teacher-toolbox) (push) · `nav` → [home](teacher.md#teacher-home) (root) · `nav` → [papers](teacher.md#teacher-papers) (root) · `nav` → [copilot](teacher.md#teacher-copilot) (root) · `nav` → [classes](teacher.md#teacher-classes) (root) · `nav` → [profile](teacher.md#teacher-profile) (root)

**Control handlers** · `newChat` [conversation.js:268](../../design-reference/conversation.js#L268) · `moreIdeas` [personal.js:189](../../design-reference/personal.js#L189) · `planWizard` [conversation.js:298](../../design-reference/conversation.js#L298) · `skill` [conversation.js:291](../../design-reference/conversation.js#L291) · `quick` [assistant.js:75](../../design-reference/assistant.js#L75), [conversation.js:301](../../design-reference/conversation.js#L301) · `attachment` [assistant.js:77](../../design-reference/assistant.js#L77), [conversation.js:261](../../design-reference/conversation.js#L261) · `send` [assistant.js:74](../../design-reference/assistant.js#L74), [conversation.js:302](../../design-reference/conversation.js#L302)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top.aiBar › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.aiWelcome.todayAI › canvas.dots` | [M067 · cloudIn](../effects.md#m067) | 0 | 1 | 1000 |
| `button.starter[planWizard]` | [M068 · rise](../effects.md#m068) | 0 | 1 | 600 |
| `button.starter[skill:readiness]` | [M068 · rise](../effects.md#m068) | 60 | 1 | 600 |
| `button.starter[quick:brief]` | [M068 · rise](../effects.md#m068) | 120 | 1 | 600 |
| `button.starter[quick:remediate]` | [M068 · rise](../effects.md#m068) | 180 | 1 | 600 |
| `button.circle.send[send]` | [M069 · seal](../effects.md#m069) | 0 | 1 | 400 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.pilot.conversation › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `section.aiWelcome.todayAI` | [M070 · js](../effects.md#m070) | 0 | 1 | 660 |

## teacher-copilot.recommended

**Copilot** · [Light](../../design-reference/handoff/measured/light-390/teacher-copilot.recommended.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-copilot.recommended.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-copilot.recommended.json)

Same Copilot route with recent role-appropriate tasks. Refresh swaps four suggestions, animates the refresh symbol and leaves the composer intact. Starting a task opens the matching form or begins work.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

Procedural layer · `dots `. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `chatMenu` → [library](teacher.md#teacher-library) (push) · `commands` → [toolbox](teacher.md#teacher-toolbox) (push) · `nav` → [home](teacher.md#teacher-home) (root) · `nav` → [papers](teacher.md#teacher-papers) (root) · `nav` → [copilot](teacher.md#teacher-copilot) (root) · `nav` → [classes](teacher.md#teacher-classes) (root) · `nav` → [profile](teacher.md#teacher-profile) (root)

**Control handlers** · `newChat` [conversation.js:268](../../design-reference/conversation.js#L268) · `moreIdeas` [personal.js:189](../../design-reference/personal.js#L189) · `skill` [conversation.js:291](../../design-reference/conversation.js#L291) · `planWizard` [conversation.js:298](../../design-reference/conversation.js#L298) · `quick` [assistant.js:75](../../design-reference/assistant.js#L75), [conversation.js:301](../../design-reference/conversation.js#L301) · `attachment` [assistant.js:77](../../design-reference/assistant.js#L77), [conversation.js:261](../../design-reference/conversation.js#L261) · `send` [assistant.js:74](../../design-reference/assistant.js#L74), [conversation.js:302](../../design-reference/conversation.js#L302)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top.aiBar › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.aiWelcome.todayAI › canvas.dots` | [M067 · cloudIn](../effects.md#m067) | 0 | 1 | 1000 |
| `button.starter[skill:generate]` | [M068 · rise](../effects.md#m068) | 0 | 1 | 600 |
| `button.starter[skill:readiness]` | [M068 · rise](../effects.md#m068) | 60 | 1 | 600 |
| `button.starter[planWizard]` | [M068 · rise](../effects.md#m068) | 120 | 1 | 600 |
| `button.starter[quick:doctor]` | [M068 · rise](../effects.md#m068) | 180 | 1 | 600 |
| `button.circle.send[send]` | [M069 · seal](../effects.md#m069) | 0 | 1 | 400 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.pilot.conversation › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `section.aiWelcome.todayAI` | [M070 · js](../effects.md#m070) | 0 | 1 | 660 |

## teacher-library

**Chats** · [Light](../../design-reference/handoff/measured/light-390/teacher-library.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-library.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-library.json)

Push conversation history from either menu or history control. Bring the whole screen in from the left. Keep search local. Opening a chat or starting a new one resets to Copilot. Favourites and memory push from here.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `commands` → [toolbox](teacher.md#teacher-toolbox) (push) · `go` → [favorites](teacher.md#teacher-favorites) (push) · `go` → [memory](teacher.md#teacher-memory) (push)

**Control handlers** · `newChat` [conversation.js:268](../../design-reference/conversation.js#L268)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[newChat]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[commands]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:favorites]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `#app › section.screen` | [M071 · js](../effects.md#m071) | 0 | 1 | 390 |
| `button.cell.appear[newChat]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `button.cell.appear[commands]` | [M023 · js](../effects.md#m023) | 32 | 1 | 405 |
| `button.cell.appear[go:favorites]` | [M023 · js](../effects.md#m023) | 64 | 1 | 405 |

## teacher-toolbox

**Copilot tools** · [Light](../../design-reference/handoff/measured/light-390/teacher-toolbox.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-toolbox.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-toolbox.json)

Push the tools screen from the composer. Lift the screen and stagger rows. Category selection updates only the results. Choosing a tool returns to the scoped conversation or opens its form.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `toolTab` [conversation.js:288](../../design-reference/conversation.js#L288) · `skill` [conversation.js:291](../../design-reference/conversation.js#L291)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `#app › section.screen` | [M072 · js](../effects.md#m072) | 0 | 1 | 390 |
| `button.toolRow[skill:web]` | [M073 · js](../effects.md#m073) | 0 | 1 | 360 |
| `button.toolRow[skill:brief]` | [M073 · js](../effects.md#m073) | 38 | 1 | 360 |
| `button.toolRow[skill:remediate]` | [M073 · js](../effects.md#m073) | 76 | 1 | 360 |
| `button.toolRow[skill:brief-parent]` | [M073 · js](../effects.md#m073) | 114 | 1 | 360 |
| `button.toolRow[skill:remarks]` | [M073 · js](../effects.md#m073) | 152 | 1 | 360 |
| `button.toolRow[skill:doctor]` | [M073 · js](../effects.md#m073) | 190 | 1 | 360 |
| `button.toolRow[skill:forensics]` | [M073 · js](../effects.md#m073) | 228 | 1 | 360 |
| `button.toolRow[skill:at-risk]` | [M073 · js](../effects.md#m073) | 266 | 1 | 360 |
| `button.toolRow[skill:invigilate]` | [M073 · js](../effects.md#m073) | 304 | 1 | 360 |
| `button.toolRow[skill:compare]` | [M073 · js](../effects.md#m073) | 342 | 1 | 360 |
| `button.toolRow[skill:promote]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |

## teacher-favorites

**Saved prompts** · [Light](../../design-reference/handoff/measured/light-390/teacher-favorites.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-favorites.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-favorites.json)

Push saved prompts and replies from the library. Reuse returns to Copilot with context. Preserve the current conversation when returning without selecting.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |

## teacher-memory

**Copilot memory** · [Light](../../design-reference/handoff/measured/light-390/teacher-memory.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-memory.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-memory.json)

Push preferences from Profile or Library. Change permitted rules and memory in place. Reset suggestions or opt out clears the account-specific history. Back returns to the correct caller.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `remember` [studio.js:69](../../design-reference/studio.js#L69) · `clearTopics` [personal.js:196](../../design-reference/personal.js#L196) · `addMemo` [studio.js:70](../../design-reference/studio.js#L70)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[clearTopics]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `div.scroll › div.cell.appear` | [M021 · rise](../effects.md#m021) | 145 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.toggle.on[remember]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `button.cell.appear[clearTopics]` | [M023 · js](../effects.md#m023) | 32 | 1 | 405 |
| `div.scroll › div.cell.appear` | [M023 · js](../effects.md#m023) | 64 | 1 | 405 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 96 | 1 | 405 |

## teacher-home.invite

**First visit invitation** · [Light](../../design-reference/handoff/measured/light-390/teacher-home.invite.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-home.invite.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-home.invite.json)

First eligible visit adds an invitation after the hero. Enter it independently. Open the role tour over this page or dismiss just the invitation. Preserve replay in Profile.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `nav` → [profile](teacher.md#teacher-profile) (root) · sheet `alerts` · sheet `create` · `tourOpen` → [tour.01](teacher.md#teacher-tour01) (tour) · `nav` → [papers](teacher.md#teacher-papers) (root) · `nav` → [classes](teacher.md#teacher-classes) (root) · `go` → [reports](teacher.md#teacher-reports) (push) · `go` → [live](teacher.md#teacher-live) (push) · `paper` → [paper](teacher.md#teacher-paper) (push) · `go` → [import](teacher.md#teacher-import) (push) · `go` → [analytics](teacher.md#teacher-analytics) (push) · `nav` → [home](teacher.md#teacher-home) (root) · `nav` → [copilot](teacher.md#teacher-copilot) (root)

**Control handlers** · `tourDismiss` [tour.js:51](../../design-reference/tour.js#L51)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `section.screen.dash › nav.nav::before` | [M099 · left](../effects.md#m099) | 0 | 1 | 420 |
| `div.scroll › div.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `div.hero.teachHero › div.folio` | [M047 · driftPaper](../effects.md#m047) | 0 | 1 | 6000 ↻ |
| `div.folio › div.leaf` | [M048 · spreadPaper](../effects.md#m048) | 0 | 1 | 6000 ↻ |
| `div.folio › div.leaf` | [M049 · spreadPaper](../effects.md#m049) | 0 | 1 | 6000 ↻ |
| `div.folio › div.leaf` | [M050 · spreadPaper](../effects.md#m050) | 0 | 1 | 6000 ↻ |
| `div.scroll › div.firstVisit` | [M024 · guideIn](../effects.md#m024) | 250 | 1 | 550 |
| `svg › g` | [M025 · findNorth](../effects.md#m025) | 0 | 1 | 1300 |
| `span.pulseDot::before` | [M051 · liveBlink](../effects.md#m051) | 0 | 1 | 2000 ↻ |
| `span.paperState.onlineState::before` | [M051 · liveBlink](../effects.md#m051) | 0, 0 | 2 | 2000 ↻ |
| `button.on[nav:home] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.dash › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button[nav:papers]` | [M027 · js](../effects.md#m027) | 100 | 1 | 440 |
| `button[nav:classes]` | [M027 · js](../effects.md#m027) | 145 | 1 | 440 |
| `button[go:reports]` | [M027 · js](../effects.md#m027) | 190 | 1 | 440 |
| `button.monitorLink[go:live]` | [M053 · js](../effects.md#m053) | 40 | 1 | 430 |
| `button.paperTile[paper:#]` | [M053 · js](../effects.md#m053) | 76, 112, 148 | 3 | 430 |

## teacher-tour.01

**Create your first paper** · [Light](../../design-reference/handoff/measured/light-390/teacher-tour.01.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-tour.01.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-tour.01.json)

Preview `home`. Measure and spotlight `.teachHero`. “Start with a blank paper, import questions, build a JAMB mock or work with Copilot. New papers stay in drafts until you start them.” Next → Find a draft.

First step. Introduce the spotlight and coach over an inert preview.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M074 · fade](../effects.md#m074) | 0 | 1 | 300 |
| `article.coach` | [M075 · guideIn](../effects.md#m075) | 0 | 1 | 470 |
| `svg › g` | [M025 · findNorth](../effects.md#m025) | 0 | 1 | 1300 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## teacher-tour.02

**Find a draft** · [Light](../../design-reference/handoff/measured/light-390/teacher-tour.02.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-tour.02.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-tour.02.json)

Preview `papers`. Measure and spotlight `.libraryBar`. “Filter by class or search for the paper. Open an inactive paper to edit it. Stop a live exam before changing its content.” Next → Build the question set.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M100 · height](../effects.md#m100) | 0 | 1 | 500 |
| `div.spot` | [M101 · top](../effects.md#m101) | 0 | 1 | 520 |
| `article.coach` | [M102 · top](../effects.md#m102) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## teacher-tour.03

**Build the question set** · [Light](../../design-reference/handoff/measured/light-390/teacher-tour.03.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-tour.03.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-tour.03.json)

Preview `paper`. Measure and spotlight `.quickTools`. “Use the question bank or import a file. In Structure, group questions around a shared passage and set the order for each section.” Next → Check before launch.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M103 · height](../effects.md#m103) | 0 | 1 | 500 |
| `div.spot` | [M104 · top](../effects.md#m104) | 0 | 1 | 520 |
| `article.coach` | [M105 · top](../effects.md#m105) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## teacher-tour.04

**Check before launch** · [Light](../../design-reference/handoff/measured/light-390/teacher-tour.04.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-tour.04.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-tour.04.json)

Preview `paper`. Measure and spotlight `.foot`. “Add a question, mark the correct choice and preview the answer key. Start exam makes the paper available to eligible students.” Next → Plan with Copilot.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M106 · height](../effects.md#m106) | 0 | 1 | 500 |
| `div.spot` | [M084 · left](../effects.md#m084) | 0 | 1 | 520 |
| `div.spot` | [M107 · top](../effects.md#m107) | 0 | 1 | 520 |
| `div.spot` | [M086 · width](../effects.md#m086) | 0 | 1 | 500 |
| `article.coach.above` | [M108 · top](../effects.md#m108) | 0 | 1 | 430 |
| `article.coach.above › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## teacher-tour.05

**Plan with Copilot** · [Light](../../design-reference/handoff/measured/light-390/teacher-tour.05.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-tour.05.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-tour.05.json)

Preview `copilot`. Measure and spotlight `.askBox`. “Describe the subject, class and number of questions. Use Tools for a guided request. Review the draft and answers before approving.” Next → Know your class.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M109 · height](../effects.md#m109) | 0 | 1 | 500 |
| `div.spot` | [M110 · left](../effects.md#m110) | 0 | 1 | 520 |
| `div.spot` | [M111 · top](../effects.md#m111) | 0 | 1 | 520 |
| `div.spot` | [M112 · width](../effects.md#m112) | 0 | 1 | 500 |
| `article.coach.above` | [M113 · top](../effects.md#m113) | 0 | 1 | 430 |
| `article.coach.above › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## teacher-tour.06

**Know your class** · [Light](../../design-reference/handoff/measured/light-390/teacher-tour.06.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-tour.06.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-tour.06.json)

Preview `classes`. Measure and spotlight `.courseHeader`. “Switch classes along the top. Check the roster, track progress and add students when your school allows it.” Next → Support live exams.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M114 · height](../effects.md#m114) | 0 | 1 | 500 |
| `div.spot` | [M115 · left](../effects.md#m115) | 0 | 1 | 520 |
| `div.spot` | [M116 · top](../effects.md#m116) | 0 | 1 | 520 |
| `div.spot` | [M117 · width](../effects.md#m117) | 0 | 1 | 500 |
| `article.coach` | [M118 · top](../effects.md#m118) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## teacher-tour.07

**Support live exams** · [Light](../../design-reference/handoff/measured/light-390/teacher-tour.07.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-tour.07.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-tour.07.json)

Preview `live`. Measure and spotlight `.monitorHero`. “Open Live support from Home. Select a student to adjust time or resume a paused attempt. Pause all affects every active sitting.” Next → Review results.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M115 · left](../effects.md#m115) | 0 | 1 | 520 |
| `div.spot` | [M117 · width](../effects.md#m117) | 0 | 1 | 500 |
| `div.spot` | [M119 · height](../effects.md#m119) | 0 | 1 | 500 |
| `div.spot` | [M120 · top](../effects.md#m120) | 0 | 1 | 520 |
| `article.coach` | [M121 · top](../effects.md#m121) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## teacher-tour.08

**Review results** · [Light](../../design-reference/handoff/measured/light-390/teacher-tour.08.png) · [Dark](../../design-reference/handoff/measured/dark-390/teacher-tour.08.png) · [Geometry](../../design-reference/handoff/measured/light-390/teacher-tour.08.json)

Preview `profile`. Measure and spotlight `[data-a="go:reports"]`. “Open Results & grades to inspect submissions. Your school decides who can release scores. Replay the tour from Profile.” Finish → restore origin, offset and focus.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M122 · height](../effects.md#m122) | 0 | 1 | 500 |
| `div.spot` | [M123 · left](../effects.md#m123) | 0 | 1 | 520 |
| `div.spot` | [M124 · top](../effects.md#m124) | 0 | 1 | 520 |
| `div.spot` | [M125 · width](../effects.md#m125) | 0 | 1 | 500 |
| `article.coach` | [M126 · top](../effects.md#m126) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |
