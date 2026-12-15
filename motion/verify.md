# Verify the existing native app against V11

The goal is to repair real mismatches. Begin with a recording of the current app. Keep the existing stack, data and functioning flows. Do not regenerate the project, deploy anything or replace the reference. Read [the main motion guide](../appmotion.md) and keep [the screen index](index.md) open.

## Compare one change at a time

1. Write down source screen, action, destination, theme, viewport, connection state and account. Record the app revision and design SHA. Select identical fictional content and state where possible. Keep real learner information out of videos and reports.
2. Run the editable prototype locally at `http://127.0.0.1:8099/public/index.html` as described in [appdesign.md](../appdesign.md). Check against the live appdesign site. Set 390 × 844, 1×, device scale 1, touch enabled, full motion, 100% page zoom and the matching theme. Confirm `matchMedia('(prefers-reduced-motion: reduce)').matches` is false. The reference gallery uses reduced motion for layout. It cannot show the correct timing.
3. Record both targets at their real frame rate. Prefer 60 fps or faster without artificially slowing the app. Capture at least 500 ms before the trigger and through the last delayed child. Let welcome animation run long enough for two target changes. Also test on an Android release-like build with debugger overhead removed.
4. Align t=0 to the **same trigger**. Use touch acceptance for gestures, content mount for page entry, service acknowledgement for changes and actual stage events for Copilot. Record network waiting separately. Compare the native app and browser at real speed, then at ¼ speed. Cropping system chrome is fine. Never stretch the image to fit a mismatched aspect ratio.
5. At 60 fps frame n is about n × 16.67 ms from the trigger. For example, 375 ms is 22.5 frames, 550 is 33, 730 is 43.8. Inspect the nearest frames at start, 25%, 50%, 75%, finish and the last delayed child. Add explicitly keyed overshoot frames. Confirm where stationary layers are and whether touch is available.
6. Correct the shared component first if the same symptom repeats. Recheck every affected role. Compare endpoints using [compare.py](../design-reference/compare.py) and [the geometry contract](../design-reference/STRICT_DESIGN.md). Static comparisons cannot approve a transition. Use real motion evidence as well.
7. Repeat in dark mode, at 320 × 640 and 430 × 932, with reduced motion, a larger font, a keyboard, mid-gesture cancellation and interruption. Use OS safe-area adjusted logical coordinates on devices. Run offline/reconnect and a live exam pause while another panel is open. Check the resulting focus and scroll offset.

### How to use the captured data

Read the matching role file, for example [student.json](screens/student.json), keyed by state ID. Read [transitions.json](transitions.json) when the event is available. Look up each `effect` in [effects.json](effects.json). The following read-only example runs from the reference repository root.

```python
from pathlib import Path
import json

motion = Path("motion")
def read(path):
    return json.loads((motion / path).read_text(encoding="utf-8"))

effects = read("effects.json")
entry = read("transitions.json")["Next question"]
for track in entry["tracks"]:
    spec = effects[track["effect"]]
    print(track["target"], track["delay"], spec["duration"], spec["curve"], spec["frames"])
```

Track targets identify layer paths within the prototype. Square brackets give action IDs. Repeated paths are ordered siblings. CSS and JS may both target the same property. Check replacement order. Apply theme variables, current dimensions and responsive rules on the target. If a transition’s values are pixel coordinates in a trace, remeasure the actual source and destination. Only copy invariant distances. A browser matrix or computed RGB is a sampled outcome.

### Worked example · next question with a passage

[The measured sequence](transitions.md#next-question) has seven elements. No new route is pushed.

| Layer | Start ms | End ms | Initial x and opacity |
| --- | ---: | ---: | --- |
| Reference | 0 | 340 | +20 and 0 |
| Question stem | 35 | 375 | +20 and 0 |
| A | 70 | 410 | +20 and 0 |
| B | 105 | 445 | +20 and 0 |
| C | 140 | 480 | +20 and 0 |
| D | 175 | 515 | +20 and 0 |
| Save line | 210 | 550 | +20 and 0 |

Use the JS curve. The body finishes 550 ms after the trigger. Previous uses −20. Without a reference, shift all subsequent starts 35 ms earlier. In a four-choice question without a reference, the final line ends at 515 ms. The timer must still run. Never fade the header or slide the entire footer. Interrupt midway with a second navigation and verify the previous callback cannot overwrite the new question.

## Minimum recording set

| Flow | What must be visible |
| --- | --- |
| Fresh open → all chapters → School | Stencil formation, first release, forward and reverse morphs, interruption, skip and final bridge |
| Resolve → Login → rejection → edit → success | Measured art handover, alert, shake, retry, successful avatar and content timing |
| Warm open for each role | Settled target below the overlay, correct aim, no onboarding replay or extra login tilt |
| Home tabs → detail → Back | Anchored headers, indicator movement, correct x sign, scroll and selected segment restoration |
| Home invitation → tour → Profile replay | All 24 steps, spotlight position, words, reverse, exit restoration and no writes |
| Home hero → Exams → sitting | Card swipe, filter, briefing consent and answer sequence |
| Passage → figure → map → calculator | Reader zoom, question-only motion, sheet replacement, interrupted drag and evaluation |
| Pause → extension → resume → submit → Results | Clock continuity, held state, one receipt, released and unreleased branches, timeout and completed state |
| Papers → Create → section and group → formula → preview | Editor selection, inline token, preview direction, save and save-next |
| Copilot → history → tools → turn → plan | Entry direction, context attachment, forms, bubble/particle handoff, live stages, approval, completion and cancellation |
| Long press → reply → restore | Hold threshold, scroll cancellation, menu position and quote |
| Class list → learner → progression | Roster switch, filters, forms, confirmation and focus return |
| Administrator access, papers and People | Pause/cancel, restore, power bounce, directory switch, confirmed start and permissions |
| Common Entrance → desk → applicant | Delegation, structure, grade filtering, candidate actions and return targets |
| Disconnect with a panel open → reconnect | Timer policy, inert layers, preserved panel and focus after recovery |

## Review criteria

Suggested engineering targets are within one rendered frame for a fixed-duration start or finish on equivalent hardware, and about one logical pixel for invariant element positions. Record differences caused by font rasterisation, OS chrome, renderer cadence or platform accessibility. Keep a distinction between the elapsed clock and intentionally throttled procedural redraws. Do not force a 28 ms particle redraw schedule to determine the time of a 375 ms page transition.

| Observed problem | Check first |
| --- | --- |
| Two slides, black flash or header drifting | Native navigator transition plus app-level transition. Confirm which layer owns the move. |
| Motion is stiff or too bouncy | Incorrect curve, default spring, double easing or applying CSS easing to JS offsets |
| First frame flashes the final layout | Delayed values applied after paint or missing backwards fill |
| Entering and returning look identical | Lost navigation intent or previous offset |
| Entire list moves on every answer | Remount caused by unstable keys, data polling or route state |
| Artwork jumps near the end | Measurement taken before layout, physical vs logical coordinates, wrong pivot or double inset |
| Robot restarts on every stage | Canvas replaced or next morph starts from the original shape |
| Sheet is slow to close | Extra exit on programmatic navigation or two stacked modal transitions |
| Text shifts after the animation | Font not loaded, incorrect weight or wrong line metrics during initial measure |
| UI is still while the reference moves | Reduced motion, hidden app, stale lifecycle flag or using static design PNGs as timing evidence |

Write results in the implementation workspace. For each recorded defect include the reference ID, origin, trigger, expected clock and layer, observed before/after times, changed source path, tests, recording location and remaining discrepancy. State which cases could not be tested. Keep the reference files unchanged. A successful static screenshot match alone does not establish motion parity.

If evidence conflicts, use [the owner clarification procedure](../DESIGN_DECISIONS.md) and include timestamps from both recordings. Continue independent fixes.
