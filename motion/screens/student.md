# Student · screen interactions and motion

[Motion rules](../../appmotion.md) · [Screen index](../index.md) · [Ordered tracks](student.json) · [Playback samples](../transitions.md)

Each example records one entry. Use the actual navigation intent for push, return, tab, sheet, or local update. All rows run from a common time origin. `i` begins at 0 in each group, `:#` groups numbered actions and ↻ means continuous. A negative delay starts partway through a cycle. Counts depend on the fixture. Reference paths are in the role JSON. Use the effect links for exact values and curves. The handler links below are candidate source lines. Resolve active guards from [the dispatcher](../../design-reference/actions.js#L62).

## student-home

**Good morning, Ada.** · [Light](../../design-reference/handoff/measured/light-390/student-home.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-home.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-home.json)

Root dashboard. The greeting, hero and statistics settle independently. Keep the subject mesh morphing. Cycle swaps hero contents only. Brief opens the chosen exam. The all-done variant flies in a paper plane. Follow result rows to released details or pending status.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

Procedural layer · `weave`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `nav` → [profile](student.md#student-profile) (root) · sheet `alerts` · `brief` → [brief](student.md#student-brief) (push) · `nav` → [exams](student.md#student-exams) (root) · `nav` → [results](student.md#student-results) (root) · `go` → [summary](student.md#student-summary) (push) · `score` → [score](student.md#student-score) (push) · `nav` → [home](student.md#student-home) (root)

**Control handlers** · `cycle` [actions.js:73](../../design-reference/actions.js#L73)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.scroll › div.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.hero.appear.generic` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[brief:#]` | [M021 · rise](../effects.md#m021) | 0, 0 | 2 | 450 |
| `button.cell.appear[score:#]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.on[nav:home] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `section.screen.dash › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button[nav:exams]` | [M027 · js](../effects.md#m027) | 100 | 1 | 440 |
| `button[nav:results]` | [M027 · js](../effects.md#m027) | 145 | 1 | 440 |
| `button[go:summary]` | [M027 · js](../effects.md#m027) | 190 | 1 | 440 |
| `button.cell.appear[brief:#]` | [M023 · js](../effects.md#m023) | 0, 32 | 2 | 405 |
| `button.cell.appear[score:#]` | [M023 · js](../effects.md#m023) | 64 | 1 | 405 |

## student-profile

**Profile** · [Light](../../design-reference/handoff/measured/light-390/student-profile.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-profile.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-profile.json)

Root account tab. Keep the identity, avatar, settings and grouped links together. Open the tour over this page, change theme in place, or show sign-out confirmation. Confirm sign-out → Login with no back path to the account.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · sheet `alerts` · `go` → [editMe](student.md#student-editme) (push) · `tourOpen` → [tour.01](student.md#student-tour01) (tour) · `go` → [summary](student.md#student-summary) (push) · `go` → [password](student.md#student-password) (push) · `go` → [system](student.md#student-system) (push) · `nav` → [home](student.md#student-home) (root) · `nav` → [exams](student.md#student-exams) (root) · `nav` → [results](student.md#student-results) (root) · `nav` → [profile](student.md#student-profile) (root)

**Control handlers** · `schoolCard` [room.js:150](../../design-reference/room.js#L150) · `theme` [actions.js:79](../../design-reference/actions.js#L79) · `logout` [experience.js:65](../../design-reference/experience.js#L65)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `section.screen › nav.nav::before` | [M028 · left](../effects.md#m028) | 0 | 1 | 420 |
| `div.printField › i` | [M029 · lineFloat](../effects.md#m029) | 0 − 120i | 26 | 5000 ↻ |
| `button.profilePhoto[go:editMe]` | [M030 · seal](../effects.md#m030) | 0 | 1 | 710 |
| `button.tourLaunch.replayTour[tourOpen]` | [M024 · guideIn](../effects.md#m024) | 250 | 1 | 550 |
| `svg › g` | [M025 · findNorth](../effects.md#m025) | 0 | 1 | 1300 |
| `button.cell.appear[schoolCard]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:summary]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:password]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:system]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.on[nav:profile] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `div.scroll › div.miniGroup` | [M031 · js](../effects.md#m031) | 65, 120 | 2 | 500 |

## student-editMe

**Edit profile** · [Light](../../design-reference/handoff/measured/light-390/student-editMe.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-editMe.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-editMe.json)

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

## student-password

**Password** · [Light](../../design-reference/handoff/measured/light-390/student-password.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-password.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-password.json)

Push from Profile. Reject an incorrect current password, short or unchanged password and mismatched confirmation in place. Success → Back with confirmation toast. Do not replay launch.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `savePW` [experience.js:64](../../design-reference/experience.js#L64)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## student-system

**Connection & updates** · [Light](../../design-reference/handoff/measured/light-390/student-system.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-system.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-system.json)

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

## student-exams

**My exams** · [Light](../../design-reference/handoff/measured/light-390/student-exams.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-exams.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-exams.json)

Root tab or Home shortcut. Available, In progress and Completed share one scaffold. Keep the tab pill and scroll position when switching. Tap a paper → Brief. Preserve an empty tab instead of leaving the screen.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

Procedural layer · `weave`, `weave`, `weave`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · sheet `alerts` · `brief` → [brief](student.md#student-brief) (push) · `nav` → [home](student.md#student-home) (root) · `nav` → [exams](student.md#student-exams) (root) · `nav` → [results](student.md#student-results) (root) · `nav` → [profile](student.md#student-profile) (root)

**Control handlers** · `tab` [actions.js:84](../../design-reference/actions.js#L84)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button.on[nav:exams] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.examCard[brief:#]` | [M031 · js](../effects.md#m031) | 65, 120, 175 | 3 | 500 |

## student-exams.active

**My exams** · [Light](../../design-reference/handoff/measured/light-390/student-exams.active.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-exams.active.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-exams.active.json)

Slide the segment pill to In progress. Refresh cards with answer counts and pause state. Tap a resumable sitting → Brief with the current attempt.

Segmented filter change. Keep header, dock and current scroll offset.

Procedural layer · `weave`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · sheet `alerts` · `brief` → [brief](student.md#student-brief) (push) · `nav` → [home](student.md#student-home) (root) · `nav` → [exams](student.md#student-exams) (root) · `nav` → [results](student.md#student-results) (root) · `nav` → [profile](student.md#student-profile) (root)

**Control handlers** · `tab` [actions.js:84](../../design-reference/actions.js#L84)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button.examCard[brief:#]` | [M031 · js](../effects.md#m031) | 65 | 1 | 500 |

## student-exams.done

**My exams** · [Light](../../design-reference/handoff/measured/light-390/student-exams.done.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-exams.done.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-exams.done.json)

Slide to Completed. Bring in the result rows. Score opens a released result. Pending remains visibly withheld and cannot reveal an answer key.

Segmented filter change. Keep header, dock and current scroll offset.

**Available paths** · sheet `alerts` · `score` → [score](student.md#student-score) (push) · `nav` → [home](student.md#student-home) (root) · `nav` → [exams](student.md#student-exams) (root) · `nav` → [results](student.md#student-results) (root) · `nav` → [profile](student.md#student-profile) (root)

**Control handlers** · `tab` [actions.js:84](../../design-reference/actions.js#L84)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `button.cell.appear[score:#]` | [M021 · rise](../effects.md#m021) | 80, 110, 145 | 3 | 450 |
| `button.cell.appear[score:#]` | [M023 · js](../effects.md#m023) | 0, 32, 64 | 3 | 405 |

## student-brief

**Exam briefing** · [Light](../../design-reference/handoff/measured/light-390/student-brief.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-brief.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-brief.json)

Push from Home or Exams. Show duration, questions, allowed tools and rules. A failed consent check toasts in place. Valid start or resume resets the stack into the sitting, restoring the current index. A withdrawn exam returns to Exams.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

Procedural layer · `weave`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `start` → [sit](student.md#student-sit) (root)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.planLine` | [M031 · js](../effects.md#m031) | 65, 120, 175 | 3 | 500 |

## student-sit

**Which structure controls what enters and leaves a cell?** · [Light](../../design-reference/handoff/measured/light-390/student-sit.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-sit.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-sit.json)

Enter as a root replacement. Timer, submit and action dock stay fixed while question content changes. Answer updates selection and saved state locally. Flag is local. Leave opens a sheet. Returning Home leaves the deadline active. Last Next opens submission review.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · sheet `leave` · sheet `submit` · sheet `map` · sheet `calc`

**Control handlers** · `flag` [actions.js:91](../../design-reference/actions.js#L91) · `answer` [actions.js:87](../../design-reference/actions.js#L87) · `prev` [actions.js:94](../../design-reference/actions.js#L94) · `next` [actions.js:95](../../design-reference/actions.js#L95)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `svg › path.needle` | [M034 · sweepTime](../effects.md#m034) | 0 | 1 | 60000 ↻ |
| `button.option.on[answer:#] › span.tiny` | [M035 · pop](../effects.md#m035) | 0 | 1 | 290 |
| `section.screen.sitting › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.option[answer:#]` | [M036 · js](../effects.md#m036) | 60, 126, 159 | 3 | 330 |
| `button.option.on[answer:#]` | [M036 · js](../effects.md#m036) | 93 | 1 | 330 |

## student-sit.figure

**What is the shape of the molecule shown?** · [Light](../../design-reference/handoff/measured/light-390/student-sit.figure.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-sit.figure.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-sit.figure.json)

Stay inside the same sitting. Show the reference inline, expand the figure into a reading sheet and zoom between 75% and 300% by 25%. Closing preserves the answer and current question.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · sheet `leave` · sheet `submit` · sheet `read` · sheet `map` · sheet `calc`

**Control handlers** · `flag` [actions.js:91](../../design-reference/actions.js#L91) · `reader` [actions.js:88](../../design-reference/actions.js#L88) · `answer` [actions.js:87](../../design-reference/actions.js#L87) · `prev` [actions.js:94](../../design-reference/actions.js#L94) · `next` [actions.js:95](../../design-reference/actions.js#L95)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `svg › path.needle` | [M034 · sweepTime](../effects.md#m034) | 0 | 1 | 60000 ↻ |
| `section.screen.sitting › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.option[answer:#]` | [M036 · js](../effects.md#m036) | 60 + 33i | 4 | 330 |

## student-sit.passage

**Which factor did the class keep constant?** · [Light](../../design-reference/handoff/measured/light-390/student-sit.passage.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-sit.passage.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-sit.passage.json)

Keep text and figure controls with the question. Change the reference locally with a reader reveal. Expand to a sheet. Reset magnification on every open. Keep the clock live.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · sheet `leave` · sheet `submit` · sheet `read` · sheet `map` · sheet `calc`

**Control handlers** · `flag` [actions.js:91](../../design-reference/actions.js#L91) · `answer` [actions.js:87](../../design-reference/actions.js#L87) · `prev` [actions.js:94](../../design-reference/actions.js#L94) · `next` [actions.js:95](../../design-reference/actions.js#L95)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `svg › path.needle` | [M034 · sweepTime](../effects.md#m034) | 0 | 1 | 60000 ↻ |
| `section.screen.sitting › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.option[answer:#]` | [M036 · js](../effects.md#m036) | 60 + 33i | 4 | 330 |

## student-sit.jamb

**Choose the word closest in meaning to “concise”.** · [Light](../../design-reference/handoff/measured/light-390/student-sit.jamb.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-sit.jamb.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-sit.jamb.json)

Use a horizontal subject strip. Display answered/total by subject. Choose the first unanswered question in the subject or its first question. Re-selecting the current subject does nothing. Center the active pill, then shift the stem and options.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · sheet `leave` · sheet `submit` · sheet `map` · sheet `calc`

**Control handlers** · `subject` [room.js:146](../../design-reference/room.js#L146) · `flag` [actions.js:91](../../design-reference/actions.js#L91) · `answer` [actions.js:87](../../design-reference/actions.js#L87) · `prev` [actions.js:94](../../design-reference/actions.js#L94) · `next` [actions.js:95](../../design-reference/actions.js#L95)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `svg › path.needle` | [M034 · sweepTime](../effects.md#m034) | 0 | 1 | 60000 ↻ |
| `button.option.on[answer:#] › span.tiny` | [M035 · pop](../effects.md#m035) | 0 | 1 | 290 |
| `section.screen.sitting › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.option[answer:#]` | [M036 · js](../effects.md#m036) | 60, 126, 159 | 3 | 330 |
| `button.option.on[answer:#]` | [M036 · js](../effects.md#m036) | 93 | 1 | 330 |

## student-sit.paused

**Biology** · [Light](../../design-reference/handoff/measured/light-390/student-sit.paused.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-sit.paused.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-sit.paused.json)

Replace the sitting body with the breathing pause display. Freeze remaining time. Request resume once, then show waiting. Block answer actions. Restore the same question on authorised resume. Home remains available.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `nav` → [home](student.md#student-home) (root)

**Control handlers** · `requestResume` [room.js:142](../../design-reference/room.js#L142)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.pauseArt › i` | [M037 · breatheHold](../effects.md#m037) | 0 − 150i | 14 | 3000 ↻ |
| `div.pauseArt › span` | [M038 · seal](../effects.md#m038) | 0 | 1 | 860 |
| `section.screen.hold › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |

## student-sit.map

**Question map** · [Light](../../design-reference/handoff/measured/light-390/student-sit.map.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-sit.map.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-sit.map.json)

Open over the sitting. Filter by status by replacing the map content. Pick a number to close and shift to that question. Opening submission replaces the sheet. Do not push a new route.

Layer over the settled parent. Only the new overlay tracks are listed.

**Available paths** · sheet `submit`

**Control handlers** · `mapFilter` [room.js:149](../../design-reference/room.js#L149) · `jump` [actions.js:93](../../design-reference/actions.js#L93)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › div.tabs` | [M012 · js](../effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › div.mapBody` | [M012 · js](../effects.md#m012) | 147 | 1 | 450 |
| `button.primary[sheet:submit]` | [M012 · js](../effects.md#m012) | 183 | 1 | 450 |

## student-sit.calc

**Calculator** · [Light](../../design-reference/handoff/measured/light-390/student-sit.calc.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-sit.calc.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-sit.calc.json)

Open only when allowed. Keep the clock running and preserve the current question. Animate a pressed key independently from the display. Preserve per-sitting calculator state. Exclude calculation history.

Layer over the settled parent. Only the new overlay tracks are listed.

**Control handlers** · `key` [actions.js:90](../../design-reference/actions.js#L90)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `button.functionKey[key:C]` | [M039 · rise](../effects.md#m039) | 0 | 1 | 480 |
| `button.functionKey[key:±]` | [M039 · rise](../effects.md#m039) | 0 | 1 | 480 |
| `button.functionKey[key:%]` | [M039 · rise](../effects.md#m039) | 0 | 1 | 480 |
| `button.operator[key:÷]` | [M039 · rise](../effects.md#m039) | 0 | 1 | 480 |
| `button[key:#]` | [M039 · rise](../effects.md#m039) | 40, 40, 40, 80, 80, 80, 120, 120, 120, 160 | 10 | 480 |
| `button.operator[key:×]` | [M039 · rise](../effects.md#m039) | 40 | 1 | 480 |
| `button.operator[key:−]` | [M039 · rise](../effects.md#m039) | 80 | 1 | 480 |
| `button.operator[key:+]` | [M039 · rise](../effects.md#m039) | 120 | 1 | 480 |
| `button[key:.]` | [M039 · rise](../effects.md#m039) | 160 | 1 | 480 |
| `button[key:⌫]` | [M039 · rise](../effects.md#m039) | 160 | 1 | 480 |
| `button.equals[key:=]` | [M039 · rise](../effects.md#m039) | 160 | 1 | 480 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `div.calculatorFace` | [M012 · js](../effects.md#m012) | 111 | 1 | 450 |

## student-sit.submit

**Ready to submit?** · [Light](../../design-reference/handoff/measured/light-390/student-sit.submit.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-sit.submit.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-sit.submit.json)

Review answered, blank and flagged totals, plus each section when present. Review questions replaces the sheet with the map. Confirm once, then replace the sitting with the receipt after acceptance.

Layer over the settled parent. Only the new overlay tracks are listed.

**Available paths** · `submit` → [finished](student.md#student-finished) (root) · sheet `map`

**Control handlers** · `mapFilter` [room.js:149](../../design-reference/room.js#L149)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › div.reviewPaper` | [M012 · js](../effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › p.irreversible` | [M012 · js](../effects.md#m012) | 147 | 1 | 450 |
| `button.primary[submit]` | [M012 · js](../effects.md#m012) | 183 | 1 | 450 |
| `button.flatAction[sheet:map]` | [M012 · js](../effects.md#m012) | 219 | 1 | 450 |

## student-finished

**Paper submitted.** · [Light](../../design-reference/handoff/measured/light-390/student-finished.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-finished.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-finished.json)

Root receipt after submission. Animate the stamp, receipt and rows. Branch on result release. Show the score only when released. Results and Home reset the stack. The sitting cannot be reopened with Back.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `score` → [score](student.md#student-score) (push) · `nav` → [home](student.md#student-home) (root)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.stampBox › i` | [M040 · sendSpark](../effects.md#m040) | 150 + 15i | 26 | 960 |
| `div.stampBox › div` | [M038 · seal](../effects.md#m038) | 0 | 1 | 860 |
| `svg › path` | [M041 · checkIn](../effects.md#m041) | 370 | 1 | 580 |
| `div.receiptContent › div.receiptCard` | [M042 · printReceipt](../effects.md#m042) | 110 | 1 | 770 |
| `div.answerStrip › i.yes` | [M043 · grow](../effects.md#m043) | 160, 194 | 2 | 500 |
| `div.answerStrip › i.no` | [M043 · grow](../effects.md#m043) | 177, 211.0, 228 | 3 | 500 |
| `section.screen.receipt › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `div.receiptContent › div.stampBox` | [M031 · js](../effects.md#m031) | 65 | 1 | 500 |
| `div.receiptCard › div.receiptRow` | [M031 · js](../effects.md#m031) | 120, 175, 230 | 3 | 500 |

## student-finished.timeout

**Time’s up.** · [Light](../../design-reference/handoff/measured/light-390/student-finished.timeout.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-finished.timeout.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-finished.timeout.json)

Use the same receipt choreography with timeout copy. Deadline expiry bypasses confirmation. Resolve a simultaneous manual submission exactly once. Use the forced-submit variant for an invigilator termination.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `score` → [score](student.md#student-score) (push) · `nav` → [home](student.md#student-home) (root)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.stampBox › i` | [M040 · sendSpark](../effects.md#m040) | 150 + 15i | 26 | 960 |
| `div.stampBox › div` | [M038 · seal](../effects.md#m038) | 0 | 1 | 860 |
| `div.receiptContent › div.receiptCard` | [M042 · printReceipt](../effects.md#m042) | 110 | 1 | 770 |
| `div.answerStrip › i.yes` | [M043 · grow](../effects.md#m043) | 160, 194 | 2 | 500 |
| `div.answerStrip › i.no` | [M043 · grow](../effects.md#m043) | 177, 211.0, 228 | 3 | 500 |
| `section.screen.receipt › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `div.receiptContent › div.stampBox` | [M031 · js](../effects.md#m031) | 65 | 1 | 500 |
| `div.receiptCard › div.receiptRow` | [M031 · js](../effects.md#m031) | 120, 175, 230 | 3 | 500 |

## student-results

**My results** · [Light](../../design-reference/handoff/measured/light-390/student-results.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-results.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-results.json)

Root transcript. Count the released average up and stagger meter strokes and rows. Keep pending items separate. Academic standing opens Summary. Select a released paper for Score.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · sheet `alerts` · `go` → [summary](student.md#student-summary) (push) · `score` → [score](student.md#student-score) (push) · `nav` → [home](student.md#student-home) (root) · `nav` → [exams](student.md#student-exams) (root) · `nav` → [results](student.md#student-results) (root) · `nav` → [profile](student.md#student-profile) (root)

**Control handlers** · `tab` [actions.js:84](../../design-reference/actions.js#L84)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `svg › path` | [M044 · meter](../effects.md#m044) | 0 + 12i | 53 | 370 |
| `svg › path` | [M045 · meter](../effects.md#m045) | 636 + 12i | 8 | 370 |
| `div.progress › span` | [M046 · grow](../effects.md#m046) | 0, 0, 0 | 3 | 600 |
| `button.on[nav:results] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |

## student-summary

**Academic standing** · [Light](../../design-reference/handoff/measured/light-390/student-summary.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-summary.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-summary.json)

Push academic standing from Home, Results or Profile. Show term-level statistics and released subjects. Preserve the caller and return offset on Back.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `score` → [score](student.md#student-score) (push)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[score:#]` | [M021 · rise](../effects.md#m021) | 110, 145, 0 | 3 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.miniGroup.termSheet` | [M031 · js](../effects.md#m031) | 65 | 1 | 500 |
| `button.cell.appear[score:#]` | [M023 · js](../effects.md#m023) | 0, 32, 64 | 3 | 405 |

## student-score

**Result slip** · [Light](../../design-reference/handoff/measured/light-390/student-score.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-score.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-score.json)

Push the selected result. Show only authorised detail. An allowed question opens a review sheet with the answer, explanation and available passage or image. Close returns to the same row.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `review` [actions.js:98](../../design-reference/actions.js#L98), [faculty.js:189](../../design-reference/faculty.js#L189), [room.js:151](../../design-reference/room.js#L151)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `div.receiptCard.resultReview` | [M042 · printReceipt](../effects.md#m042) | 110 | 1 | 770 |
| `div.answerStrip › i.yes` | [M043 · grow](../effects.md#m043) | 160, 194 | 2 | 500 |
| `div.answerStrip › i.no` | [M043 · grow](../effects.md#m043) | 177, 211.0, 228 | 3 | 500 |
| `button.cell.appear[review:#]` | [M021 · rise](../effects.md#m021) | 110, 145, 0, 0, 0 | 5 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.receiptCard.resultReview` | [M031 · js](../effects.md#m031) | 65 | 1 | 500 |
| `button.cell.appear[review:#]` | [M023 · js](../effects.md#m023) | 0 + 32i | 5 | 405 |

## student-home.invite

**First visit invitation** · [Light](../../design-reference/handoff/measured/light-390/student-home.invite.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-home.invite.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-home.invite.json)

First eligible visit adds an invitation after the hero. Enter it independently. Open the role tour over this page or dismiss just the invitation. Preserve replay in Profile.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `nav` → [profile](student.md#student-profile) (root) · sheet `alerts` · `brief` → [brief](student.md#student-brief) (push) · `tourOpen` → [tour.01](student.md#student-tour01) (tour) · `nav` → [exams](student.md#student-exams) (root) · `nav` → [results](student.md#student-results) (root) · `go` → [summary](student.md#student-summary) (push) · `score` → [score](student.md#student-score) (push) · `nav` → [home](student.md#student-home) (root)

**Control handlers** · `cycle` [actions.js:73](../../design-reference/actions.js#L73) · `tourDismiss` [tour.js:51](../../design-reference/tour.js#L51)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.scroll › div.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.hero.appear.generic` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `div.scroll › div.firstVisit` | [M024 · guideIn](../effects.md#m024) | 250 | 1 | 550 |
| `svg › g` | [M025 · findNorth](../effects.md#m025) | 0 | 1 | 1300 |
| `button.cell.appear[brief:#]` | [M021 · rise](../effects.md#m021) | 0, 0 | 2 | 450 |
| `button.cell.appear[score:#]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.on[nav:home] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `section.screen.dash › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button[nav:exams]` | [M027 · js](../effects.md#m027) | 100 | 1 | 440 |
| `button[nav:results]` | [M027 · js](../effects.md#m027) | 145 | 1 | 440 |
| `button[go:summary]` | [M027 · js](../effects.md#m027) | 190 | 1 | 440 |
| `button.cell.appear[brief:#]` | [M023 · js](../effects.md#m023) | 0, 32 | 2 | 405 |
| `button.cell.appear[score:#]` | [M023 · js](../effects.md#m023) | 64 | 1 | 405 |

## student-tour.01

**Your exam desk** · [Light](../../design-reference/handoff/measured/light-390/student-tour.01.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-tour.01.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-tour.01.json)

Preview `home`. Measure and spotlight `.generic,.clearSky`. “Home shows the next paper you can take. If you’ve finished everything, you’ll see your latest results instead.” Next → Find your papers.

First step. Introduce the spotlight and coach over an inert preview.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M074 · fade](../effects.md#m074) | 0 | 1 | 300 |
| `article.coach` | [M075 · guideIn](../effects.md#m075) | 0 | 1 | 470 |
| `svg › g` | [M025 · findNorth](../effects.md#m025) | 0 | 1 | 1300 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## student-tour.02

**Find your papers** · [Light](../../design-reference/handoff/measured/light-390/student-tour.02.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-tour.02.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-tour.02.json)

Preview `exams`. Measure and spotlight `.tabs`. “Switch between available, in progress and completed exams. Open an unfinished paper to continue where you left off.” Next → Before you start.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M077 · height](../effects.md#m077) | 0 | 1 | 500 |
| `div.spot` | [M078 · top](../effects.md#m078) | 0 | 1 | 520 |
| `article.coach` | [M079 · top](../effects.md#m079) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## student-tour.03

**Before you start** · [Light](../../design-reference/handoff/measured/light-390/student-tour.03.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-tour.03.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-tour.03.json)

Preview `brief`. Measure and spotlight `.briefHero`. “Check the time limit, question count and calculator rules. The timer starts when you accept the instructions and start the exam.” Next → Watch the clock.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M080 · height](../effects.md#m080) | 0 | 1 | 500 |
| `div.spot` | [M081 · top](../effects.md#m081) | 0 | 1 | 520 |
| `article.coach` | [M082 · top](../effects.md#m082) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## student-tour.04

**Watch the clock** · [Light](../../design-reference/handoff/measured/light-390/student-tour.04.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-tour.04.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-tour.04.json)

Preview `sit`. Measure and spotlight `.examHead`. “This is a practice view. During a real exam the timer counts down, and the paper submits automatically at zero.” Next → Move between questions.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M083 · height](../effects.md#m083) | 0 | 1 | 500 |
| `div.spot` | [M084 · left](../effects.md#m084) | 0 | 1 | 520 |
| `div.spot` | [M085 · top](../effects.md#m085) | 0 | 1 | 520 |
| `div.spot` | [M086 · width](../effects.md#m086) | 0 | 1 | 500 |
| `article.coach` | [M087 · top](../effects.md#m087) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## student-tour.05

**Move between questions** · [Light](../../design-reference/handoff/measured/light-390/student-tour.05.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-tour.05.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-tour.05.json)

Preview `sit`. Measure and spotlight `.examDock`. “Use the grid to jump to a question. The calculator appears here when allowed. Flag tricky questions and review them before submitting.” Next → See your progress.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M084 · left](../effects.md#m084) | 0 | 1 | 520 |
| `div.spot` | [M086 · width](../effects.md#m086) | 0 | 1 | 500 |
| `div.spot` | [M088 · height](../effects.md#m088) | 0 | 1 | 500 |
| `div.spot` | [M089 · top](../effects.md#m089) | 0 | 1 | 520 |
| `article.coach.above` | [M090 · top](../effects.md#m090) | 0 | 1 | 430 |
| `article.coach.above › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## student-tour.06

**See your progress** · [Light](../../design-reference/handoff/measured/light-390/student-tour.06.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-tour.06.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-tour.06.json)

Preview `results`. Measure and spotlight `.performance`. “Results shows your term average. Only released scores count. Open a paper to review answers when your school allows it.” Next → Make it yours.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M091 · height](../effects.md#m091) | 0 | 1 | 500 |
| `div.spot` | [M092 · left](../effects.md#m092) | 0 | 1 | 381.078 |
| `div.spot` | [M093 · top](../effects.md#m093) | 0 | 1 | 520 |
| `div.spot` | [M094 · width](../effects.md#m094) | 0 | 1 | 373.852 |
| `article.coach` | [M095 · top](../effects.md#m095) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## student-tour.07

**Make it yours** · [Light](../../design-reference/handoff/measured/light-390/student-tour.07.png) · [Dark](../../design-reference/handoff/measured/dark-390/student-tour.07.png) · [Geometry](../../design-reference/handoff/measured/light-390/student-tour.07.json)

Preview `profile`. Measure and spotlight `.profileTop`. “Edit your name and photo here. Scroll down to change your password, choose dark mode or take this tour again.” Finish → restore origin, offset and focus.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M092 · left](../effects.md#m092) | 0 | 1 | 381.078 |
| `div.spot` | [M094 · width](../effects.md#m094) | 0 | 1 | 373.852 |
| `div.spot` | [M096 · height](../effects.md#m096) | 0 | 1 | 500 |
| `div.spot` | [M097 · top](../effects.md#m097) | 0 | 1 | 520 |
| `article.coach` | [M098 · top](../effects.md#m098) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |
