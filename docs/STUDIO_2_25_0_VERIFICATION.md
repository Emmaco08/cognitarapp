# CogniTara Studio 2.25.0

[Windows installer](https://github.com/Emmaco08/cognitarapp/releases/download/v2.25.0/CogniTara-Studio-Setup-2.25.0-x64.exe) · [Release files and checksums](https://github.com/Emmaco08/cognitarapp/releases/tag/v2.25.0) · [Windows build](https://github.com/Emmaco08/cognitarapp/actions/runs/51989489312)

## Upgrade a school PC

1. Finish open attempts, including paused and Common Entrance papers. Schedule the upgrade outside exam hours.
2. In **Backups**, save a fresh local backup and keep a separate copy on another drive.
3. Open **Settings → Updates** and check for updates. For a manual installation, use the **Setup** file above. Compare its hash with the entry in `SHA256SUMS.txt` before opening it. This build is unsigned, so Windows may show an unknown publisher warning. Checksums verify file integrity only.
4. After restart, check the school name, class list and server address. Try a practice paper from a second device before the next live exam.

## Recover a Cloud password

Open **Cloud → Sign in → Forgot password?**. The same link appears on the school account step during setup.

<img src="studio-2.25/reset-card.png" width="390" alt="The Reset cloud password dialog asks for a school email and offers Send code.">

Enter the email registered to the school. Enter the six-digit code from the email, choose a password of at least eight characters and repeat it. Select **Reset password**, then sign in with the new password.

If you used the wrong address, select **Change email**. If the email is missing, check your connection and spam folder. You can resend the code when the countdown ends. Keep the code and passwords out of support reports. This process changes the Cloud account password. The local administrator login has separate recovery codes.

## Open the school portal

On the server PC, open [the local homepage](http://127.0.0.1:5000/). On a different computer or phone, connect to the same school network and use the server address shown in Studio. Select **Sign in** and choose Student, Teacher or Admin. Common Entrance candidates have a separate link.

- **Students** can check the paper and time limit before starting. Select an answer anywhere in its row. **Next unanswered** jumps to a blank question and wraps around to earlier questions. On a JAMB paper this can switch subjects. Check the question grid before submitting. A submitted paper can still be awaiting score release.
- **Teachers** can open an exam section, add a question and use the formula toolbar in the question or answer editor. Choose a type and fill in its boxes. **Math symbols** opens the keypad. **More** includes integrals, derivatives, sums, limits, matrices and the quadratic formula. Check **Student view**, insert the formula, mark the correct answer and save the question. Click an inserted formula to edit it.
- **Administrators** can use the dashboard to reach exam control, student approvals and live support. Check the selected exam and student before pausing or resuming an attempt.

<img src="studio-2.25/fractions.png" width="505" alt="A teacher enters x plus one over four. Student view displays the typeset fraction above Insert formula.">

## Verification

The release source is [783d64c](https://github.com/Emmaco08/cognitarapp/commit/783d64c38e4183c6105450b9f837f5d093f4480a).

- Local regression runs passed 138 Python tests and seven native updater tests. The Python count includes 22 checks for school administration, registration, Common Entrance delegation and JAMB, using an isolated copy of a local question bank. The compiled desktop recovery and update integrity scripts passed.
- Chromium exercised sign-in, a regular paper, single answer changes, reload, disconnect, resume and transfer to another computer. The previous session lost write access. Tests at 360, 375, 768 and 1280 pixels detected no horizontal page overflow.
- Additional browser checks used sample Common Entrance and JAMB papers with simulated server replies for navigation. A teacher created, edited and saved a fraction against a disposable local database. All six additional formula templates rendered.
- The compiled renderer opened all six setup steps and both themes in Chromium. Both password recovery entry points were exercised with simulated Cloud replies, including mismatched passwords, an invalid code and recovery success. No live email was sent or real school password changed.
- The Windows build passed the 201-route baseline, engine smoke test, packaging and silent installation checks. This did not include a manual Windows desktop walkthrough.
- The published setup, updater, patch and manifest matched the release checksums. The update feed matched the updater's SHA-512. The patch contained 188 verified files, including the packaged Studio recovery controls and matching local portal assets.

The SHA-256 for `CogniTara-Studio-Setup-2.25.0-x64.exe` is `8daab56f1ed89abd41d5e8589136ac48c39ba5e5fe7a2b129a9f66c4a2122954`.
