# Admin · screen interactions and motion

[Motion rules](../../appmotion.md) · [Screen index](../index.md) · [Ordered tracks](admin.json) · [Playback samples](../transitions.md)

Each example records one entry. Use the actual navigation intent for push, return, tab, sheet, or local update. All rows run from a common time origin. `i` begins at 0 in each group, `:#` groups numbered actions and ↻ means continuous. A negative delay starts partway through a cycle. Counts depend on the fixture. Reference paths are in the role JSON. Use the effect links for exact values and curves. The handler links below are candidate source lines. Resolve active guards from [the dispatcher](../../design-reference/actions.js#L62).

## admin-home

**Good morning, Ife.** · [Light](../../design-reference/handoff/measured/light-390/admin-home.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-home.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-home.json)

School dashboard. Bring the orbit in behind the controls, then cascade metrics, shortcuts and recent activity. Access, support, papers, people, admissions and reports are separate destinations. The bell pushes Activity logs.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

Procedural layer · `adOrbit`. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `nav` → [profile](admin.md#admin-profile) (root) · `activityFeed` → [logs](admin.md#admin-logs) (push) · `go` → [cloud](admin.md#admin-cloud) (push) · `go` → [live](admin.md#admin-live) (push) · `go` → [entrance](admin.md#admin-entrance) (push) · `go` → [reports](admin.md#admin-reports) (push) · `go` → [analytics](admin.md#admin-analytics) (push) · `go` → [logs](admin.md#admin-logs) (push) · `go` → [pendingList](admin.md#admin-pendinglist) (push) · `go` → [decisions](admin.md#admin-decisions) (push) · `go` → [warnings](admin.md#admin-warnings) (push) · `nav` → [papers](admin.md#admin-papers) (root) · `paper` → [paper](admin.md#admin-paper) (push) · `nav` → [people](admin.md#admin-people) (root) · `staffList` → [people](admin.md#admin-people) (root) · `go` → [classSetup](admin.md#admin-classsetup) (push) · `nav` → [home](admin.md#admin-home) (root) · `nav` → [copilot](admin.md#admin-copilot) (root)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.adSignal::before` | [M062 · adPing](../effects.md#m062) | 0 | 1 | 2750 ↻ |
| `button.cell.appear[go:pendingList]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:decisions]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:warnings]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0, 0, 0 | 3 | 2750 ↻ |
| `button.on[nav:home] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.dash › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.adShortcut[go:live]` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `button.adShortcut[go:entrance]` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `button.adShortcut[go:reports]` | [M063 · js](../effects.md#m063) | 76 | 1 | 475 |
| `button.adShortcut[go:analytics]` | [M063 · js](../effects.md#m063) | 114 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 152 | 1 | 475 |
| `button.adPaper[paper:#]` | [M063 · js](../effects.md#m063) | 190, 228, 266 | 3 | 475 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 304 | 1 | 475 |

## admin-profile

**Profile** · [Light](../../design-reference/handoff/measured/light-390/admin-profile.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-profile.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-profile.json)

Root identity and school tools. Group management, reports, settings and cloud links. Every detail returns to this offset. The replay control opens the admin walkthrough over Profile. Sign out through the confirmation sheet.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `activityFeed` → [logs](admin.md#admin-logs) (push) · `go` → [editMe](admin.md#admin-editme) (push) · `tourOpen` → [tour.01](admin.md#admin-tour01) (tour) · `go` → [settings](admin.md#admin-settings) (push) · `go` → [cloud](admin.md#admin-cloud) (push) · `go` → [entrance](admin.md#admin-entrance) (push) · `go` → [live](admin.md#admin-live) (push) · `go` → [attempts](admin.md#admin-attempts) (push) · `go` → [reports](admin.md#admin-reports) (push) · `go` → [analytics](admin.md#admin-analytics) (push) · `go` → [usage](admin.md#admin-usage) (push) · `go` → [warnings](admin.md#admin-warnings) (push) · `go` → [logs](admin.md#admin-logs) (push) · `go` → [billing](admin.md#admin-billing) (push) · `go` → [backups](admin.md#admin-backups) (push) · `go` → [password](admin.md#admin-password) (push) · `go` → [memory](admin.md#admin-memory) (push) · `go` → [system](admin.md#admin-system) (push) · `nav` → [home](admin.md#admin-home) (root) · `nav` → [papers](admin.md#admin-papers) (root) · `nav` → [copilot](admin.md#admin-copilot) (root) · `nav` → [people](admin.md#admin-people) (root) · `nav` → [profile](admin.md#admin-profile) (root)

**Control handlers** · `theme` [actions.js:79](../../design-reference/actions.js#L79) · `logout` [experience.js:65](../../design-reference/experience.js#L65)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `section.screen › nav.nav::before` | [M054 · left](../effects.md#m054) | 0 | 1 | 420 |
| `button.adIdentity[go:editMe]::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `button.tourLaunch.replayTour[tourOpen]` | [M024 · guideIn](../effects.md#m024) | 250 | 1 | 550 |
| `svg › g` | [M025 · findNorth](../effects.md#m025) | 0 | 1 | 1300 |
| `button.cell.appear[go:settings]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:cloud]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0 | 1 | 2750 ↻ |
| `button.cell.appear[go:entrance]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:live]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `button.cell.appear[go:attempts]` | [M021 · rise](../effects.md#m021) | 145 | 1 | 450 |
| `button.cell.appear[go:reports]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:analytics]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:usage]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:warnings]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `button.cell.appear[go:logs]` | [M021 · rise](../effects.md#m021) | 145 | 1 | 450 |
| `button.cell.appear[go:billing]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:backups]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:password]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:memory]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `button.cell.appear[go:system]` | [M021 · rise](../effects.md#m021) | 145 | 1 | 450 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `button.on[nav:profile] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.toggle[theme]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `button.adIdentity[go:editMe]` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 38, 76, 114 | 3 | 475 |

## admin-editMe

**Edit profile** · [Light](../../design-reference/handoff/measured/light-390/admin-editMe.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-editMe.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-editMe.json)

Push from Profile. Pick or remove a photo locally. Validate the name and contact details. Save returns through Back to the original offset and shows Profile updated. Cancel preserves prior values.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `choosePic` [studio.js:54](../../design-reference/studio.js#L54) · `removePic` [studio.js:55](../../design-reference/studio.js#L55) · `saveMe` [studio.js:56](../../design-reference/studio.js#L56)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `#photo › span.avatar` | [M032 · seal](../effects.md#m032) | 0 | 1 | 570 |
| `div.adList › div.cell.appear` | [M021 · rise](../effects.md#m021) | 0, 45 | 2 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |

## admin-password

**Password** · [Light](../../design-reference/handoff/measured/light-390/admin-password.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-password.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-password.json)

Push from Profile. Reject an incorrect current password, short or unchanged password and mismatched confirmation in place. Success → Back with confirmation toast. Do not replay launch.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `savePW` [experience.js:64](../../design-reference/experience.js#L64)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |

## admin-system

**Connection & updates** · [Light](../../design-reference/handoff/measured/light-390/admin-system.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-system.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-system.json)

Connection and updates. Open school access, desktop import or backups as child screens. Keep transient connection and update feedback separate from school settings.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [cloud](admin.md#admin-cloud) (push) · `go` → [importStatus](admin.md#admin-importstatus) (push) · `go` → [backups](admin.md#admin-backups) (push)

**Control handlers** · `update` [studio.js:64](../../design-reference/studio.js#L64)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0 | 1 | 2750 ↻ |
| `button.cell.appear[go:cloud]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:importStatus]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:backups]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[update]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 38, 76 | 2 | 475 |

## admin-people

**People** · [Light](../../design-reference/handoff/measured/light-390/admin-people.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-people.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-people.json)

Students tab of the directory. Search and filters change rows locally. Switch role lists using the tab entrance, resetting the directory filters. Tap a person → Member. Add → Member form. Approvals and progression open details.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `newPerson` → [memberForm](admin.md#admin-memberform) (push) · `go` → [pendingList](admin.md#admin-pendinglist) (push) · `personOpen` → [member](admin.md#admin-member) (push) · `go` → [progression](admin.md#admin-progression) (push) · `nav` → [home](admin.md#admin-home) (root) · `nav` → [papers](admin.md#admin-papers) (root) · `nav` → [copilot](admin.md#admin-copilot) (root) · `nav` → [people](admin.md#admin-people) (root) · `nav` → [profile](admin.md#admin-profile) (root)

**Control handlers** · `peopleMode` [directory.js:79](../../design-reference/directory.js#L79) · `peopleFilters` [directory.js:80](../../design-reference/directory.js#L80)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `button.on[nav:people] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.adStrip[go:pendingList]` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `button.adPerson[personOpen:#]` | [M063 · js](../effects.md#m063) | 38 + 38i | 4 | 475 |

## admin-people.teacher

**People** · [Light](../../design-reference/handoff/measured/light-390/admin-people.teacher.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-people.teacher.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-people.teacher.json)

Keep the directory shell. Switch into teachers with a vertical entry and fresh list cascade. Member details include teaching assignments. Add opens the teacher form.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `newPerson` → [memberForm](admin.md#admin-memberform) (push) · `personOpen` → [member](admin.md#admin-member) (push) · `nav` → [home](admin.md#admin-home) (root) · `nav` → [papers](admin.md#admin-papers) (root) · `nav` → [copilot](admin.md#admin-copilot) (root) · `nav` → [people](admin.md#admin-people) (root) · `nav` → [profile](admin.md#admin-profile) (root)

**Control handlers** · `peopleMode` [directory.js:79](../../design-reference/directory.js#L79) · `peopleFilters` [directory.js:80](../../design-reference/directory.js#L80)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `button.on[nav:people] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.adPerson[personOpen:#]` | [M063 · js](../effects.md#m063) | 0, 38, 76 | 3 | 475 |

## admin-people.admin

**People** · [Light](../../design-reference/handoff/measured/light-390/admin-people.admin.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-people.admin.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-people.admin.json)

Switch the directory to administrators. Clear teacher filters. Administrator rows lead to the same member detail route scoped to this role.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `newPerson` → [memberForm](admin.md#admin-memberform) (push) · `personOpen` → [member](admin.md#admin-member) (push) · `nav` → [home](admin.md#admin-home) (root) · `nav` → [papers](admin.md#admin-papers) (root) · `nav` → [copilot](admin.md#admin-copilot) (root) · `nav` → [people](admin.md#admin-people) (root) · `nav` → [profile](admin.md#admin-profile) (root)

**Control handlers** · `peopleMode` [directory.js:79](../../design-reference/directory.js#L79)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `button.on[nav:people] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.adPerson[personOpen:#]` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |

## admin-member

**Student** · [Light](../../design-reference/handoff/measured/light-390/admin-member.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-member.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-member.json)

Open a selected account from directory or ranking. Choose Edit to push the role-specific form. Preserve directory context on return. Open an available script in Report. Class reassignment requires the appropriate action.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `viewScript` → [report](admin.md#admin-report) (push) · `moveMember` → [progression](admin.md#admin-progression) (push) · `editMember` → [memberForm](admin.md#admin-memberform) (push)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `button.adScore[viewScript:#]` | [M063 · js](../effects.md#m063) | 38 + 38i | 4 | 475 |

## admin-memberForm

**Add student** · [Light](../../design-reference/handoff/measured/light-390/admin-memberForm.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-memberForm.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-memberForm.json)

Add or edit a student. Keep unsaved fields local. Validation uses feedback in place. On success return to the caller. A pending student resets to People with a sent-for-approval message.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `photoPerson` [directory.js:85](../../design-reference/directory.js#L85) · `storeMember` [directory.js:86](../../design-reference/directory.js#L86)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-memberForm.teacher

**Add teacher** · [Light](../../design-reference/handoff/measured/light-390/admin-memberForm.teacher.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-memberForm.teacher.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-memberForm.teacher.json)

Reuse the member form with teacher assignment rows. Add or remove course rows without a route transition. Save validates and returns to the selected directory or member.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `photoPerson` [directory.js:85](../../design-reference/directory.js#L85) · `addCourse` [directory.js:87](../../design-reference/directory.js#L87) · `dropCourse` [directory.js:88](../../design-reference/directory.js#L88) · `storeMember` [directory.js:86](../../design-reference/directory.js#L86)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-memberForm.admin

**Add admin** · [Light](../../design-reference/handoff/measured/light-390/admin-memberForm.admin.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-memberForm.admin.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-memberForm.admin.json)

Use administrator-specific account fields. Validate and save through the authorised account flow. Back discards local edits and restores the opening screen.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `photoPerson` [directory.js:85](../../design-reference/directory.js#L85) · `storeMember` [directory.js:86](../../design-reference/directory.js#L86)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-pendingList

**Approvals** · [Light](../../design-reference/handoff/measured/light-390/admin-pendingList.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-pendingList.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-pendingList.json)

Review pending students. Inspect an applicant in a sheet. Select one or many, review approval or rejection, then update the current list and counts. Never select unseen rows after filtering.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `pendingAll` [directory.js:104](../../design-reference/directory.js#L104) · `pendingInfo` [directory.js:103](../../design-reference/directory.js#L103) · `pendingAction` [directory.js:106](../../design-reference/directory.js#L106)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[pendingInfo:#]` | [M021 · rise](../effects.md#m021) | 45, 45 | 2 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adCase` | [M063 · js](../effects.md#m063) | 0, 38 | 2 | 475 |

## admin-progression

**Progression** · [Light](../../design-reference/handoff/measured/light-390/admin-progression.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-progression.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-progression.json)

Choose originating class, destination and learners. Selection is local. Present a review sheet before applying. Return to the directory after the confirmed change.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `allStudents` [directory.js:110](../../design-reference/directory.js#L110), [faculty.js:177](../../design-reference/faculty.js#L177) · `reviewMoves` [directory.js:110](../../design-reference/directory.js#L110), [faculty.js:178](../../design-reference/faculty.js#L178)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-cloud

**Manage access** · [Light](../../design-reference/handoff/measured/light-390/admin-cloud.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-cloud.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-cloud.json)

Manage school access. A power or role toggle opens a scoped pause or restore confirmation. Do not flip the switch on initial tap. Notice editing uses a separate sheet. Billing, backups and desktop import push details.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [billing](admin.md#admin-billing) (push) · `go` → [backups](admin.md#admin-backups) (push) · `go` → [importStatus](admin.md#admin-importstatus) (push)

**Control handlers** · `power` [principal.js:111](../../design-reference/principal.js#L111) · `noticeDialog` [principal.js:119](../../design-reference/principal.js#L119) · `copyId` [principal.js:121](../../design-reference/principal.js#L121)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `svg › path` | [M064 · adDial](../effects.md#m064) | 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200, 210, 220, 230, 240, 250, 260, 270, 280, 290, 300, 310, 320, 330, 340, 350.0, 360, 370, 380, 390, 400, 410.0, 420, 430, 440, 450, 460, 470.0, 480, 490, 500, 510, 520, 530, 540, 550, 560, 570.0, 580, 0 | 60 | 580 |
| `button.cell.appear[noticeDialog]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[copyId]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:billing]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:backups]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:importStatus]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adCard` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 38, 76 | 2 | 475 |

## admin-cloud.pause

**Pause teacher access?** · [Light](../../design-reference/handoff/measured/light-390/admin-cloud.pause.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-cloud.pause.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-cloud.pause.json)

Admin confirmation above Manage access. Explain who loses access and retain administrator access. Cancel dismisses without mutation. Confirm closes, refreshes in place, shows feedback and pulses the main power control.

Layer over the settled parent. Only the new overlay tracks are listed.

**Control handlers** · `setPower` [principal.js:115](../../design-reference/principal.js#L115)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `section.sheet › span.adSeal` | [M065 · adPop](../effects.md#m065) | 0 | 1 | 560 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › span.adSeal` | [M012 · js](../effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › p` | [M012 · js](../effects.md#m012) | 147 | 1 | 450 |
| `button.primary[setPower:#]` | [M012 · js](../effects.md#m012) | 183 | 1 | 450 |
| `section.sheet › div.gap` | [M012 · js](../effects.md#m012) | 219 | 1 | 450 |
| `button.secondary[close]` | [M012 · js](../effects.md#m012) | 255 | 1 | 450 |

## admin-importStatus

**Desktop import** · [Light](../../design-reference/handoff/measured/light-390/admin-importStatus.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-importStatus.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-importStatus.json)

Inspect the desktop change queue. Confirm import opens the sync sheet. Preserve the queue on cancel or failure. Only show completion after a real sync acknowledgement.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · sheet `sync`

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `div.adList › div.cell.appear` | [M021 · rise](../effects.md#m021) | 0, 45 | 2 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |

## admin-settings

**School settings** · [Light](../../design-reference/handoff/measured/light-390/admin-settings.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-settings.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-settings.json)

School settings hub. Push school identity, academics, permission rules, grading, release controls, delegates, provider and cloud maintenance. Back restores the hub offset.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [identity](admin.md#admin-identity) (push) · `go` → [classSetup](admin.md#admin-classsetup) (push) · `go` → [subjects](admin.md#admin-subjects) (push) · `go` → [grading](admin.md#admin-grading) (push) · `go` → [releases](admin.md#admin-releases) (push) · `go` → [rules](admin.md#admin-rules) (push) · `go` → [delegates](admin.md#admin-delegates) (push) · `go` → [provider](admin.md#admin-provider) (push) · `go` → [backups](admin.md#admin-backups) (push) · `go` → [importStatus](admin.md#admin-importstatus) (push) · `go` → [storage](admin.md#admin-storage) (push)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.adIdentity[go:identity]::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `button.cell.appear[go:classSetup]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:subjects]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:grading]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:releases]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `button.cell.appear[go:rules]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:delegates]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:provider]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[go:backups]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:importStatus]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:storage]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.adIdentity[go:identity]` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 38, 76, 114 | 3 | 475 |

## admin-billing

**Licence & payments** · [Light](../../design-reference/handoff/measured/light-390/admin-billing.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-billing.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-billing.json)

Show licence and renewal state. Open voucher redemption or receipt details contextually. Use system actions for external links. Refresh only on a verified response.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `renew` [school.js:101](../../design-reference/school.js#L101) · `redeem` [school.js:102](../../design-reference/school.js#L102) · `downloadApp` [school.js:101](../../design-reference/school.js#L101) · `copyId` [principal.js:121](../../design-reference/principal.js#L121) · `receipt` [school.js:104](../../design-reference/school.js#L104)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0 | 1 | 2750 ↻ |
| `button.cell.appear[receipt]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `button.adShortcut[renew]` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `button.adShortcut[redeem]` | [M063 · js](../effects.md#m063) | 76 | 1 | 475 |
| `button.adShortcut[downloadApp]` | [M063 · js](../effects.md#m063) | 114 | 1 | 475 |
| `button.adShortcut[copyId]` | [M063 · js](../effects.md#m063) | 152 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 190 | 1 | 475 |

## admin-logs

**Activity log** · [Light](../../design-reference/handoff/measured/light-390/admin-logs.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-logs.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-logs.json)

Activity timeline. Role filters update the timeline in place. Keep the same school and selected role visible while scrolling.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `logRole` [records.js:130](../../design-reference/records.js#L130)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `#auditRows › div.adEvent` | [M063 · js](../effects.md#m063) | 0, 38 | 2 | 475 |

## admin-rules

**School policies** · [Light](../../design-reference/handoff/measured/light-390/admin-rules.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-rules.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-rules.json)

Edit the rule switches and thresholds as one draft. Save only validated values. Keep validation and permission feedback on the same page.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `setRules` [school.js:57](../../design-reference/school.js#L57)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-grading

**Grading systems** · [Light](../../design-reference/handoff/measured/light-390/admin-grading.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-grading.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-grading.json)

Show schemes and current grade bands. Add or edit opens Scheme with a separate draft. Return to the list with the selected scheme after saving.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `createScheme` → [scheme](admin.md#admin-scheme) (push) · `editScheme` → [scheme](admin.md#admin-scheme) (push)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `#gradePreview › div.cell.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[editScheme:#]` | [M021 · rise](../effects.md#m021) | 0, 45 | 2 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |

## admin-scheme

**Grade bands** · [Light](../../design-reference/handoff/measured/light-390/admin-scheme.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-scheme.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-scheme.json)

Edit the scheme and tier rows in place. Preserve values when inserting or removing tiers. Validate ranges before saving. Distinguish save from save and apply.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `addTier` [school.js:95](../../design-reference/school.js#L95) · `removeTier` [school.js:96](../../design-reference/school.js#L96) · `saveScheme` [school.js:97](../../design-reference/school.js#L97)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |

## admin-subjects

**Subjects** · [Light](../../design-reference/handoff/measured/light-390/admin-subjects.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-subjects.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-subjects.json)

Subject catalogue. Search the list locally. Add, edit, merge and archive through the appropriate sheets. Refresh counts and rows after the operation.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `seedSubjects` [school.js:71](../../design-reference/school.js#L71) · `courseEdit` [school.js:73](../../design-reference/school.js#L73)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[courseEdit:#]` | [M021 · rise](../effects.md#m021) | 0, 45, 80, 110, 145 | 5 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |

## admin-classSetup

**Class structure** · [Light](../../design-reference/handoff/measured/light-390/admin-classSetup.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-classSetup.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-classSetup.json)

Manage presets and custom classes. Class actions open a sheet to view the directory or initiate removal. Validate before changing assignments.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `presets` [school.js:60](../../design-reference/school.js#L60) · `newClass` [school.js:61](../../design-reference/school.js#L61) · `classTools` [school.js:66](../../design-reference/school.js#L66)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[classTools:#]` | [M021 · rise](../effects.md#m021) | 0, 45, 80, 110 | 4 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |

## admin-storage

**Database tools** · [Light](../../design-reference/handoff/measured/light-390/admin-storage.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-storage.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-storage.json)

School storage and maintenance. Preserve the last verified status during checks. Legacy import opens a review sheet. Desktop import status is a separate page.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [importStatus](admin.md#admin-importstatus) (push)

**Control handlers** · `optimize` [school.js:111](../../design-reference/school.js#L111) · `legacy` [school.js:112](../../design-reference/school.js#L112)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0 | 1 | 2750 ↻ |
| `button.cell.appear[optimize]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[legacy]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:importStatus]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 76 | 1 | 475 |

## admin-backups

**Cloud backups** · [Light](../../design-reference/handoff/measured/light-390/admin-backups.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-backups.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-backups.json)

Inspect snapshots and schedule, open snapshot details and trigger authorised exports. Refresh on real completion. Storage opens as a child page.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [storage](admin.md#admin-storage) (push)

**Control handlers** · `snapInfo` [school.js:107](../../design-reference/school.js#L107) · `makeSnap` [school.js:105](../../design-reference/school.js#L105)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `button.cell.appear[snapInfo:#]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |

## admin-provider

**Question import AI** · [Light](../../design-reference/handoff/measured/light-390/admin-provider.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-provider.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-provider.json)

School AI preferences. Test, save or remove through the permitted server service. Display verified provider state. Keep private service credentials off the device.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `testProvider` [school.js:98](../../design-reference/school.js#L98) · `forgetProvider` [school.js:99](../../design-reference/school.js#L99) · `saveProvider` [school.js:100](../../design-reference/school.js#L100)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `button.cell.appear[testProvider]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[forgetProvider]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |

## admin-identity

**School details** · [Light](../../design-reference/handoff/measured/light-390/admin-identity.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-identity.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-identity.json)

Edit school name, term, session and crest. Preview image changes locally. Return with updated identity after saving. Keep the application mark out of this screen.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `schoolPic` [school.js:51](../../design-reference/school.js#L51) · `noCrest` [school.js:52](../../design-reference/school.js#L52) · `setIdentity` [school.js:53](../../design-reference/school.js#L53)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-usage

**Usage insights** · [Light](../../design-reference/handoff/measured/light-390/admin-usage.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-usage.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-usage.json)

Switch the reporting window locally. Refresh metrics and charts with the new period. Reports, monitoring and delegation open their respective child screens.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `nav` → [papers](admin.md#admin-papers) (root) · `go` → [reports](admin.md#admin-reports) (push) · `nav` → [copilot](admin.md#admin-copilot) (root) · `go` → [live](admin.md#admin-live) (push) · `go` → [delegates](admin.md#admin-delegates) (push)

**Control handlers** · `usageRange` [records.js:129](../../design-reference/records.js#L129) · `recordsPrint` [records.js:125](../../design-reference/records.js#L125)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `button.cell.appear[go:live]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:delegates]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 76 | 1 | 475 |
| `div.adBar › i` | [M066 · js](../effects.md#m066) | 0 + 65i | 7 | 780 |

## admin-reports

**Results & grades** · [Light](../../design-reference/handoff/measured/light-390/admin-reports.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-reports.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-reports.json)

Choose a class, filter scores and inspect a script. Open release controls separately. Preserve the selected class and report filters when returning from detail. Printing and export are platform actions.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [releases](admin.md#admin-releases) (push) · `viewScript` → [report](admin.md#admin-report) (push)

**Control handlers** · `chooseResultClass` [records.js:117](../../design-reference/records.js#L117) · `scoreFilter` [records.js:116](../../design-reference/records.js#L116) · `reportCSV` [records.js:126](../../design-reference/records.js#L126) · `recordsPrint` [records.js:125](../../design-reference/records.js#L125)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[go:releases]` | [M021 · rise](../effects.md#m021) | 145 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[go:releases]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `button.adScore[viewScript:#]` | [M063 · js](../effects.md#m063) | 38 + 38i | 7 | 475 |

## admin-report

**Student result** · [Light](../../design-reference/handoff/measured/light-390/admin-report.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-report.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-report.json)

Inspect one script. A question opens an answer sheet. Release or reset actions follow the confirmation rules. Return to the originating report or member.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `printResult` [records.js:125](../../design-reference/records.js#L125) · `adQuestion` [records.js:120](../../design-reference/records.js#L120) · `attemptReset` [records.js:123](../../design-reference/records.js#L123) · `releaseOne` [records.js:121](../../design-reference/records.js#L121)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `svg › circle` | [M059 · draw](../effects.md#m059) | 0 | 1 | 1100 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0 | 1 | 2750 ↻ |
| `button.cell.appear[adQuestion:#]` | [M021 · rise](../effects.md#m021) | 145, 0, 0, 0, 0 | 5 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[adQuestion:#]` | [M023 · js](../effects.md#m023) | 0 + 32i | 5 | 405 |
| `div.scroll › div.adMetric` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |

## admin-attempts

**Exam attempts** · [Light](../../design-reference/handoff/measured/light-390/admin-attempts.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-attempts.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-attempts.json)

Browse attempts. View a script or confirm a reset. Open live support as a child screen. Preserve attempt selection across non-destructive refreshes.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [live](admin.md#admin-live) (push) · `viewScript` → [report](admin.md#admin-report) (push)

**Control handlers** · `chooseResultClass` [records.js:117](../../design-reference/records.js#L117) · `scoreFilter` [records.js:116](../../design-reference/records.js#L116) · `reportCSV` [records.js:126](../../design-reference/records.js#L126) · `recordsPrint` [records.js:125](../../design-reference/records.js#L125)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[go:live]` | [M021 · rise](../effects.md#m021) | 145, 0 | 2 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[go:live]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `button.adScore[viewScript:#]` | [M063 · js](../effects.md#m063) | 38 + 38i | 7 | 475 |

## admin-classStats

**SS 3 analytics** · [Light](../../design-reference/handoff/measured/light-390/admin-classStats.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-classStats.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-classStats.json)

Show the selected class metrics and rankings. A selectable learner opens Member. Subject navigation preserves the source class.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [subjects](admin.md#admin-subjects) (push) · `rankStudent` → [member](admin.md#admin-member) (push)

**Control handlers** · `recordsPrint` [records.js:125](../../design-reference/records.js#L125)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.chart › div` | [M060 · bars](../effects.md#m060) | 0, 50, 150.0, 200 | 4 | 800 |
| `div.chart › div.hot` | [M060 · bars](../effects.md#m060) | 100 | 1 | 800 |
| `button.cell.appear[rankStudent:#]` | [M021 · rise](../effects.md#m021) | 0, 0 | 2 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[rankStudent:#]` | [M023 · js](../effects.md#m023) | 0, 32 | 2 | 405 |
| `div.adBanner.adChart` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `div.adBar › i` | [M066 · js](../effects.md#m066) | 0 + 65i | 4 | 780 |

## admin-analytics

**School analytics** · [Light](../../design-reference/handoff/measured/light-390/admin-analytics.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-analytics.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-analytics.json)

School overview with animated metrics and horizontal bars. Selecting a class pushes Class statistics. Preserve the overview on return.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `classStat` → [classStats](admin.md#admin-classstats) (push) · `go` → [subjects](admin.md#admin-subjects) (push) · `rankStudent` → [member](admin.md#admin-member) (push)

**Control handlers** · `recordsPrint` [records.js:125](../../design-reference/records.js#L125)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.chart › div` | [M060 · bars](../effects.md#m060) | 0, 50, 150.0, 200, 250, 300.0 | 6 | 800 |
| `div.chart › div.hot` | [M060 · bars](../effects.md#m060) | 100 | 1 | 800 |
| `button.cell.appear[rankStudent:#]` | [M021 · rise](../effects.md#m021) | 0 | 4 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[rankStudent:#]` | [M023 · js](../effects.md#m023) | 0 + 32i | 4 | 405 |
| `div.adBanner.adChart` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `div.adBar › i` | [M066 · js](../effects.md#m066) | 0 + 65i | 8 | 780 |

## admin-warnings

**Exam warnings** · [Light](../../design-reference/handoff/measured/light-390/admin-warnings.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-warnings.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-warnings.json)

Switch between learner and paper grouping without pushing a route. A group opens detailed warnings. Confirm before clearing. Export uses a platform action.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `warningMode` [records.js:131](../../design-reference/records.js#L131) · `flagGroup` [records.js:132](../../design-reference/records.js#L132) · `warnCsv` [records.js:139](../../design-reference/records.js#L139) · `clearAllFlags` [records.js:133](../../design-reference/records.js#L133)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[flagGroup:#]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[flagGroup:#]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |

## admin-releases

**Result release** · [Light](../../design-reference/handoff/measured/light-390/admin-releases.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-releases.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-releases.json)

Filter the result list, select records and review the intended release or withholding scope. Confirm before changing visibility and refresh the same screen.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `pickScores` [records.js:140](../../design-reference/records.js#L140) · `setGrades` [records.js:141](../../design-reference/records.js#L141)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-live

**Live support** · [Light](../../design-reference/handoff/measured/light-390/admin-live.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-live.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-live.json)

School-wide live support. Update heartbeat, filters and counts without interrupting a selected session. Individual actions use a sheet. Bulk controls require explicit confirmation.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `viewScript` → [report](admin.md#admin-report) (push)

**Control handlers** · `refreshLive` [faculty.js:192](../../design-reference/faculty.js#L192), [records.js:113](../../design-reference/records.js#L113) · `allConfirm` [records.js:114](../../design-reference/records.js#L114) · `monitor` [faculty.js:191](../../design-reference/faculty.js#L191), [records.js:113](../../design-reference/records.js#L113) · `session` [actions.js:129](../../design-reference/actions.js#L129), [faculty.js:190](../../design-reference/faculty.js#L190), [records.js:113](../../design-reference/records.js#L113) · `forceAll` [faculty.js:201](../../design-reference/faculty.js#L201), [records.js:113](../../design-reference/records.js#L113)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner.pulseBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0 | 1 | 2750 ↻ |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.adBanner.pulseBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `button.adSection.adSitting[session:active]` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `button.adScore[viewScript:#]` | [M063 · js](../effects.md#m063) | 76, 114, 152 | 3 | 475 |

## admin-live.session

**David John** · [Light](../../design-reference/handoff/measured/light-390/admin-live.session.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-live.session.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-live.session.json)

Session card over school monitoring. Reconcile remaining time, pause or resume, warnings and force-submit state with the active sitting. Return to the same monitoring filter.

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

## admin-papers

**Papers** · [Light](../../design-reference/handoff/measured/light-390/admin-papers.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-papers.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-papers.json)

Manage existing papers. Search, class, status and multi-selection update the desk. Paper opens oversight detail. Common Entrance is the sole authoring path. Keep start, stop and bulk actions scoped to selected papers.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `go` → [entrance](admin.md#admin-entrance) (push) · `paper` → [paper](admin.md#admin-paper) (push) · `go` → [attempts](admin.md#admin-attempts) (push) · `go` → [live](admin.md#admin-live) (push) · `go` → [releases](admin.md#admin-releases) (push) · `nav` → [home](admin.md#admin-home) (root) · `nav` → [papers](admin.md#admin-papers) (root) · `nav` → [copilot](admin.md#admin-copilot) (root) · `nav` → [people](admin.md#admin-people) (root) · `nav` → [profile](admin.md#admin-profile) (root)

**Control handlers** · `bulk` [oversight.js:105](../../design-reference/oversight.js#L105) · `paperFilter` [oversight.js:103](../../design-reference/oversight.js#L103) · `deskStatus` [oversight.js:102](../../design-reference/oversight.js#L102)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0, 0, 0 | 3 | 2750 ↻ |
| `button.cell.appear[go:attempts]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:live]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:releases]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.on[nav:papers] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.adStrip.inverse[go:entrance]` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `button.adPaper[paper:#]` | [M063 · js](../effects.md#m063) | 38 + 38i | 4 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 190 | 1 | 475 |

## admin-paper

**Exam details** · [Light](../../design-reference/handoff/measured/light-390/admin-paper.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-paper.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-paper.json)

Read-only oversight of a teacher paper. Preview, test, share and manage availability. Starting opens a confirmation above detail. Never show the teacher question editor for this paper.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [attempts](admin.md#admin-attempts) (push) · `paperRead` → [readerExam](admin.md#admin-readerexam) (push) · `tryPaper` → [testRun](admin.md#admin-testrun) (push) · `go` → [sharing](admin.md#admin-sharing) (push) · `go` → [live](admin.md#admin-live) (push)

**Control handlers** · `printPaper` [oversight.js:115](../../design-reference/oversight.js#L115) · `adExport` [admission.js:115](../../design-reference/admission.js#L115), [oversight.js:116](../../design-reference/oversight.js#L116) · `examRules` [oversight.js:117](../../design-reference/oversight.js#L117) · `paperOp` [oversight.js:110](../../design-reference/oversight.js#L110)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `button.cell.appear[go:sharing]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:live]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[examRules]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[paperOp:archive]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `button.cell.appear[paperOp:remove]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `button.adShortcut[paperRead]` | [M063 · js](../effects.md#m063) | 76 | 1 | 475 |
| `button.adShortcut[tryPaper]` | [M063 · js](../effects.md#m063) | 114 | 1 | 475 |
| `button.adShortcut[printPaper]` | [M063 · js](../effects.md#m063) | 152 | 1 | 475 |
| `button.adShortcut[adExport]` | [M063 · js](../effects.md#m063) | 190 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 228, 266 | 2 | 475 |

## admin-paper.start

**Start this exam?** · [Light](../../design-reference/handoff/measured/light-390/admin-paper.start.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-paper.start.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-paper.start.json)

Show the exact scope before launch. Confirm once, refresh status in place and show feedback. Cancel preserves the draft. Do not invent an automatic jump to monitoring.

Layer over the settled parent. Only the new overlay tracks are listed.

**Control handlers** · `doOp` [oversight.js:111](../../design-reference/oversight.js#L111)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `section.sheet › div.cell.appear` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › div.cell.appear` | [M012 · js](../effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › div.scoreTable` | [M012 · js](../effects.md#m012) | 147 | 1 | 450 |
| `section.sheet › p.hint.explainer` | [M012 · js](../effects.md#m012) | 183 | 1 | 450 |
| `button.primary[doOp:start]` | [M012 · js](../effects.md#m012) | 219 | 1 | 450 |
| `section.sheet › div.gap` | [M012 · js](../effects.md#m012) | 255 | 1 | 450 |
| `button.secondary[close]` | [M012 · js](../effects.md#m012) | 291 | 1 | 450 |

## admin-sharing

**Ownership** · [Light](../../design-reference/handoff/measured/light-390/admin-sharing.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-sharing.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-sharing.json)

Select staff and rights. Share updates the team. Transfer ownership opens a confirmation first. Return to Paper with the correct owner and rights.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `transfer` [oversight.js:120](../../design-reference/oversight.js#L120) · `share` [oversight.js:122](../../design-reference/oversight.js#L122)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |

## admin-readerExam

**Preview** · [Light](../../design-reference/handoff/measured/light-390/admin-readerExam.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-readerExam.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-readerExam.json)

Read-only inspection. Forward and Previous slide the question body in opposite directions. No answer submission and no live sitting. Show a specific empty state for an unconfigured paper.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `turnPage` [oversight.js:114](../../design-reference/oversight.js#L114)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.option.on › svg.ic` | [M057 · seal](../effects.md#m057) | 0 | 1 | 380 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |

## admin-testRun

**Test run** · [Light](../../design-reference/handoff/measured/light-390/admin-testRun.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-testRun.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-testRun.json)

Local trial of a prepared paper. Selecting an answer updates this page only. Page turns reset the trial answer and use directional motion. Back returns to detail without creating a student attempt.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `tryAnswer` [oversight.js:113](../../design-reference/oversight.js#L113) · `turnPage` [oversight.js:114](../../design-reference/oversight.js#L114)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |

## admin-entrance

**Common Entrance** · [Light](../../design-reference/handoff/measured/light-390/admin-entrance.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-entrance.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-entrance.json)

Common Entrance hub. Create or open an entrance paper and route to applicants, cutoff, merit, live monitoring, insights, delegation and settings. Keep entrance records isolated.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [decisions](admin.md#admin-decisions) (push) · `go` → [cutoff](admin.md#admin-cutoff) (push) · `go` → [merit](admin.md#admin-merit) (push) · `go` → [ceLive](admin.md#admin-celive) (push) · `openEntry` → [entryDesk](admin.md#admin-entrydesk) (push) · `go` → [entryInsights](admin.md#admin-entryinsights) (push) · `go` → [delegates](admin.md#admin-delegates) (push) · `go` → [ceSettings](admin.md#admin-cesettings) (push) · `newEntry` → [entryForm](admin.md#admin-entryform) (push)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0 | 1 | 2750 ↻ |
| `button.cell.appear[openEntry:#]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `button.cell.appear[go:entryInsights]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:delegates]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:ceSettings]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[openEntry:#]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `button.adShortcut[go:decisions]` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `button.adShortcut[go:cutoff]` | [M063 · js](../effects.md#m063) | 76 | 1 | 475 |
| `button.adShortcut[go:merit]` | [M063 · js](../effects.md#m063) | 114 | 1 | 475 |
| `button.adShortcut[go:ceLive]` | [M063 · js](../effects.md#m063) | 152 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 190, 228 | 2 | 475 |

## admin-entryForm

**New entrance exam** · [Light](../../design-reference/handoff/measured/light-390/admin-entryForm.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-entryForm.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-entryForm.json)

Create or edit an entrance draft. Validate target class, duration, totals, cutoff and warnings. Creation replaces the form with Entry desk. Editing returns through Back.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `saveEntry` [admission.js:121](../../design-reference/admission.js#L121)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-entryDesk

**Entrance paper** · [Light](../../design-reference/handoff/measured/light-390/admin-entryDesk.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-entryDesk.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-entryDesk.json)

Show the selected Common Entrance draft. Structure, bank, composition and preview inherit its scope. Keep this desk in the return stack. Manage availability and applicant lists separately.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `go` → [organise](admin.md#admin-organise) (push) · `go` → [preview](admin.md#admin-preview) (push) · `go` → [bank](admin.md#admin-bank) (push) · `entryCandidates` → [decisions](admin.md#admin-decisions) (push) · `editEntry` → [entryForm](admin.md#admin-entryform) (push) · `inSection` → [compose](admin.md#admin-compose) (push) · `editQ` → [compose](admin.md#admin-compose) (push) · `addQ` → [compose](admin.md#admin-compose) (push)

**Control handlers** · `ceAssist` [admission.js:137](../../design-reference/admission.js#L137) · `deleteEntry` [admission.js:130](../../design-reference/admission.js#L130) · `toggleEntry` [admission.js:133](../../design-reference/admission.js#L133)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `button.cell.appear[entryCandidates]` | [M021 · rise](../effects.md#m021) | 110 | 1 | 450 |
| `button.cell.appear[editEntry]` | [M021 · rise](../effects.md#m021) | 145 | 1 | 450 |
| `button.cell.appear[editQ:#]` | [M021 · rise](../effects.md#m021) | 0 | 4 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[entryCandidates]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `button.cell.appear[editEntry]` | [M023 · js](../effects.md#m023) | 32 | 1 | 405 |
| `button.cell.appear[editQ:#]` | [M023 · js](../effects.md#m023) | 64 + 32i | 4 | 405 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `button.adShortcut[go:preview]` | [M063 · js](../effects.md#m063) | 76 | 1 | 475 |
| `button.adShortcut[go:organise]` | [M063 · js](../effects.md#m063) | 114 | 1 | 475 |
| `button.adShortcut[go:bank]` | [M063 · js](../effects.md#m063) | 152 | 1 | 475 |
| `button.adShortcut[ceAssist]` | [M063 · js](../effects.md#m063) | 190 | 1 | 475 |

## admin-organise

**Structure** · [Light](../../design-reference/handoff/measured/light-390/admin-organise.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-organise.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-organise.json)

Common Entrance structure only. Use the section and group sheets, retain the desk as parent and preserve question associations. Never fall through to an ordinary paper.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `inSection` → [compose](admin.md#admin-compose) (push)

**Control handlers** · `part` [builder.js:139](../../design-reference/builder.js#L139) · `newGroup` [builder.js:154](../../design-reference/builder.js#L154)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-bank

**Question bank** · [Light](../../design-reference/handoff/measured/light-390/admin-bank.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-bank.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-bank.json)

Select and copy questions only into the active Common Entrance paper. Preserve target section and return to the owning desk.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `copyQuestions` [builder.js:179](../../design-reference/builder.js#L179)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-compose

**New question** · [Light](../../design-reference/handoff/measured/light-390/admin-compose.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-compose.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-compose.json)

Edit a Common Entrance question only. Keep the rich editor, image and formula overlays in the active entrance context. Save returns to the owner. Save & next retains the group.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `formula` [visual.js:174](../../design-reference/visual.js#L174) · `passageOpen` [work.js:69](../../design-reference/work.js#L69) · `figurePick` [work.js:70](../../design-reference/work.js#L70) · `correct` [actions.js:124](../../design-reference/actions.js#L124), [admission.js:109](../../design-reference/admission.js#L109) · `fxOpen` [visual.js:174](../../design-reference/visual.js#L174) · `saveNext` [builder.js:172](../../design-reference/builder.js#L172), [builder.js:177](../../design-reference/builder.js#L177) · `inspectQ` [builder.js:171](../../design-reference/builder.js#L171), [work.js:74](../../design-reference/work.js#L74) · `saveQ` [builder.js:172](../../design-reference/builder.js#L172), [work.js:75](../../design-reference/work.js#L75)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.answerEntry` | [M023 · js](../effects.md#m023) | 0 + 32i | 4 | 405 |

## admin-preview

**Answer key** · [Light](../../design-reference/handoff/measured/light-390/admin-preview.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-preview.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-preview.json)

Preview the selected Common Entrance content. Both Next and Previous use forward body entry in the Common Entrance preview. The ordinary read-only inspector uses directional motion. Exit to its desk without creating a candidate attempt.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `nextPreview` [actions.js:102](../../design-reference/actions.js#L102), [admission.js:112](../../design-reference/admission.js#L112)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `div.option.on › svg.ic` | [M057 · seal](../effects.md#m057) | 0 | 1 | 380 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-entryInsights

**Entrance analytics** · [Light](../../design-reference/handoff/measured/light-390/admin-entryInsights.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-entryInsights.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-entryInsights.json)

Review admissions metrics. Changing the paper or cohort recalculates the summaries in context. Keep reporting separate from applicant decisions.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `candidateFile` [admission.js:155](../../design-reference/admission.js#L155) · `ceBatch` [admission.js:173](../../design-reference/admission.js#L173) · `clearCe` [admission.js:177](../../design-reference/admission.js#L177) · `ceResetBulk` [admission.js:179](../../design-reference/admission.js#L179), [admission.js:181](../../design-reference/admission.js#L181) · `ceDeleteBulk` [admission.js:179](../../design-reference/admission.js#L179) · `ceRoster` [admission.js:172](../../design-reference/admission.js#L172)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.adBanner::after` | [M061 · adRipple](../effects.md#m061) | 0 | 1 | 1100 |
| `button.cell.appear[ceBatch:Approved]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[ceBatch:Rejected]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[clearCe:#]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[ceResetBulk]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[ceDeleteBulk]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.adBanner` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 76, 114, 152 | 3 | 475 |
| `div.adBar › i` | [M066 · js](../effects.md#m066) | 0, 65, 130 | 3 | 780 |

## admin-delegates

**Teacher access** · [Light](../../design-reference/handoff/measured/light-390/admin-delegates.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-delegates.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-delegates.json)

Grant staff the selected entrance scope. Review and revoke through the applicable controls. Refresh the permissions list locally. Never extend access to ordinary papers.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `grantEntry` [admission.js:168](../../design-reference/admission.js#L168) · `revokeEntry` [admission.js:170](../../design-reference/admission.js#L170)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[revokeEntry:#]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.cell.appear[revokeEntry:#]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |

## admin-decisions

**Applicants** · [Light](../../design-reference/handoff/measured/light-390/admin-decisions.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-decisions.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-decisions.json)

Filter applicants by paper and decision status. Clear incompatible selections on filter changes. Open a candidate sheet for one record or review a batch before applying a decision.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `newCandidate` [admission.js:144](../../design-reference/admission.js#L144) · `decisionTab` [admission.js:153](../../design-reference/admission.js#L153) · `cePickAll` [admission.js:154](../../design-reference/admission.js#L154) · `candidateFile` [admission.js:155](../../design-reference/admission.js#L155) · `decision` [admission.js:163](../../design-reference/admission.js#L163)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[candidateFile:#]` | [M021 · rise](../effects.md#m021) | 45 | 4 | 450 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0 | 1 | 2750 ↻ |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `#applicants › div.adCase` | [M063 · js](../effects.md#m063) | 0 + 38i | 4 | 475 |

## admin-decisions.applicant

**Adaeze Eke** · [Light](../../design-reference/handoff/measured/light-390/admin-decisions.applicant.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-decisions.applicant.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-decisions.applicant.json)

Display the selected applicant and scores over the list. Allow the supported exports and reset or removal confirmations. Return to the same list context on close.

Layer over the settled parent. Only the new overlay tracks are listed.

**Control handlers** · `appCsv` [admission.js:171](../../design-reference/admission.js#L171) · `resetApplicant` [admission.js:160](../../design-reference/admission.js#L160) · `deleteCandidate` [admission.js:160](../../design-reference/admission.js#L160)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `#overlay` | [M009 · fade](../effects.md#m009) | 0 | 1 | 200 |
| `#overlay › section.sheet` | [M010 · present](../effects.md#m010) | 0 | 1 | 550 |
| `section.sheet › div.head` | [M012 · js](../effects.md#m012) | 75 | 1 | 450 |
| `section.sheet › p.hint.explainer` | [M012 · js](../effects.md#m012) | 111 | 1 | 450 |
| `section.sheet › div.note` | [M012 · js](../effects.md#m012) | 147 | 1 | 450 |
| `section.sheet › div.scoreTable` | [M012 · js](../effects.md#m012) | 183 | 1 | 450 |
| `button.secondary[appCsv:#]` | [M012 · js](../effects.md#m012) | 219 | 1 | 450 |
| `section.sheet › div.gap` | [M012 · js](../effects.md#m012) | 255, 327 | 2 | 450 |
| `button.secondary[resetApplicant:#]` | [M012 · js](../effects.md#m012) | 291 | 1 | 450 |
| `button.secondary[deleteCandidate:#]` | [M012 · js](../effects.md#m012) | 363 | 1 | 450 |

## admin-cutoff

**Cutoff simulator** · [Light](../../design-reference/handoff/measured/light-390/admin-cutoff.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-cutoff.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-cutoff.json)

Change the simulated threshold and preview eligibility in place. Commit only with the explicit apply action. Show the saved cutoff feedback without leaving this screen.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `candidateFile` [admission.js:155](../../design-reference/admission.js#L155) · `applyCut` [admission.js:183](../../design-reference/admission.js#L183)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[candidateFile:#]` | [M021 · rise](../effects.md#m021) | 80, 110, 145 | 3 | 450 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0, 0 | 2 | 2750 ↻ |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `#meritData › div.adStats` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |

## admin-merit

**Merit list** · [Light](../../design-reference/handoff/measured/light-390/admin-merit.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-merit.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-merit.json)

Inspect ordered admission results for the selected paper. Preserve the current context through spreadsheet, CSV and print actions. Keep publication separate.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `candidateFile` [admission.js:155](../../design-reference/admission.js#L155) · `entryCsv` [admission.js:184](../../design-reference/admission.js#L184) · `entryExcel` [admission.js:184](../../design-reference/admission.js#L184), [admission.js:187](../../design-reference/admission.js#L187) · `printMerit` [admission.js:184](../../design-reference/admission.js#L184), [admission.js:186](../../design-reference/admission.js#L186)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[candidateFile:#]` | [M021 · rise](../effects.md#m021) | 80, 110, 145 | 3 | 450 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0, 0 | 2 | 2750 ↻ |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `#meritData › div.adStats` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |

## admin-ceLive

**Entrance support** · [Light](../../design-reference/handoff/measured/light-390/admin-ceLive.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-ceLive.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-ceLive.json)

Monitor entrance sessions per paper. Preserve the selected cohort through updates. Scope bulk, reset and deletion actions to entrance candidates and require confirmation as applicable.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `div.scroll › div.title.appear` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-ceSettings

**Entrance settings** · [Light](../../design-reference/handoff/measured/light-390/admin-ceSettings.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-ceSettings.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-ceSettings.json)

Configure the entrance portal. Validate and save the selected preferences. Keep this policy separate from ordinary exam and teacher permissions.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `savePortal` [admission.js:166](../../design-reference/admission.js#L166)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |

## admin-copilot

**Copilot** · [Light](../../design-reference/handoff/measured/light-390/admin-copilot.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-copilot.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-copilot.json)

Root staff tab. Empty chat enters with particle art and contextual suggestions. Existing conversation restores the thread near the latest turn. Keep the composer mounted through sending, progress, cancellation, plans and replies.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

Procedural layer · `dots `. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `chatMenu` → [library](admin.md#admin-library) (push) · `commands` → [toolbox](admin.md#admin-toolbox) (push) · `nav` → [home](admin.md#admin-home) (root) · `nav` → [papers](admin.md#admin-papers) (root) · `nav` → [copilot](admin.md#admin-copilot) (root) · `nav` → [people](admin.md#admin-people) (root) · `nav` → [profile](admin.md#admin-profile) (root)

**Control handlers** · `newChat` [conversation.js:268](../../design-reference/conversation.js#L268) · `moreIdeas` [personal.js:189](../../design-reference/personal.js#L189) · `quick` [assistant.js:75](../../design-reference/assistant.js#L75), [conversation.js:301](../../design-reference/conversation.js#L301) · `send` [assistant.js:74](../../design-reference/assistant.js#L74), [conversation.js:302](../../design-reference/conversation.js#L302)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top.aiBar › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.aiWelcome.todayAI › canvas.dots` | [M067 · cloudIn](../effects.md#m067) | 0 | 1 | 1000 |
| `button.starter[quick:audit-school]` | [M068 · rise](../effects.md#m068) | 0 | 1 | 600 |
| `button.starter[quick:approvals]` | [M068 · rise](../effects.md#m068) | 60 | 1 | 600 |
| `button.starter[quick:principal]` | [M068 · rise](../effects.md#m068) | 120 | 1 | 600 |
| `button.starter[quick:ce]` | [M068 · rise](../effects.md#m068) | 180 | 1 | 600 |
| `button.circle.send[send]` | [M069 · seal](../effects.md#m069) | 0 | 1 | 400 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.pilot.conversation › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `section.aiWelcome.todayAI` | [M070 · js](../effects.md#m070) | 0 | 1 | 660 |

## admin-copilot.recommended

**Copilot** · [Light](../../design-reference/handoff/measured/light-390/admin-copilot.recommended.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-copilot.recommended.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-copilot.recommended.json)

Same Copilot route with recent role-appropriate tasks. Refresh swaps four suggestions, animates the refresh symbol and leaves the composer intact. Starting a task opens the matching form or begins work.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

Procedural layer · `dots `. See [drawing timelines](../../appmotion.md#procedural-art).

**Available paths** · `chatMenu` → [library](admin.md#admin-library) (push) · `commands` → [toolbox](admin.md#admin-toolbox) (push) · `nav` → [home](admin.md#admin-home) (root) · `nav` → [papers](admin.md#admin-papers) (root) · `nav` → [copilot](admin.md#admin-copilot) (root) · `nav` → [people](admin.md#admin-people) (root) · `nav` → [profile](admin.md#admin-profile) (root)

**Control handlers** · `newChat` [conversation.js:268](../../design-reference/conversation.js#L268) · `moreIdeas` [personal.js:189](../../design-reference/personal.js#L189) · `quick` [assistant.js:75](../../design-reference/assistant.js#L75), [conversation.js:301](../../design-reference/conversation.js#L301) · `send` [assistant.js:74](../../design-reference/assistant.js#L74), [conversation.js:302](../../design-reference/conversation.js#L302)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top.aiBar › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.aiWelcome.todayAI › canvas.dots` | [M067 · cloudIn](../effects.md#m067) | 0 | 1 | 1000 |
| `button.starter[quick:ce]` | [M068 · rise](../effects.md#m068) | 0 | 1 | 600 |
| `button.starter[quick:cutoff]` | [M068 · rise](../effects.md#m068) | 60 | 1 | 600 |
| `button.starter[quick:ce-staff]` | [M068 · rise](../effects.md#m068) | 120 | 1 | 600 |
| `button.starter[quick:ce-questions]` | [M068 · rise](../effects.md#m068) | 180 | 1 | 600 |
| `button.circle.send[send]` | [M069 · seal](../effects.md#m069) | 0 | 1 | 400 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.pilot.conversation › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `section.aiWelcome.todayAI` | [M070 · js](../effects.md#m070) | 0 | 1 | 660 |

## admin-library

**Chats** · [Light](../../design-reference/handoff/measured/light-390/admin-library.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-library.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-library.json)

Push conversation history from either menu or history control. Bring the whole screen in from the left. Keep search local. Opening a chat or starting a new one resets to Copilot. Favourites and memory push from here.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Available paths** · `commands` → [toolbox](admin.md#admin-toolbox) (push) · `go` → [favorites](admin.md#admin-favorites) (push) · `go` → [memory](admin.md#admin-memory) (push)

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

## admin-toolbox

**Copilot tools** · [Light](../../design-reference/handoff/measured/light-390/admin-toolbox.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-toolbox.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-toolbox.json)

Push the tools screen from the composer. Lift the screen and stagger rows. Category selection updates only the results. Choosing a tool returns to the scoped conversation or opens its form.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `toolTab` [conversation.js:288](../../design-reference/conversation.js#L288) · `skill` [conversation.js:291](../../design-reference/conversation.js#L291)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `#app › section.screen` | [M072 · js](../effects.md#m072) | 0 | 1 | 390 |
| `button.toolRow[skill:web]` | [M073 · js](../effects.md#m073) | 0 | 1 | 360 |
| `button.toolRow[skill:principal]` | [M073 · js](../effects.md#m073) | 38 | 1 | 360 |
| `button.toolRow[skill:ce]` | [M073 · js](../effects.md#m073) | 76 | 1 | 360 |
| `button.toolRow[skill:ce-questions]` | [M073 · js](../effects.md#m073) | 114 | 1 | 360 |
| `button.toolRow[skill:cutoff]` | [M073 · js](../effects.md#m073) | 152 | 1 | 360 |
| `button.toolRow[skill:new-term]` | [M073 · js](../effects.md#m073) | 190 | 1 | 360 |
| `button.toolRow[skill:coverage]` | [M073 · js](../effects.md#m073) | 228 | 1 | 360 |
| `button.toolRow[skill:broadsheet]` | [M073 · js](../effects.md#m073) | 266 | 1 | 360 |
| `button.toolRow[skill:teachers]` | [M073 · js](../effects.md#m073) | 304 | 1 | 360 |
| `button.toolRow[skill:students]` | [M073 · js](../effects.md#m073) | 342 | 1 | 360 |
| `button.toolRow[skill:classes]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:admins]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:usage-insights]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:subjects]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:ce-staff]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:handover]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:settings]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:logs]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:doctor]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:forensics]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:at-risk]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:invigilate]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:compare]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |
| `button.toolRow[skill:promote]` | [M073 · js](../effects.md#m073) | 380 | 1 | 360 |

## admin-favorites

**Saved prompts** · [Light](../../design-reference/handoff/measured/light-390/admin-favorites.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-favorites.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-favorites.json)

Push saved prompts and replies from the library. Reuse returns to Copilot with context. Preserve the current conversation when returning without selecting.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |

## admin-memory

**Copilot memory** · [Light](../../design-reference/handoff/measured/light-390/admin-memory.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-memory.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-memory.json)

Push preferences from Profile or Library. Change permitted rules and memory in place. Reset suggestions or opt out clears the account-specific history. Back returns to the correct caller.

Push · enter the scroll area from +32 x. Reverse on a stack pop.

**Control handlers** · `remember` [studio.js:69](../../design-reference/studio.js#L69) · `clearTopics` [personal.js:196](../../design-reference/personal.js#L196) · `addMemo` [studio.js:70](../../design-reference/studio.js#L70) · `addRule` [studio.js:70](../../design-reference/studio.js#L70) · `delRule` [studio.js:72](../../design-reference/studio.js#L72)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.top › h3` | [M020 · rise](../effects.md#m020) | 0 | 1 | 460 |
| `button.cell.appear[clearTopics]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[delRule:#]` | [M021 · rise](../effects.md#m021) | 145 | 1 | 450 |
| `section.screen › div.scroll` | [M022 · js](../effects.md#m022) | 0 | 1 | 375 |
| `button.toggle.on[remember]` | [M023 · js](../effects.md#m023) | 0 | 1 | 405 |
| `button.cell.appear[clearTopics]` | [M023 · js](../effects.md#m023) | 32 | 1 | 405 |
| `button.cell.appear[delRule:#]` | [M023 · js](../effects.md#m023) | 64 | 1 | 405 |
| `div.scroll › div.note` | [M023 · js](../effects.md#m023) | 96 | 1 | 405 |

## admin-home.invite

**First visit invitation** · [Light](../../design-reference/handoff/measured/light-390/admin-home.invite.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-home.invite.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-home.invite.json)

First eligible visit adds an invitation after the hero. Enter it independently. Open the role tour over this page or dismiss just the invitation. Preserve replay in Profile.

Root or tab entry · enter the scroll area from +12 y. A push or return to the same destination uses the corresponding directional entrance.

**Available paths** · `nav` → [profile](admin.md#admin-profile) (root) · `activityFeed` → [logs](admin.md#admin-logs) (push) · `go` → [cloud](admin.md#admin-cloud) (push) · `tourOpen` → [tour.01](admin.md#admin-tour01) (tour) · `go` → [live](admin.md#admin-live) (push) · `go` → [entrance](admin.md#admin-entrance) (push) · `go` → [reports](admin.md#admin-reports) (push) · `go` → [analytics](admin.md#admin-analytics) (push) · `go` → [logs](admin.md#admin-logs) (push) · `go` → [pendingList](admin.md#admin-pendinglist) (push) · `go` → [decisions](admin.md#admin-decisions) (push) · `go` → [warnings](admin.md#admin-warnings) (push) · `nav` → [papers](admin.md#admin-papers) (root) · `paper` → [paper](admin.md#admin-paper) (push) · `nav` → [people](admin.md#admin-people) (root) · `staffList` → [people](admin.md#admin-people) (root) · `go` → [classSetup](admin.md#admin-classsetup) (push) · `nav` → [home](admin.md#admin-home) (root) · `nav` → [copilot](admin.md#admin-copilot) (root)

**Control handlers** · `tourDismiss` [tour.js:51](../../design-reference/tour.js#L51)

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `span.adSignal::before` | [M062 · adPing](../effects.md#m062) | 0 | 1 | 2750 ↻ |
| `div.scroll › div.firstVisit` | [M024 · guideIn](../effects.md#m024) | 250 | 1 | 550 |
| `svg › g` | [M025 · findNorth](../effects.md#m025) | 0 | 1 | 1300 |
| `button.cell.appear[go:pendingList]` | [M021 · rise](../effects.md#m021) | 0 | 1 | 450 |
| `button.cell.appear[go:decisions]` | [M021 · rise](../effects.md#m021) | 45 | 1 | 450 |
| `button.cell.appear[go:warnings]` | [M021 · rise](../effects.md#m021) | 80 | 1 | 450 |
| `span.adState.adOn::before` | [M062 · adPing](../effects.md#m062) | 0, 0, 0 | 3 | 2750 ↻ |
| `button.on[nav:home] › svg.ic` | [M026 · pop](../effects.md#m026) | 0 | 1 | 320 |
| `span.waveIcon › i` | [M052 · listen](../effects.md#m052) | 0 − 270i | 5 | 1400 ↻ |
| `section.screen.dash › div.scroll` | [M007 · js](../effects.md#m007) | 0 | 1 | 375 |
| `button.adShortcut[go:live]` | [M063 · js](../effects.md#m063) | 0 | 1 | 475 |
| `button.adShortcut[go:entrance]` | [M063 · js](../effects.md#m063) | 38 | 1 | 475 |
| `button.adShortcut[go:reports]` | [M063 · js](../effects.md#m063) | 76 | 1 | 475 |
| `button.adShortcut[go:analytics]` | [M063 · js](../effects.md#m063) | 114 | 1 | 475 |
| `div.scroll › div.adList` | [M063 · js](../effects.md#m063) | 152 | 1 | 475 |
| `button.adPaper[paper:#]` | [M063 · js](../effects.md#m063) | 190, 228, 266 | 3 | 475 |
| `div.scroll › div.adStats` | [M063 · js](../effects.md#m063) | 304 | 1 | 475 |

## admin-tour.01

**Your school at a glance** · [Light](../../design-reference/handoff/measured/light-390/admin-tour.01.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-tour.01.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-tour.01.json)

Preview `home`. Measure and spotlight `.accessHero`. “See how many exams are live and how many students are writing. Manage access controls who can sign in.” Next → Control access.

First step. Introduce the spotlight and coach over an inert preview.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M074 · fade](../effects.md#m074) | 0 | 1 | 300 |
| `article.coach` | [M075 · guideIn](../effects.md#m075) | 0 | 1 | 470 |
| `svg › g` | [M025 · findNorth](../effects.md#m025) | 0 | 1 | 1300 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## admin-tour.02

**Control access** · [Light](../../design-reference/handoff/measured/light-390/admin-tour.02.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-tour.02.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-tour.02.json)

Preview `cloud`. Measure and spotlight `.powerFace`. “The power button pauses or restores school access. Use the separate switches below for teachers and students. Admins retain access.” Next → Manage papers.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M127 · height](../effects.md#m127) | 0 | 1 | 500 |
| `div.spot` | [M128 · left](../effects.md#m128) | 0 | 1 | 520 |
| `div.spot` | [M129 · top](../effects.md#m129) | 0 | 1 | 520 |
| `div.spot` | [M130 · width](../effects.md#m130) | 0 | 1 | 500 |
| `article.coach` | [M131 · top](../effects.md#m131) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## admin-tour.03

**Manage papers** · [Light](../../design-reference/handoff/measured/light-390/admin-tour.03.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-tour.03.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-tour.03.json)

Preview `papers`. Measure and spotlight `.adPills`. “Teachers write regular and JAMB papers. Filter by status, open an inactive paper to preview and start it, or use Select for bulk actions.” Next → Common Entrance.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M132 · height](../effects.md#m132) | 0 | 1 | 500 |
| `div.spot` | [M133 · left](../effects.md#m133) | 0 | 1 | 203.9 |
| `div.spot` | [M134 · top](../effects.md#m134) | 0 | 1 | 520 |
| `div.spot` | [M135 · width](../effects.md#m135) | 0 | 1 | 203.064 |
| `article.coach` | [M136 · top](../effects.md#m136) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## admin-tour.04

**Common Entrance** · [Light](../../design-reference/handoff/measured/light-390/admin-tour.04.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-tour.04.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-tour.04.json)

Preview `entrance`. Measure and spotlight `[data-a="newEntry"]`. “This is where admins can create exams and add questions. Set the cutoff, manage applicants and grant teachers access.” Next → Manage your directory.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M133 · left](../effects.md#m133) | 0 | 1 | 203.9 |
| `div.spot` | [M135 · width](../effects.md#m135) | 0 | 1 | 203.064 |
| `div.spot` | [M137 · height](../effects.md#m137) | 0 | 1 | 500 |
| `div.spot` | [M138 · top](../effects.md#m138) | 0 | 1 | 520 |
| `article.coach.above` | [M139 · top](../effects.md#m139) | 0 | 1 | 430 |
| `article.coach.above › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## admin-tour.05

**Manage your directory** · [Light](../../design-reference/handoff/measured/light-390/admin-tour.05.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-tour.05.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-tour.05.json)

Preview `people`. Measure and spotlight `.tabs`. “Choose Students, Teachers or Admins before tapping +. Open a teacher to manage assignments and hand over papers.” Next → Support active sittings.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M133 · left](../effects.md#m133) | 0 | 1 | 203.9 |
| `div.spot` | [M135 · width](../effects.md#m135) | 0 | 1 | 203.064 |
| `div.spot` | [M140 · height](../effects.md#m140) | 0 | 1 | 500 |
| `div.spot` | [M141 · top](../effects.md#m141) | 0 | 1 | 520 |
| `article.coach` | [M142 · top](../effects.md#m142) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## admin-tour.06

**Support active sittings** · [Light](../../design-reference/handoff/measured/light-390/admin-tour.06.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-tour.06.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-tour.06.json)

Preview `live`. Measure and spotlight `.pulseBanner`. “Open Live support from Home to review requests, pause a sitting or adjust time. Check the scope before using a school-wide control.” Next → Release results.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M133 · left](../effects.md#m133) | 0 | 1 | 203.9 |
| `div.spot` | [M135 · width](../effects.md#m135) | 0 | 1 | 203.064 |
| `div.spot` | [M143 · height](../effects.md#m143) | 0 | 1 | 500 |
| `div.spot` | [M144 · top](../effects.md#m144) | 0 | 1 | 520 |
| `article.coach` | [M145 · top](../effects.md#m145) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## admin-tour.07

**Release results** · [Light](../../design-reference/handoff/measured/light-390/admin-tour.07.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-tour.07.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-tour.07.json)

Preview `reports`. Measure and spotlight `[data-a="go:releases"]`. “Check individual scripts and choose which scores to share. Bulk release changes visibility for everyone on the selected papers.” Next → Ask about your school.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M146 · height](../effects.md#m146) | 0 | 1 | 500 |
| `div.spot` | [M147 · top](../effects.md#m147) | 0 | 1 | 520 |
| `article.coach` | [M148 · top](../effects.md#m148) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## admin-tour.08

**Ask about your school** · [Light](../../design-reference/handoff/measured/light-390/admin-tour.08.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-tour.08.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-tour.08.json)

Preview `copilot`. Measure and spotlight `.askBox`. “Try a daily briefing, review admissions or check pending approvals. Tools and recommendations follow your admin permissions.” Next → Set school policies.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M149 · height](../effects.md#m149) | 0 | 1 | 500 |
| `div.spot` | [M150 · left](../effects.md#m150) | 0 | 1 | 520 |
| `div.spot` | [M151 · top](../effects.md#m151) | 0 | 1 | 520 |
| `div.spot` | [M152 · width](../effects.md#m152) | 0 | 1 | 500 |
| `article.coach.above` | [M153 · top](../effects.md#m153) | 0 | 1 | 430 |
| `article.coach.above › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |

## admin-tour.09

**Set school policies** · [Light](../../design-reference/handoff/measured/light-390/admin-tour.09.png) · [Dark](../../design-reference/handoff/measured/dark-390/admin-tour.09.png) · [Geometry](../../design-reference/handoff/measured/light-390/admin-tour.09.json)

Preview `profile`. Measure and spotlight `[data-a="go:settings"]`. “Manage classes, subjects, grading and registration in School settings. Return to Profile for backups, audit logs or another tour.” Finish → restore origin, offset and focus.

Retain the coach and spotlight. Move to the next target, replace words. Reverse the word direction on Back.

| Layer · document order within group | Effect | Start ms | Count | Duration ms |
| --- | --- | ---: | ---: | ---: |
| `div.spot` | [M154 · height](../effects.md#m154) | 0 | 1 | 500 |
| `div.spot` | [M155 · left](../effects.md#m155) | 0 | 1 | 520 |
| `div.spot` | [M156 · top](../effects.md#m156) | 0 | 1 | 520 |
| `div.spot` | [M157 · width](../effects.md#m157) | 0 | 1 | 500 |
| `article.coach` | [M158 · top](../effects.md#m158) | 0 | 1 | 430 |
| `article.coach › div.coachWords` | [M076 · js](../effects.md#m076) | 0 | 1 | 370 |
