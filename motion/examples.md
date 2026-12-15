# Additional catalogue states

The catalogue includes 139 base states, 24 tour steps, these 16 additional examples and 33 alternate dark examples. The measurement set also includes the three role-specific Home invitations. They reuse the same event timelines. Use the dark appearance of the matched screen, with the same motion preferences.

[Timing and interaction rules](../appmotion.md) · [All state guides](index.md)

| Example | Trigger and behaviour |
| --- | --- |
| [teacher-copilot.proposal](../design-reference/handoff/examples/teacher-copilot.proposal.png) | Keep the chat and composer mounted. After reply reveal, enter the proposed plan in the next 120 ms slot. Review opens the plan editor. |
| [teacher-copilot.work](../design-reference/handoff/examples/teacher-copilot.work.png) | Return from Review to the same turn. Move the label and progress fill as each approved action runs. Reuse the small particle field. |
| [teacher-copilot.completed](../design-reference/handoff/examples/teacher-copilot.completed.png) | Replace the plan card locally over 410 ms. Follow the bottom only when within 64 px. Opening the result pushes Paper. |
| [teacher-copilot.hold](../design-reference/handoff/examples/teacher-copilot.hold.png) | At 450 ms of steady contact, show the menu on the sender’s side. Follow the contextual 310 ms scale sequence. |
| [teacher-copilot.quote](../design-reference/handoff/examples/teacher-copilot.quote.png) | Dismiss the contextual menu immediately. Show the quote above the input. Preserve its text through cancellation and clear it on send. |
| [teacher-copilot.thread](../design-reference/handoff/examples/teacher-copilot.thread.png) | Open a conversation from history. Reset to the chat tab with that conversation at its latest turn. Skip the empty welcome sequence. |
| [teacher-compose.builder](../design-reference/handoff/examples/teacher-compose.builder.png) | Formula layer fade and panel entrance. Keep the underlying selected field and cursor. Template changes refresh the mathematical display. |
| [teacher-compose.rendered](../design-reference/handoff/examples/teacher-compose.rendered.png) | On insertion, close the formula layer and animate the new inline token over 380 ms. Keep the question editor mounted. |
| [teacher-compose.option](../design-reference/handoff/examples/teacher-compose.option.png) | Keep the chosen answer input as the insertion target. Correctness selection changes locally and keeps the rest of the answer list stationary. |
| [teacher-compose.verify](../design-reference/handoff/examples/teacher-compose.verify.png) | Show a question preview in a sheet. Closing it returns to the editor with its current data. Preserve the math rendering. |
| [student-home.done](../design-reference/handoff/examples/student-home.done.png) | Use the paper plane, moving trail and stars as described in the Home section. Keep stats and recent results accessible. |
| [student-exams.empty](../design-reference/handoff/examples/student-exams.empty.png) | Keep the selected segment in view. An empty segment swaps its content in place. Its action can move the pill to another segment. |
| [teacher-copilot.early](../design-reference/handoff/examples/teacher-copilot.early.png) | Apply the local-hour greeting when entering the empty chat. Rotate contextual headlines every 6900 ms, independent of the 3450 ms particle shape clock. |
| [teacher-copilot.morning](../design-reference/handoff/examples/teacher-copilot.morning.png) | Apply the local-hour greeting when entering the empty chat. Rotate contextual headlines every 6900 ms, independent of the 3450 ms particle shape clock. |
| [teacher-copilot.afternoon](../design-reference/handoff/examples/teacher-copilot.afternoon.png) | Apply the local-hour greeting when entering the empty chat. Rotate contextual headlines every 6900 ms, independent of the 3450 ms particle shape clock. |
| [teacher-copilot.evening](../design-reference/handoff/examples/teacher-copilot.evening.png) | Apply the local-hour greeting when entering the empty chat. Rotate contextual headlines every 6900 ms, independent of the 3450 ms particle shape clock. |

## Source lookup for local interactions

These source links cover direct calls to the shared JS animation helper and native browser animate method in the V11 snapshot. Check the caller’s conditions and active view. They include optional and fallback paths. CSS transitions are in [styles.md](styles.md). Procedural layers are in [the drawing guide](../appmotion.md#procedural-art).

| File | Enclosing function and line |
| --- | --- |
| actions.js | [shiftQuestion · 57](../design-reference/actions.js#L57), [shiftQuestion · 60](../design-reference/actions.js#L60), [act · 87](../design-reference/actions.js#L87), [act · 88](../design-reference/actions.js#L88), [act · 92](../design-reference/actions.js#L92), [releaseDrag · 242](../design-reference/actions.js#L242) |
| campus.js | [studentMotion · 81](../design-reference/campus.js#L81) |
| conversation.js | [aiAfter · 25](../design-reference/conversation.js#L25), [aiAfter · 26](../design-reference/conversation.js#L26), [runReply · 178](../design-reference/conversation.js#L178), [runReply · 181](../design-reference/conversation.js#L181), [runReply · 193](../design-reference/conversation.js#L193), [showWork · 211](../design-reference/conversation.js#L211), [msgMenu · 226](../design-reference/conversation.js#L226), [conversationAction · 290](../design-reference/conversation.js#L290), [updatePlanTurn · 347](../design-reference/conversation.js#L347), [updatePlanTurn · 355](../design-reference/conversation.js#L355) |
| experience.js | [changeTheme · 19](../design-reference/experience.js#L19), [arrive · 47](../design-reference/experience.js#L47), [arrive · 48](../design-reference/experience.js#L48), [afterPage · 77](../design-reference/experience.js#L77), [afterPage · 80](../design-reference/experience.js#L80), [afterPage · 81](../design-reference/experience.js#L81), [afterPage · 85](../design-reference/experience.js#L85), [afterPage · 88](../design-reference/experience.js#L88), [decorateSheet · 94](../design-reference/experience.js#L94), [artworkExit · 132](../design-reference/experience.js#L132) |
| faculty.js | [facultyMotion · 67](../design-reference/faculty.js#L67) |
| invigilation.js | [grantTime · 79](../design-reference/invigilation.js#L79) |
| mentor.js | [revealTurn · 55](../design-reference/mentor.js#L55) |
| mobile.js | [dismiss · 52](../design-reference/mobile.js#L52), [dismiss · 53](../design-reference/mobile.js#L53), [motion · 90](../design-reference/mobile.js#L90), [render · 107](../design-reference/mobile.js#L107), [render · 109](../design-reference/mobile.js#L109), [render · 110](../design-reference/mobile.js#L110), [render · 112](../design-reference/mobile.js#L112) |
| motion.js | [moveChapter · 32](../design-reference/motion.js#L32), [cyclePaper · 277](../design-reference/motion.js#L277), [cyclePaper · 278](../design-reference/motion.js#L278) |
| personal.js | [signInProblem · 35](../design-reference/personal.js#L35), [signInProblem · 36](../design-reference/personal.js#L36), [startWelcome · 185](../design-reference/personal.js#L185), [personalAction · 193](../design-reference/personal.js#L193) |
| pocket.js | [pressKey · 38](../design-reference/pocket.js#L38), [pressKey · 55](../design-reference/pocket.js#L55) |
| principal.js | [principalMotion · 85](../design-reference/principal.js#L85), [principalMotion · 86](../design-reference/principal.js#L86), [directAction · 118](../design-reference/principal.js#L118) |
| room.js | [recordChoice · 86](../design-reference/room.js#L86), [recordChoice · 88](../design-reference/room.js#L88) |
| tour.js | [paintTour · 126](../design-reference/tour.js#L126) |
| visual.js | [fxInputs · 164](../design-reference/visual.js#L164), [mathAction · 194](../design-reference/visual.js#L194) |
