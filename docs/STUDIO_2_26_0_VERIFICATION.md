# CogniTara Studio 2.26.0

[Windows x64 installer](https://github.com/Emmaco08/cognitarapp/releases/download/v2.26.0/CogniTara-Studio-Setup-2.26.0-x64.exe) · [First setup video](studio-2.26/Studio-2.26-Onboarding.mp4) · [Checksums and update files](https://github.com/Emmaco08/cognitarapp/releases/tag/v2.26.0)

## On a school computer

1. Finish any live and paused papers. Schedule the upgrade outside exam hours.
2. In **Backups**, make a local backup and save a second copy on a separate drive.
3. Use **Settings → Updates** or run the **Setup** installer. Wait for **Continue to Studio** before reopening your school.
4. Check the school, school term and licence. Start the server and open the address on the Server page from another computer on the same network. On the host itself, use [the local homepage](http://127.0.0.1:5000/).
5. Try a practice paper before your next live session. Check any uploaded question images on the student computer.

## See first setup again

An upgrade keeps your setup. Watch the 35-second video with optional English subtitles to see the first run. It uses the Studio renderer with a demonstration school. The email and licence steps are simulated. Use your own email and keep admin recovery codes private. For a hands-on rehearsal, use a clean Windows virtual machine with a test account. Leave the working school's data folder and licence intact.

## Taking a paper

On the dashboard, choose **Review exam**. Check the title and time limit, then choose **Start exam** and confirm. A student with a running attempt should use **Resume exam**.

<img width="760" src="studio-2.26/paper.png" alt="A Biology question with option B selected. The timer and Submit are above. The navigation bar is below.">

Select an answer by clicking anywhere on its row. Check for **Saved**. Use **Questions** to see the entire paper and jump to the next unanswered item. Escape closes the map. Calculator availability follows the exam settings. In JAMB papers use the subject tabs to move between subjects.

<img width="760" src="studio-2.26/map.png" alt="The question map beside the current question with an action for finding unanswered questions.">

If the paper pauses, follow the on-screen directions and contact your supervisor. Before submitting, review any unanswered items. The school controls when students see their marks and admission decisions.

<img width="260" src="studio-2.26/ce360End.png" alt="Released Common Entrance result with marks and decision."> <img width="260" src="studio-2.26/jamb360End.png" alt="JAMB breakdown with one subject per card on a narrow screen.">

## Verification

All screenshots use test data. The [Windows build](https://github.com/Emmaco08/cognitarapp/actions/runs/52025158840) packages commit 44fee23.

- The local Python suite covered 138 cases. Eight browser scenarios covered saving, revising and restoring answers, disconnects, resumption, attempts moved to another computer, offline access and responsive layout.
- A separate browser exercise submitted each exam format at 360 and 1280 pixels using test responses. Each sent one submission. Four Common Entrance visibility modes were checked. The JAMB map was tested with a gap in the current subject, a gap in another subject and a fully answered paper.
- The Studio renderer was checked at widths from 800 to 1920 pixels. The update completion controls were checked at 1050 × 540, 1260 × 600 and 1440 × 900. Password recovery used a simulated email service.
- The test database referenced an uploaded question image absent from the test machine. The missing image was not recreated. Verify your school's uploaded media separately.
- The Windows runner passed installation tests in Program Files, a custom path containing spaces and a per-user installation. The Windows files are unsigned. Verify the SHA-256 digest against the published checksums before opening the installer.
- Download verification covered the setup file, update file, update feed, patch manifest and all 191 patch entries. The renderer extracted from the published patch passed the setup, notification, update card, navigation, support and settings checks in Chromium. This exercise used sample data without connecting to a live school.
