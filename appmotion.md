# CogniTara Mobile · Motion and screen behaviour

**Staff Copilot V12** — Start with [copilot.md](copilot.md) for the existing mobile app and online agent. It supersedes V11 for staff Copilot and its navigation emblem only. [Open the screen atlas](copilot/SCREENS.md).

**For Neon in Antigravity, working on the existing app.** Keep the implemented app and working integrations. Fix the differences against [appdesign.cognitara.net](https://appdesign.cognitara.net/) one interaction at a time. Read [appdesign.md](appdesign.md) for the product constraints, [DESIGN_DECISIONS.md](DESIGN_DECISIONS.md) for amendments and [the state index](motion/index.md) for your current screen. No owner upload is needed.

## Find your screen

| Guide | What to read |
| --- | --- |
| [Shared screens](motion/screens/shared.md) | First launch, all six chapters, School ID, credentials, retry, recovery and registration |
| [Student](motion/screens/student.md) | Dashboard, all exam variants, calculator, review, receipt, scores, account and 7 tour steps |
| [Teacher](motion/screens/teacher.md) | Authoring, imports, live support, classes, Copilot, account and 8 tour steps |
| [Administrator](motion/screens/admin.md) | Access, people, settings, reports, supervision, admissions, Copilot and 9 tour steps |
| [Additional examples and JS handlers](motion/examples.md) | Completed and empty states, formula and chat examples, time-of-day variants and individual animation call sites |
| [51 interaction traces](motion/transitions.md) | Which layers actually start, in order, for a particular change between states |
| [Effect definitions](motion/effects.md) | Numbered keyframes, opacity, geometry, offsets, delay behaviour, easing and repeats |
| [CSS motion inventory](motion/styles.md) | Selector-level rules for transitions, pressed states, selected states, keyframes, loops and reduced motion |
| [Machine-readable transitions](motion/transitions.json) and [effects](motion/effects.json) | For writing native animation tests. Each role guide also links to its own ordered data file. |
| [Comparison procedure](motion/verify.md) | Capture, diagnose, repair, re-test and report. Start with this when the static design already looks close. |

### What the numbers mean

The design baseline is the V11 reference at `bbcbf85`. During this audit, rebuilding its deployment variant reproduced the live HTML byte for byte. Its SHA-256 was `cfe14c8473f6e3506cef938aa9d82fe8ce99916e94abcde89fb61d3fc615e19e`. The checked-in editable prototype uses untranspiled JS and embedded assets. Serve it locally using [the setup instructions](appdesign.md). The live prototype and [video](design-reference/CogniTara-V11-Tour.mp4) help judge motion. The static design PNGs intentionally use reduced motion.

The tables were collected from the running V11 browser prototype at 390 × 844, 1×, light theme, full motion, using fictional data. The screen set stages 166 states with a representative entry intent. The separate interaction traces dispatch transitions against that local prototype. They record registered Web Animations, CSS animations and transitions at the state change. They do not measure dropped frames, real network latency, native OS dialogs, subsequent asynchronous updates or every permutation of arrival. Procedural drawing and later activity are described below. A fixture may include optional first-visit elements. Show those only when eligible.

Use the actual caller and event first, then the destination’s layer list. For example, the same Home has a normal tab entrance, a signed-in arrival and a returning launch. Never play all three. Delays start together at the accepted state change unless a later trigger is specified. Multiple rows do not imply a sequence of waits. During filtering or a sheet action, keep unchanged layers mounted.

## The animation contract

All lengths are logical pixels, times are milliseconds, angles are degrees. Use platform-safe insets once. Positive x travels right and positive y travels down. Resolve translations expressed in percent against the animated layer’s own dimensions. Retain the original transform order, including perspective. The end state is layout position, opacity 1, scale 1 and rotation 0 unless a track specifies otherwise.

| Curve | Exact value | Where to use it |
| --- | --- | --- |
| JS | `cubic-bezier(.18,.84,.22,1)` | Default [motion helper](design-reference/mobile.js#L89), including page and list entrances |
| CSS | `cubic-bezier(.20,.85,.23,1)` | `var(--ease)` in the stylesheets |
| Bridge | `cubic-bezier(.36,.02,.15,1)` | Departing artwork between authentication screens |
| Sheet exit | `cubic-bezier(.45,0,.8,.4)` | Dismissal from current drag position |
| Browser ease | `cubic-bezier(.25,.1,.25,1)` | CSS `ease` or omitted timing function |
| Smoothstep | `u = clamp(t,0,1)` then `u²(3−2u)` | Particle field and mesh interpolation |

**Implementation detail that changes the feel.** JS trajectories use one eased clock for the entire duration. Interpolate the properties at that eased fraction against the specified offsets. Applied offsets such as .70 on a JS animation are points on this eased timeline. CSS keyframe animations generally ease each interval separately. Check both the effect and segment easing in the data. Do not apply the curve twice. For omitted properties at an intermediate frame interpolate between the surrounding frames containing that property. A backwards fill holds the initial value through the delay. At completion return ownership to the natural style. A negative delay means the track is already partway through its cycle.

In React Native use a shared Reanimated clock for a group, e.g. `withTiming(1, {duration: 375, easing: Easing.bezier(.18,.84,.22,1)})`. Drive opacity and transform off the same progress. Keep the first frame at progress zero before the component paints. Avoid spring defaults that overshoot a monotonic curve. Use overshoot only where specified. Cancel stale work on navigation. If a gesture interrupts a moving layer, take its current presentation value as the new start.

## Navigation and layer ownership

Source [mobile.js](design-reference/mobile.js#L73), [actions.js](design-reference/actions.js#L3) and [experience.js](design-reference/experience.js#L72).

| Intent | What the user sees | State rule |
| --- | --- | --- |
| Push | Incoming scroll body x +32 → 0 and opacity .12 → 1 over 375 JS | Store page, argument, tab and scroll offset. Do not slide the entire device or animate a second outgoing screen. |
| Back | Incoming body x −32 → 0 and opacity .12 → 1 over 375 JS | Restore the caller’s selected tab and offset before paint. Popups consume Back first. |
| Root or bottom tab | Incoming body y +12 → 0 and opacity .12 → 1 over 375 JS | Reset history. Preserve the navigation indicator’s previous position if both screens have a bar. Login departure is a special case. |
| Repaint | Preserve offset and settle finite mount animations immediately | For local data changes, animate only named feedback. Retain procedural layers and ongoing clocks. |
| Segmented filter | Pill translates to selected index over 340 CSS. Rebuild only results and apply the relevant child stagger | Preserve offset and strip. Do not replay parent slide. The admin directory and teacher classroom explicitly use the tab entrance instead. |
| Replace question | Body children shift from ±20 x over 340 JS, stagger 35 | Keep the exam clock and tool positions steady. See the sitting rules below. |
| Sheet | Dimmer fades, panel overshoots and content follows on its own clock | Underlying page is inert. Keep keyboard, focus return, selection and scroll context. |

The browser inserts new headers and docks at their resting coordinates. Some **children** have separate reveals. Keep the standard navigator’s full-page slide, modal slide, large-title collapse and built-in tab fades disabled where they would stack with the reference. Honour Android Back and iOS interactive navigation. A cancelled gesture returns to the same tab and offset.

The bottom indicator is 27 × 2.5. Its left position is `10 + (barWidth − 20) × place − 13.5` where place is the centre fraction of the destination slot. Travel takes 420 CSS. The selected icon pops from scale .84, opacity .2 over 320 CSS. Hide the indicator on Copilot. Normal press scale is .954 with a 210 CSS transform transition. Respect per-control overrides, disabled opacity and pressed backgrounds in [styles](motion/styles.md).

### Stagger families

Use the matched elements **in document order**. Start i at zero and stop after the listed count. Children beyond the cap are already at rest. Every row starts from opacity 0 unless stated otherwise. These are relative to the screen change, overlapping the 375 body animation.

| Targets | First pose | Duration | Delay | Cap |
| --- | --- | ---: | --- | ---: |
| Direct scroll children with cell, toggle, panel, note, shortcuts or answerEntry classes | y 12 | 405 | 32i | 10 |
| Home statistic buttons | y 12 | 440 | 100 + 45i | All |
| Student examCard, miniGroup, planLine, receiptRow, stampBox, resultReview | y 18 | 500 | 65 + 55i | 12 |
| Teacher paperTile, deck, planPanel, monitorLink, questionItem, examPart, methodGrid buttons, liveStudent, facultyRow, courseHeader | y 17, scale .98 | 430 | 40 + 36i | 11 |
| Administrator list, card, stats, identity, paper, shortcut, strip, person, banner, metric, section, case, event and score containers | y 17, scale .975 | 475 | 38i | 13 |
| Admin bar fills | scaleX 0, keep opacity | 780 | 65i | All |

See [studentMotion](design-reference/campus.js#L70), [facultyMotion](design-reference/faculty.js#L61) and [principalMotion](design-reference/principal.js#L79). In a normal segmented filter the code runs afterPage(filter) without the separate principalMotion pass. Apply the active role’s cascade only. Repeated tracks on the same target and property use browser replacement order. Do not add two transform distances. Nested parent and child transforms do compose.

### Sheets, confirmations and notices

- Open the overlay in place. Fade its dimmer for 200 ease, black at 40% with a 7 px backdrop blur. Inset 8 on the sides and at least 9 on the bottom including the safe inset. The panel uses a 30 corner radius and the **present** animation from [v5.css](design-reference/v5.css#L47). Over 550 CSS, start y 75% of panel height, scale .84, opacity .4. At 70% reach y −5 and scale 1.003. Settle to identity. The older 450 ms sheet rule is overridden.
- Independently animate up to 12 direct sheet children, including a medallion or spacer when present. Start y 18 and opacity 0. Duration 450 JS with delay 75 + 36i. Replacing one sheet with another changes its content without a new page entrance. Formula and message menus have their own rules.
- X, backdrop and ordinary cancel invoke dismiss. Drag on a non-button header area only. Follow downward displacement with no negative motion. Release beyond **75 px** dismisses unless cancelled. Otherwise return to rest in 220 JS. Dismiss from the current transform to y 105% in 210 using Sheet exit. Fade overlay to 0 over 215 ease-in. Cleanup occurs at panel completion. Programmatic close on confirmed navigation, message-menu dismissal and reduced motion can be immediate. Restore focus whenever the opener survives.
- Normal notices rise from y 20 while fading for 320 CSS. Hide after 2450. Exam notices show for 3400. New feedback replaces and resets the prior timer. Foreground connection loss blocks interaction even if a sheet was open.

## Launch, onboarding and sign-in

### First visit

Use [motion.js](design-reference/motion.js#L40). Create one seeded 5,100-point field. Begin at the screen centre. Each point uses its assigned random values throughout the sequence. For time in seconds, assembly progress is smoothstep((age − .19u)/.72). Collapse the initial spiral onto the logo stencil. The last point lands at about 910 ms. Keep the full mark legible before the next movement.

1. At 1120–1390 ms begin individual point departures. Each point takes 930 ms to become its globe position. Move the field’s centre from mid-screen to the artwork region with smoothstep((age − 1.15)/1.06).
2. At roughly 1190 remove the opening lock. Restore pointer interaction. The top, text and bottom wrappers rise 17 over 680 CSS and fade over 500 ease. Resume the paused headline reveal. Each clipped line enters from y 115%, rotate 4°, opacity .3 over 830 CSS. The second italic line starts 105 later. Body copy starts at 240 and rises 15 over 740 CSS.
3. Finish opening mode after 2430. Keep the field alive. Never cut from a static splash image to a separate looping video.

### Chapter to chapter

Keep six destinations in order, globe → moving book → five bars → woven knot → two opposing streams → lifting lock. Tap a chapter, press the arrow or swipe horizontally with |dx| > 44 and |dy| < 70. Reusing the same index does nothing. Previous on the first chapter stays put. Beyond chapter six advances to School.

Snapshot the current point positions, including interrupted morphs. Set direction +1 for forward or −1 for reverse. Compute `b = smoothstep((elapsedSeconds − .32u)/.86)`. Interpolate coordinates and add `direction × (w−.5) × 1.36 × sin(πb)` to x and `(v−.5) × 1.95 × sin(πb)` to y. All points arrive within 1180. Leave morph mode after 1260. Replay the two line reveals and paragraph delay. The arrow glyph enters from x −15 and opacity 0 over 360 JS. Keep its circular container fixed.

### Returning launch

Resolve the correct underlying destination first. A validated membership leads to role Home. A retained school without a valid session leads to Login. Otherwise return to School after completed onboarding. The replay canvas aims at the actual centre of the Home avatar or gate art. If unavailable use 50% width and 25% height. Keep the full-screen replay opaque for 1200, fade to clear by 1780, then remove it after 2020. This uses `openHome` from v5.css. Ignore the older clip curtain.

Move the field towards the target with smoothstep((age − .9)/.88) and shrink to .16. Each particle fades with smoothstep((age − .91 − .18u)/.82). For returning Home, begin avatar scale .2 → 1.12 at offset .75 → 1 at 1380 over 490 JS. Begin the body at y 42, opacity 0 at 1460 over 710 JS. These override the standard body transition. Do not play the login success hero tilt here.

### Artwork bridge and gate

For Intro → School, School → Login, Login → School or Login → Home, capture the departing visible canvas or gate art **before** removing the old layout. Measure both centres relative to the same screen container. For the intro use the universe region centre as pivot. Mount the destination, measure its gate medallion or Home avatar, and put the copied outgoing art above both. Translate by the measured centre delta, rotate −28° and scale to .14 over 730 using Bridge. Opacity goes 1 → .62 at offset .53 → 0. Remove the copy on completion. Cancel when a target is absent or motion is reduced. See [artworkExit](design-reference/experience.js#L104). Never animate a guessed fixed distance or leave two icons visible afterwards.

School and Login draw 29 strokes from dash offset 810 over 1550 CSS, delayed 18i. Each breathes between opacity .14 and .96 over 4000 ease-in-out, alternating with delay −140i. Login rotates its drawing over 27 seconds linearly. The central seal enters from scale .2 and −48° at 220 over 900 CSS, reaching 1.09 at 65%. Gate children rise 24 over 610 JS with delay 175 + 44i, or 1210 + 44i when booting directly. A theme button turns from −120° over 400 JS.

Successful login clears the stack but uses the **forward** body entry because the old page was Login. The avatar scales .25 → 1.13 at .70 → 1, opacity 0 → 1 over 580 JS after 310. Only an actual `.hero` gets perspective 850, rotateX 24°, y 70 and opacity 0 → rest over 800 JS after 120. Resolve selectors per role. The prototype’s 520 busy wait is a fixture for an in-flight request. Use actual service completion.

On failed credentials, keep the username, clear and remask the password and focus the relevant field. Change to the lock, compress the artwork over 470 CSS, and animate the lock for 420 CSS. Move the field horizontally through 0, −4, +4, −2, +2, 0 over 340 JS. Bring the alert from y −6 and opacity 0 over 310 JS. Reveal the nearest visible alert, announce it once, and clear on edit. Never restart the whole Login entrance. See [personal.js](design-reference/personal.js#L20).

## Procedural art

These clocks come from the drawing functions. The browser animation tables cannot see inside a canvas. Port the equations and point correspondence into Skia or an equivalent native renderer. Use elapsed monotonic time. Render on the UI or graphics thread without per-frame React state updates. Keep the source geometry, cadence and seeded point order. Stop scheduling when disconnected or hidden. Avoid changing the speed to match a particular phone’s refresh rate.

| Scene | Exact drawing behaviour |
| --- | --- |
| [Launch and chapters](design-reference/motion.js#L40) | Seed 115 with the existing 32-bit generator. Use 5,100 points, device pixel ratio capped at 2, scale min(width × .332, artworkHeight × .405). Of the globe points 4,200 form the sphere and the rest form three 300-point orbit paths. Maintain perspective with factor 1 + .085z. Follow pointer target with .085 lag per drawn update. Tap propagates a radial wave for 1420 ms. Every eleventh point can sparkle. The renderer skips updates within 15 ms while active, 30 ms at rest after 1600 ms from a tap. |
| [General exam artwork](design-reference/campus.js#L1) | Hash the subject or paper name as in signature(). Draw 36 paths of 89 points on the 320-unit canvas. Each 3300 ms cycle advances through twisted ribbon, torus, curved column, five-lobed ring and rounded cube. With phase in [0,1), path j uses smoothstep((phase − .38 − .0025j)/.52). Interpolate corresponding xyz positions before projection. Preserve spin, tilt, depth opacity and the 34 ms redraw threshold. Covers and reduced motion use the fixed pose. |
| [Administrator Home](design-reference/principal.js#L54) | Draw 38 orbit sections with 95 vertices each in a 410-unit coordinate space. Scale with 1 − (1 − clamp(seconds/.78))³, then maintain the .28 radians/second angular drift and the changing ring geometry. Skip redraws closer than 32 ms. Reduced motion samples .9 seconds at full scale. |
| [Copilot](design-reference/particles.js#L55) | Welcome uses 3,200 particles. Working glyph uses 510. Time between rendered samples is at least 28 ms. Use current xyz as source for the next shape. Keep the source’s projection, tilt, radius, blink, spin and opacity. Large morph 1180, small morph 435. Progress is smoothstep(1.29 × phase − .29 × (index mod 71)/71). Use 4u(1−u) for transient scatter. |

## Student interactions

- **Home.** A swipe within the featured card needs |dx| > 48 and |dy| < .65 × |dx|. Ignore a single available paper. Wrap around the list, forward for a left swipe. Swap content locally. Copy starts at x ±24 and opacity .1 for 430 JS. Motif starts ±50°, scale .7, opacity 0 for 520 JS. Do not restart the whole Home stagger. With no remaining papers use [the completed example](design-reference/handoff/examples/student-home.done.png). The plane enters from (−48,+69), −14°, opacity 0 over 1050 with cubic-bezier(.17,.79,.25,1). A separate 5400 glide, 3300 trail and 2900 twinkles run simultaneously. See [student.css](design-reference/student.css#L260).
- **Brief → sitting.** Consent pops over 320 CSS. Start is a root replacement. While unpaused bring answers up 11 from opacity 0 over 330 JS after 60 + 33i. This entrance belongs to entering or resuming the sitting. It must not replay on every tap, clock tick or autosave.
- **Next, Previous, map jump and subject change.** [shiftQuestion](design-reference/actions.js#L43) closes the overlay, clears reader selection and moves to the selected index. Reset question scroll. Keep the watch and dock visually stable. Move the active subject from the old measured left minus the new left back to zero over 340 JS. In document order move reference block, stem, options and save line from x +20 for forward or −20 for backward, opacity 0 → 1 over 340 JS, stagger 35. If the first block is the stem its delay is zero. See [Next question](motion/transitions.md#next-question). The figure and passage tables show initial mounting. Use this local transition when reaching them from another question.
- **Answer.** Invert the selected option, scale .97 → 1 over 240 JS. No extra tick on the option. Where present update the active section count from y 4 and opacity .1 over 300 JS. Pulse the saved icon .3 → 1.25 → 1 over 400 JS on acknowledgement. Flag scales .82 → 1 over 260 JS. Changing the reader lifts it 10 from transparent over 400 JS. Expanding uses the reading sheet. Zoom adjusts content from 75% to 300% by 25%.
- **Calculator.** Key press scale .9 and JS feedback .89 → 1.025 → 1 over 220. The computed result rises 12, opacity .15 → 1 over 340 on evaluation. Keep ordinary digit input immediate. Map filters replace the sheet. A map number launches the directional question change directly. Leaving uses a confirmation while the clock continues.
- **Live events.** The needle turns in 60 seconds, changing to 6 seconds at ≤60 seconds remaining with the high contrast watch. On extra time, update the deadline, signal the change and scale the watch 1.14 → 1 over 540 JS. Pause closes any open panel and uses a tab entrance on the held body. Its 14 rings breathe over 3000 each, offset −150i, scale .64 → 1 and opacity .11 → .6. Requesting resume changes the controls locally. Authorised resume uses the tab entrance and exam notice. Reconcile server timing independently of animation. See [invigilation.js](design-reference/invigilation.js#L40).
- **Submit or timeout.** No timed-out confirmation. On accepted submission, close overlays and reset to receipt. Stamp sparks run 960 with delay 150 + 15i. At 110 bring the receipt from perspective 600, rotateX −14°, y 28, opacity 0 over 770 CSS. At 370 draw the 54-unit check stroke over 580 CSS. Receipt rows have their own overlapping stagger. Keep pending scores hidden. In Results count only the released average over 950 with round(target × (1−(1−t)³)). See [receipt tracks](motion/transitions.md#submit-to-receipt) and [score count](design-reference/work.js#L20).

## Authoring, monitoring and administration

1. **Create or edit.** Choosing a creation method immediately removes the sheet and pushes the chosen screen. Saving a new paper sets Papers as the return target and enters Paper with forward body motion. Saving settings or an individual question returns through Back. Save & next calls the forward render in the same editor. Use the same transitions for delegated or administrator Common Entrance authoring only within its active desk. Keep ordinary and JAMB authoring teacher-only.
2. **Formula editor.** Keep the original field selection while the formula layer is open. Fade the layer over 210 and use the 550 present panel. Display rescales from .9, opacity .2 over 300 JS. Inserted inline tokens animate from .68, opacity .1 to 1.08 at .70 to 1 over 380 JS. Close the layer and restore the insertion point without resetting the editor. See [visual.js](design-reference/visual.js#L164). Replacing a section or group opens its dedicated sheet. Ordinary teacher preview and administrator test/reader pages use directional body motion on page turns. In [Common Entrance preview](design-reference/admission.js#L112) both directions call the default forward render. Preserve these different behaviours.
3. **Live support.** Filtering refreshes the current list. Opening a sitting is a session sheet. Keep clock updates inside the row or active sheet. Never reboot the row cascade on every heartbeat. Changes appear on the affected learner’s current sitting after acknowledgement. Follow [faculty.js](design-reference/faculty.js#L190) and [records.js](design-reference/records.js#L113) for scope.
4. **Administrator actions.** [doneAdmin](design-reference/principal.js#L24) closes the sheet, then either repaints, returns via Back or resets to a named root. Resolve its argument. Access confirmation repaints in place, then pulses the main power control .78 → 1.09 at .62 → 1 over 480 JS. The selected role must remain unchanged until confirmation. Starting a prepared paper updates the desk in place. Removal resets to Papers. Changing the People role uses vertical tab entry. Ordinary status filters repaint without page motion.
5. **Additional detail screens.** The two teacher paths without a dedicated measured state are [attachView](design-reference/conversation.js#L361) and [planEdit](design-reference/mentor.js#L57). The attachment control pushes the file or paper chooser using the forward scroll entrance. Selecting the draft attaches context and resets to Copilot with the paper action sheet. Review plan pushes the editor. Expand question choices in place and use a sheet for individual edits or destructive removal confirmation. Approval goes Back and reveals the relevant conversation turn. Use [the attachment trace](motion/transitions.md#open-attachments) and the [plan examples](design-reference/handoff/examples/teacher-copilot.proposal.png).

## Copilot choreography

Use [conversation.js](design-reference/conversation.js), [personal.js](design-reference/personal.js#L150), [particles.js](design-reference/particles.js) and [mentor.js](design-reference/mentor.js). Preserve the independent lifetimes of the top bar, scrolling chat, composer and navigation.

1. **Enter.** On a new conversation combine the root body entrance with the welcome container’s y 36, scale .93, opacity 0 → rest over 660 JS. The canvas has its own cloudIn treatment. Rotate the large target every 3450 through robot → knot → atom → book → robot → chart → knot. Existing chat opens at the latest turn. Do not mount a welcome flash in a restored thread.
2. **Greeting.** Device local hour selects Still up before 05, Early bird before 07, Good morning before 12, Good afternoon before 17 and Good evening thereafter. Rotate the contextual heading every 6900. Enter from y 10, blur 4 and opacity 0 over 620 JS. Suspend during composer focus, nonempty input, open menus, tour and hidden state. Reduced motion suppresses rotation. Refresh rotates its glyph from −200° over 500 JS and replaces suggestions only.
3. **Menus.** History and Tools are the exceptions to the body-only rule. History’s screen starts at x −70%. Tools starts y +100. Both start at opacity .3 and settle over 390 JS while the inner route transition runs. Stagger rows from y 12 and opacity 0 over 360 JS after 38 × min(i,10). Tools category results rise 12, opacity .1 over 400 JS. Search updates in place. Returning through Back enters the prior chat body from −32.
4. **Send.** Measure outgoing canvas centre and composer top before changing the layout. Clear transient suggestions, quote and attachments, swap Send for Stop. Place the right-aligned outgoing bubble without a flag. It starts at y max(0, composerTop − finalBubbleTop), scale .89 and opacity .2 for 490 JS. The small work canvas starts at the old-to-new centre delta, scale 2.7 and opacity .55 for 590 JS. Both run in parallel. In an existing thread omit the canvas flight when there is no source. Keep a single small canvas throughout the task.
5. **Work.** For each actual agent state, morph to the corresponding shape over 435. The label enters from y 6 and opacity 0 over 300 JS. The three status segments change backgrounds over 380. V11 examples wait 640 then 520 then 520, or 870 then 810 then 810 for a paper. The connected app must follow actual work events. Never manufacture completed steps or hold a finished response for these example waits.

| Work | First | Second | Third |
| --- | --- | --- | --- |
| New paper | Atom · planning | Book · selecting questions | Tick · checking keys |
| Existing draft | Page · reading | Lens · comparing | Tick · checking keys |
| Readiness | Page · questions | Lens · choices | Tick · timing |
| Reports or scores | Lens · records | Chart · results | Page · summary |
| General | Knot · thinking | Atom · connecting details | Page · preparing reply |
| Approved plan | Page · set up | Book · add or edit | Tick · verify |

6. **Reply.** Preserve the previous scroll offset while replacing the transient work region. Only children after the user bubble rise from y 13 and opacity 0 over 415 JS after 120i. Plain replies with no child markup and ≤900 characters can reveal words from blur 2/opacity 0 over 330 ease after round(i × min(27,470/wordCount)). Do not split rich text or equations. If remaining space below the previous viewport exceeds 30, reveal the new turn at the start. On cancellation stop the current operation, restore the draft and quote, and keep stale replies from appearing.
7. **Forms, plans and follow-ups.** Insert forms inline, scroll to the new turn and reveal it from y 20 over 430 JS. Validate inline. Close cancelled or submitted forms without leaving the thread. Approval returns from Review plan to its existing turn. During execution change the progress width over 390 CSS and bring each new label from y 6, opacity .1 over 350 JS. Example work advances every 620. On phase replacement raise the card from y 8 and opacity .25 over 410 JS. Add follow-ups for the latest idle turn only. Auto-follow the bottom if the previous bottom gap was under 64. Preserve the original plan and permission checks.
8. **Hold.** At 450 of uninterrupted contact open the message actions. Cancel on >10 px movement, scrolling, release or pointer cancellation. Suppress accidental follow-through for 410. Anchor the menu 18 from the sender’s side. Clamp top between 12 and height − panelHeight − 20, aiming for messageTop − 12. Scale .89 → 1.018 at .70 → 1 with opacity 0 → 1 over 310 JS. Dismiss directly. Preserve copy, select, reply and sender-specific actions. This is a contextual menu, distinct from the full history and Tools screens.

## Tours, reconnect and interrupted actions

**Tour entry.** Invitation and Profile replay start at y 11, scale .966, opacity 0 after 250 over 550 CSS. Compass runs for 1300. Use the role step order and exact target selectors in [experience.json](design-reference/handoff/experience.json). Opening a tour saves page, offset and tab. Make the underlying view inert. Render previews at their settled finite animation state. Keep the spotlight and coach alive when the preview changes.

**Moving the spotlight.** Fade it in over 300 ease and introduce the coach over 470 CSS. Measure after layout. Expand the target rectangle by 6 per side and respect the 6 edge minimum. Place the coach with 18 separation, 14 screen margin and 10 minimum clearance after clipping. Prefer below when enough space exists or that side has more room. Animate position over 520, dimensions over 500, card top over 430 CSS. New words enter x +16 for forward or −16 for previous and opacity .1 over 370 JS. Recalculate after rotation, text resizing or safe-area change. Swipe requires |dx| > 65 and |dy| < 48. See [tour.js](design-reference/tour.js#L107). Finish or Skip removes the overlay and restores the caller with Back motion, focus and offset. Practice cannot perform a real action.

**Lost connection.** End an open tour, save focus and suspend touch access to page and sheet. Keep the current page alive. Use [the signal drawing](design-reference/motion.js#L217) and [network styles](design-reference/style.css#L229). Each side has 25 wave paths offset by −42i. On recovery move the mirrored ends inward 32, hide the echoes and pop the join marker after 300 over 370 CSS. Headline and paragraph enter y 20, opacity 0 over 550. Begin the exit at 1340, y −25 and opacity 0 over 420 CSS. The reference removes the layer at 1750, restoring focus and modal state. Reduced motion removes it after 450. A failed retry keeps the screen. Reconcile the actual exam clock before resuming.

**Update.** Show the update sheet over Connection & updates. An active sitting takes priority. The example’s 2200 completion toast is simulated. Use verified install progress in the connected app.

**Reduced motion.** Skip the launch replay, large spatial movement, shakes, auto-rotating headings and morphs. Draw a readable endpoint. Preserve all state changes, focus and feedback. Never depend on an animation callback to enable navigation, apply an answer or submit an exam. Avoid stale completion handlers after a rapid tab change, new request, pause or orientation change.

## If a transition is still ambiguous

Follow [the clarification process](DESIGN_DECISIONS.md). Supply the owner with the filled GPT 6.3 Astra prompt including origin, destination, action, timestamps, affected layers, theme, viewport, SHA, expected behaviour and observed mismatch. Continue unaffected fixes. After an amendment, fetch the reference branch and rerun the affected recordings.
