# Placement test image reliability

## Findings

On 4 December 2026, HTTP GET probes from the same test environment requested all 40 assessment JPEGs on the academy URL and on the direct Vercel production URL. The academy path returned 34 JPEGs, five HTTP 502 responses and one timeout at 25 seconds. Successful transfers took a median of 1.29 seconds and up to 7.79 seconds. Vercel returned 40 JPEGs, with a median of 0.28 seconds and a maximum of 0.52 seconds. Successful responses used `image/jpeg`, and sampled responses advertised `public, max-age=0, must-revalidate`. Vercel showed cache hits on the direct path. These measurements are a snapshot from one environment. They do not establish which component caused an upstream timeout or what Korean households experience.

The failing academy requests included the A0 reading notice used immediately after the first grammar round and two A0 writing pictures. The old page presented tasks as soon as it assigned image URLs. That allowed missing assessment material and could start the writing countdown before the pictures arrived. This reproduces a Round 1 picture failure. The exact error reported by parents remains unidentified without the original message or a device/network trace. All referenced paths exist and JPEG is supported by both engines tested.

## Changes

- Keep the same pictures, filenames, assessments, mark schemes, placement logic and translation safeguards. The 40 referenced JPEGs were reduced from 11.61 MB to 4.68 MB in total. The median went from 276 KB to 105 KB and the largest from 603 KB to 226 KB. Thirty-two now meet the 150 KB target. The two larger text-bearing reading pictures retain 1440 px resolution and full chroma. Unreferenced assets and branding files were retained.
- Start the round’s reading image and the seven mandatory A0 writing images in the background during grammar. Later writing images are preloaded after the prompt is selected. The app presents the decoded elements and skips the loading screen when the batch is ready. One loading screen tracks progress. There are up to three automatic attempts per image, with a 30-second limit per attempt and a fresh URL on retries. **Try again** reuses pictures that already loaded and retries only outstanding ones.
- Neither reading nor writing can be submitted until its screen is active. The writing countdown begins after all required images decode and the browser has had a rendering opportunity with the writing screen visible. Existing progress remains in the open page during failures. Integrity classification and academic scoring are independent of technical diagnostics.
- Results with slow or failed loads include a separate diagnostic record with the URL, section, level, timestamp, elapsed time, attempt and browser information. The replacement Apps Script appends a technical diagnostics column when needed. If automatic retries are exhausted, the student can download a report to share with staff even without completing the test. The downloaded report omits answers and student details.
- The Vercel asset route caches successful images for one hour. Image URLs include a release version. Bump the version in `assessment-images.js` when replacing images. Retry query strings must be preserved through the proxy.

## Before and after performance

Controlled Chromium benchmark on the original and optimised files. Each number is the median of three cold-cache runs with 1.6 Mbps download and 150 ms latency. Timings include download and browser decode. The benchmark used the same simultaneous requests for both versions to measure the effect of changing image bytes.

| Picture or task | Original | Optimised | Before | After |
| --- | ---: | ---: | ---: | ---: |
| A0 reading notice | 412 KB | 225 KB | 2.23 s | 1.30 s |
| A0 writing, seven pictures | 1,307 KB | 597 KB | 6.75 s | 3.17 s |
| A2 market picture | 603 KB | 133 KB | 3.20 s | 0.83 s |

KB units are decimal. Actual timing depends on the connection, cache state and retries.

## Follow-up after the stylesheet recovered

A second comparison made three GET requests for each of six representative JPEGs on both the academy and direct Vercel URLs. All 36 requests returned HTTP 200. Each pair matched in byte size and ETag. The academy path reported the `X-HD-Proxy` header and direct requests reported Vercel cache hits.

| Path | Median first byte | Median total | Slowest total |
| --- | ---: | ---: | ---: |
| Academy public URL | 0.65 s | 1.13 s | 17.79 s |
| Direct Vercel | 0.18 s | 0.28 s | 0.45 s |

On the slowest academy request, the 412 KB Round 1 reading picture took 17.00 seconds to start arriving and 0.79 seconds to transfer after that. The paired request for the same JPEG took 0.31 seconds total on direct Vercel. Reducing bytes helps transfer time, especially for a batch. The 17-second wait was in the academy-side delivery path before transfer. Hosting and proxy logs are needed to distinguish a cache delay, proxy wait, or upstream connection delay inside that path.

At a simulated 10 Mbps with 80 ms latency, using the same browser benchmark, the optimised A0 reading picture loaded and decoded in 0.29 seconds, the seven A0 writing pictures in 0.58 seconds, and the A2 market picture in 0.21 seconds. These medians are for browser download and decode in a controlled test. The 1–2 second goal still depends on the public proxy responding promptly, and is not verified for every live connection.

## Verification

- Chromium 156 and Playwright WebKit 27.2 passed the browser regression on the `/placement-test/` subpath. Both exercised A0–B2 progression, early A0 placement, A0–B2 writing image gates, registration, reading and scoring, all 40 JPEG decodes, anti-translation recovery, integrity status and results submission via an intercepted local API.
- Desktop, tablet and phone-sized viewports used British English, Simplified Chinese and Korean browser locales. Simulated failures included corrupt reading JPEG responses, exhausted automatic attempts, manual retry, an aborted writing download and a delayed retry. The tests checked progress preservation, locked task submission, timer start after successful loading, and technical diagnostics separate from integrity.
- Vercel API and Google Apps Script mock tests covered preview isolation, historical columns and records, legacy submissions, retry deduplication and the appended technical diagnostics column.
- Playwright WebKit on Linux uses the WebKit engine. Real Safari on macOS and iOS, Samsung Internet, Naver Whale and Naver's in-app browser, KakaoTalk, Chrome, Edge and WeChat still need device checks. In those checks, pay particular attention to the A0 reading notice, seven-picture writing task, manual retry and the diagnostic download on mobile. No test result was sent to the live Google Sheet.

## Preview and release

This branch is based on the anti-translation branch. Review the image changes against that branch first. Review and approve both sets of changes before deploying them together. Vercel Preview results are discarded. Verify the actual Apps Script in a separate workbook before using the new diagnostic column in production.

The public link can continue to be `https://www.hunkydory.education/placement-test/`. The production reverse proxy should preserve the trailing slash, strip the public prefix upstream, and forward relative asset and API paths, query strings, HTTP methods and request bodies. For example, the browser's `/placement-test/api/submit-results` should reach Vercel's `/api/submit-results`. The proxy should leave assets on the academy URL and avoid caching failed responses or submission responses. Verify this with the staging origin first. The PHP relay used by the earlier standalone website copy needs to remain in service until the proxy and results workflow are verified.

After approval, publish from the tested commit, retaining the previous release and proxy rules for rollback. If needed, restore the prior Vercel deployment and Apps Script version. Keep any columns or records already collected.

Run `node tests/reporting.cjs` from the repository. For the browser suite, serve the project locally and set `ASSESSMENT_TEST_URL` to its root or trailing-slash subpath. Run `node tests/browser.cjs` with Playwright on Node's module path, and set `ASSESSMENT_BROWSER=webkit` for the WebKit run. The test blocks other origins and intercepts the same-origin submission route.
