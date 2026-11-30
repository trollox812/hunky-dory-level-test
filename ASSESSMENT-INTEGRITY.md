# Hunky Dory Academy assessment integrity

## What students and staff will see

Students get a short independent-work notice before starting, with expandable Korean and Simplified Chinese instructions. The full page declares English and asks translation engines to leave its text unchanged. The app applies this to content added as students progress, including grammar, vocabulary, reading and writing, and to feedback and the multilingual warning.

During the test, the app checks for translation markers on the document and compares the current assessment text with the original text it rendered. It also watches the document language and text attributes such as image descriptions and placeholders. It refreshes its comparison when it renders a new question or section. A recognised browser translation class, or both a change away from English in the document language and an unexpected assessment text change, is treated as confirmed. Either change alone is recorded as suspected. Normal device language preferences are ignored.

Confirmed translation opens a warning in English, Korean and Simplified Chinese and pauses progression, including any pending question advance and the writing countdown. In the browser's translation menu, choose **Show original** or the equivalent, leave the test open and select **Check and continue**. The app resumes once the indicators have cleared and the monitored content matches. Answers and drafts stay in the open page. Reloading, closing the page or using a translator that opens a replacement page can lose in-progress work.

Copying selected question text, answer choices and reading passages is restricted. Paste attempts in writing and picture-answer fields are counted and blocked. The existing writing drag-and-drop restriction is retained. Registration fields remain editable with normal paste support. When the page goes into the background, the app counts one departure and measures how long it stays hidden. Phone locks, app switching and tab switching can all produce that signal. The app cannot identify the reason, and a visible but unfocused browser window may register no departure. There is no camera, microphone, screenshot blocking or device fingerprinting.

## Reading the report

Staff receive a separate integrity record alongside the existing academic result. The start is when the student selects **Let's start!** and the end is when the last writing step is completed and the result is prepared. The two timestamps use UTC. Duration includes time away and time spent restoring original English. The writing countdown pauses during a confirmed translation warning. The academic score and placement follow the existing assessment rules.

| Status | Default criteria | Example |
| --- | --- | --- |
| No concerns detected | No confirmed or suspected translation, copy or writing paste attempts, and visibility activity below the thresholds. | One brief departure lasting 3 seconds, with no other signals. This status does not guarantee an independently completed test. |
| Review recommended | Any suspected translation, copy attempt or writing paste attempt, at least two departures, or at least 10 seconds hidden in total. | Two departures lasting 4 seconds in total, with no translation signals. |
| Teacher review required | At least one confirmed translation event or at least three combined copy and writing paste attempts. | One confirmed translation event, one warning and English restored before the student continued. |

The optional `integrity` object in `config.js` can override `significantAttemptsForTeacherReview`, `awayMillisecondsForReview` and `tabSwitchesForReview`. A developer can change these defaults if the academy chooses a different review policy. Signals support a staff conversation and can reflect ordinary device behaviour. They do not alter marks. The browser supplies the report, so it should be considered one source of evidence.

## Browser compatibility and manual checks

The standard `translate="no"` attribute, the conventional `notranslate` class and the Google `notranslate` meta directive are complementary. Engines can use different translation services and may ignore those signals. A translation displayed in a browser overlay, extension, operating-system tool or on a second device may leave no page evidence. The academy should validate each high-priority browser's actual translation menu on the devices families use. The HTML standard does not define a universal translation activity event. [HTML translation attribute](https://html.spec.whatwg.org/multipage/dom.html#the-translate-attribute) · [Chromium translation code](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/translate/)

| Browser or device | Verification and remaining check |
| --- | --- |
| Chromium desktop | Version 156 ran the full local browser regression. Page translation was simulated with class, language and text mutations. The native Google translation service was not used. |
| Google Chrome desktop, Android phone and tablet | On Korean and Simplified Chinese devices, test Translate and Always translate English. If the browser translates the page, test Show original in the same tab. [Chrome translation help](https://support.google.com/chrome/answer/173424) |
| Apple Safari on iPhone and iPad | Test the Page Menu translation feature, original-language recovery and the warning with VoiceOver. The page has a fallback for browsers without native HTML dialogs. [Apple Safari for iPhone](https://support.apple.com/guide/iphone/browse-the-web-iph1fbef4daa/ios) · [Apple Safari for iPad](https://support.apple.com/guide/ipad/browse-the-web-ipad957f972d/ipados) |
| Samsung Internet on Galaxy phones and tablets | Test the device's available Translator extension or Browsing Assist translation. Verify whether it modifies the page or uses a separate view. [Samsung Browsing Assist](https://www.samsung.com/ca/support/mobile-devices/how-to-set-up-and-use-the-browsing-assist-features-on-the-galaxy-s24/) |
| Naver Whale desktop and mobile | Test the built-in translation and original-language view on a Korean device. Chromium behaviour alone gives no assurance about Whale's translation service. [Whale desktop translation](https://help.whale.naver.com/en/desktop/translate/) · [Whale mobile translation](https://help.whale.naver.com/en/mobile/features/translatepages/) |
| Microsoft Edge | Test the built-in translation feature and original-language recovery. Test native translation even though the interface shares Chromium foundations. [Microsoft Edge translation help](https://support.microsoft.com/en-us/topic/use-microsoft-translator-in-microsoft-edge-browser-4ad1c6cb-01a4-4227-be9d-a81e127fcb0b) |
| KakaoTalk and WeChat in-app browsers | Open the preview from a chat on Android and iOS. Check any translation option the app exposes, normal test use and clipboard behaviour. Verify that opening the preview directly in the system browser works before starting a test. |

For each device, use a fictional student and test one ordinary English attempt while the device stays set to Korean or Simplified Chinese. Then try automatic and manual page translation on an assessment section. Where a warning appears, return to the original English, check that existing responses and the draft survive, and continue. Also check keyboard or screen-reader operation, scrolling, mobile text entry, clipboard behaviour and that finishing shows the preview confirmation. Use a preview that isolates submissions.

## Regression results

- Chromium 156 completed three automated runs at phone, tablet and desktop sizes using Korean, Simplified Chinese and British English browser locales. These were simulated device configurations. Physical devices and other browser engines were unavailable.
- The browser test exercised registration validation and unrestricted registration paste, grammar and vocabulary, reading validation and answer submission, the A0 picture-answer task, the B2 writing task, timer expiry, placement back to A0 after an unsuccessful A1 round, and successful progression across A0–B2. It checked generated results and their scores, reading responses and placement in the submission payload.
- Simulated confirmed translation paused the test and the writing timer. The browser test checked that original English was required to dismiss the warning, an in-flight correct answer advanced once after recovery, and the writing draft was retained. Simulated text changes alone recorded suspicion. Normal transitions recorded no translation events. Copy, paste, away-time tracking and all three report statuses were exercised. Disabling the native dialog in Chromium also exercised the older-browser warning fallback.
- The reporting test ran the Vercel API with an upstream mock and the complete Apps Script with a mock spreadsheet. It checked intact historical rows and a staff column, both payload versions, a new sheet, a repeated attempt and a mismatched schema. Preview, development and unset environments produced zero upstream calls. Real Google authorisation and the actual spreadsheet layout still need verification by the deployment owner.
- No test result was sent to the live database.

Run the reporting regression from the repository with `node tests/reporting.cjs`. For the browser run, serve the repository with `python3 -m http.server 8765 --bind 127.0.0.1` and run `node tests/browser.cjs` with Playwright on Node's module path. Set `CHROMIUM_PATH` to a system Chromium binary if using one. The browser harness intercepts the local submission API and blocks other origins.

## Preview and production rollout

The Vercel rewrite and public URL stay in place. Non-production Vercel functions discard submitted data and return a preview confirmation. Hosted pages use the same-origin relay and cannot fall back to the live Apps Script endpoint. The preview exercises the assessment, with separate sandbox verification needed to validate real Sheets writes.

1. Ask the Vercel project owner to open a **Preview** deployment for the pull request branch. Use fictional details and confirm that the completed page displays **Preview completed. No result was sent to Google Sheets.** Verify the browser checks above.
2. For an isolated Sheets check, create a separate test spreadsheet and separate Apps Script project. In **Project Settings → Script properties**, set `RESULTS_SPREADSHEET_ID` to the test spreadsheet ID (between `/d/` and `/edit` in its URL) and optionally set `RESULTS_SHEET_NAME` to the exact tab name. If omitted, it uses **Sheet1**. Paste the complete [replacement Apps Script](google-apps-script.gs) into the editor, save it and deploy a web app. Have a technical contact post a fictional fixture to that isolated web app and confirm the original columns and appended integrity fields. The Vercel preview intentionally never posts to Sheets.
3. After the director approves the release, the Apps Script owner should confirm that the deployed web app currently used by Vercel is the project they are about to update. The repository script targets **Sheet1** by default. The older site config labels the tab **Assessment Results**, so verify the actual destination and first fourteen header names with the current deployment. Back up that workbook and record the current Apps Script version and Vercel deployment.
4. In the existing Apps Script project, open **Project Settings → Script properties** and set `RESULTS_SPREADSHEET_ID` to the verified live spreadsheet ID and `RESULTS_SHEET_NAME` to the verified tab. Paste the full replacement into the editor and save it. Open **Deploy → Manage deployments**, edit the existing web app deployment, select **New version**, keep its existing execution and access settings, then choose **Deploy**. Using the existing deployment keeps the endpoint unchanged. Older web pages keep sending the original result fields.
5. Have the Vercel owner confirm that the production relay receives the system environment variable `VERCEL_ENV=production`. Merge and deploy only after the director approves. On the first authorised live completion, verify that the existing academic result and appended integrity data are visible together. Integrity columns are added only when the sheet receives its first versioned record.

The replacement refuses a mismatched legacy layout and integrity-column name collisions. It appends new headings after all occupied columns, preserves historical rows and leaves integrity cells blank for older submissions. Versioned attempts use their existing browser attempt ID to prevent repeat inserts. The application can still send its original score and placement fields to an older Apps Script, which will ignore the new integrity fields.

## Rollback

1. In Vercel, use the previous known-good **production** deployment via the existing project's rollback control. Confirm the public URL still opens the test.
2. If the Sheets update also needs reversing, use **Deploy → Manage deployments** in Apps Script to edit the existing web app and select the previously recorded version. Keep its existing URL and permissions.
3. Keep the appended columns and any results already collected. Restoring the previous code leaves those historical records available for staff.
