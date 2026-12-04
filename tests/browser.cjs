// Run with Playwright installed on Node's module path.
const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const fs = require("node:fs");
const base = new URL(process.env.ASSESSMENT_TEST_URL || "http://127.0.0.1:8765/");
const engine = process.env.ASSESSMENT_BROWSER === "webkit" ? webkit : chromium;

(async () => {
  const browser = await engine.launch(engine === chromium ? {
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--no-sandbox"]
  } : {});
  console.log(engine.name() + " " + browser.version());
  try {
    for (const [locale, viewport, highest] of [
      ["ko-KR", { width: 390, height: 844 }, true],
      ["zh-CN", { width: 768, height: 1024 }, false],
      ["en-GB", { width: 1440, height: 900 }, true]
    ]) {
      const context = await browser.newContext({ locale, viewport, reducedMotion: "reduce" });
      const page = await context.newPage();
      const errors = [];
      let payload;
      let readingRequests = 0;
      let writingRequests = 0;
      let releaseWritingImage;
      const delayedWritingImage = new Promise(resolve => { releaseWritingImage = resolve; });
      let readingRequested;
      let writingRequested;
      const preloaded = Promise.all([
        new Promise(resolve => { readingRequested = resolve; }),
        new Promise(resolve => { writingRequested = resolve; })
      ]);
      page.on("pageerror", error => errors.push(error));
      await context.route("**/*", async route => {
        const url = new URL(route.request().url());
        if (url.origin !== base.origin) return route.abort();
        if (url.pathname === new URL("api/submit-results", base).pathname) {
          payload = route.request().postDataJSON();
          return route.fulfill({ json: { status: "success", preview: true } });
        }
        if (locale === "en-GB" && url.pathname.endsWith("/a0-reading-notices.jpg")) {
          readingRequests += 1;
          readingRequested();
          if (readingRequests <= 3) {
            return route.fulfill({ contentType: "image/jpeg", body: "Damaged image" });
          }
        }
        if (locale === "en-GB" && url.pathname.endsWith("/a0-look-answer-apple.jpeg")) {
          writingRequests += 1;
          writingRequested();
          if (writingRequests === 1) return route.abort("failed");
          await Promise.all([delayedWritingImage, new Promise(resolve => setTimeout(resolve, 2100))]);
        }
        return route.continue();
      });

      await page.goto(base.href);
      assert.equal(await page.locator("html").getAttribute("lang"), "en");
      assert.equal(await page.locator("html").getAttribute("translate"), "no");
      assert.equal(await page.locator('meta[name="google"]').getAttribute("content"), "notranslate");
      await page.click("#start-test-button");
      await page.click("#save-details-button");
      assert.equal(await page.locator("#registration-message").isVisible(), true);
      await page.fill("#student-name", "Example Student");
      await page.fill("#student-age", "11");
      await page.fill("#school-grade", "Year 6");
      await page.fill("#parent-email", "parent@example.invalid");
      assert.equal(await page.$eval("#parent-email", field =>
        field.dispatchEvent(new Event("paste", { cancelable: true, bubbles: true }))), true);
      await page.click("#save-details-button");
      await page.locator(".integrity-notice summary").first().click();
      await page.locator(".integrity-notice summary").last().click();
      await page.click("#welcome-next-button");
      await page.click("#transition-continue-button");
      if (locale === "en-GB") {
        // These responses cannot be triggered by entering reading or writing yet.
        await Promise.race([preloaded, page.waitForFunction(() => false, null, { timeout: 5000 })]);
        assert.equal(await page.evaluate(() => state.responses.length), 0);
        assert.ok(writingRequests >= 1);
      }

      if (locale === "ko-KR") {
        await page.evaluate(() => {
          const prompt = document.querySelector("#question-prompt");
          const range = document.createRange();
          range.selectNodeContents(prompt);
          window.getSelection().removeAllRanges();
          window.getSelection().addRange(range);
          if (prompt.dispatchEvent(new Event("copy", { bubbles: true, cancelable: true }))) {
            throw new Error("Assessment copy was allowed");
          }
          window.getSelection().removeAllRanges();
          window.originalPrompt = prompt.textContent;
          prompt.textContent = "테스트 질문";
        });
        assert.equal(await page.locator("#translation-warning").isVisible(), false);
        await page.evaluate(() => {
          document.documentElement.classList.add("translated-ltr");
          document.documentElement.lang = "ko";
        });
        await page.locator("#translation-warning").waitFor();
        await page.locator("#translation-recheck").click();
        assert.match(await page.locator("#translation-recheck-status").innerText(), /not been restored/);
        await page.evaluate(() => {
          document.documentElement.classList.remove("translated-ltr");
          document.documentElement.lang = "en";
        });
        await page.locator("#translation-recheck").click();
        assert.equal(await page.locator("#translation-warning").isVisible(), true);
        await page.evaluate(() => {
          document.querySelector("#question-prompt").textContent = window.originalPrompt;
        });
        await page.locator("#translation-recheck").click();
        assert.equal(await page.locator("#translation-warning").isVisible(), false);

        await page.evaluate(() => {
          const answer = getCurrentQuestions()[state.questionIndex].answer;
          document.querySelectorAll("#choice-list button")[answer].click();
          document.documentElement.classList.add("translated-ltr");
        });
        await page.locator("#translation-warning").waitFor();
        await page.waitForFunction(() => !!document.querySelector(".is-fading-out"));
        assert.equal(await page.evaluate(() => state.responses.length), 0);
        await page.evaluate(() => document.documentElement.classList.remove("translated-ltr"));
        await page.locator("#translation-recheck").click();
        await page.waitForFunction(() => state.responses.length === 1);
        assert.equal(await page.evaluate(() => state.responses[0].correct), true);
      }
      if (locale !== "en-GB") {
        // Simulate one background interval. A device lock generates the same signal.
        for (let interval = 0; interval < (locale === "zh-CN" ? 2 : 1); interval += 1) {
          await page.evaluate(async () => {
            Object.defineProperty(document, "hidden", { configurable: true, value: true });
            document.dispatchEvent(new Event("visibilitychange"));
            await new Promise(resolve => setTimeout(resolve, 30));
            delete document.hidden;
            document.dispatchEvent(new Event("visibilitychange"));
          });
        }
      }

      for (let level = 0; level < (highest ? 5 : 2); level += 1) {
        const firstQuestion = locale === "ko-KR" && level === 0 ? 1 : 0;
        for (let number = firstQuestion; number < 12; number += 1) {
          await page.waitForFunction(({ level, number }) =>
            state.currentLevelIndex === level && state.questionIndex === number &&
            !state.isQuestionTransitioning, { level, number });
          const choice = await page.evaluate(allCorrect => {
            const question = getCurrentQuestions()[state.questionIndex];
            return allCorrect ? question.answer : question.choices.length;
          }, highest || level === 0);
          await page.locator("#choice-list button").nth(choice).click();
        }
        if (level === 0 && locale === "en-GB") {
          await page.locator("#image-retry-button").waitFor();
          assert.equal(readingRequests, 3);
          assert.equal(await page.locator("#reading-screen").isVisible(), false);
          assert.equal(await page.locator("#image-report-link").isVisible(), true);
          assert.equal(await page.evaluate(() => state.responses.length), 12);
          await page.evaluate(() => submitReading());
          assert.equal(await page.evaluate(() => state.readingResults.length), 0);
          await page.locator("#image-retry-button").click();
        }
        await page.locator("#reading-screen.active").waitFor();
        assert.ok(await page.locator("#reading-passage img").evaluateAll(images =>
          images.every(image => image.complete && image.naturalWidth > 0)));
        assert.ok(await page.locator("#reading-passage").locator("p, img").count());
        await page.locator("#reading-submit-button").click();
        assert.match(await page.locator("#reading-message").innerText(), /answer all/);
        const answers = await page.evaluate(allCorrect => getCurrentReadingTask().questions.map(
          question => allCorrect ? question.answer : (question.answer + 1) % question.choices.length
        ), highest || level === 0);
        for (const [index, answer] of answers.entries()) {
          await page.locator(".reading-question").nth(index).locator("button").nth(answer).click();
        }
        await page.locator("#reading-submit-button").click();
        if (level === 0) {
          if (locale === "en-GB") {
            await page.locator("#image-loading-screen.active").waitFor();
            assert.equal(await page.evaluate(() => state.writingTimer.intervalId), null);
            await page.evaluate(() => checkWriting());
            assert.equal(await page.evaluate(() => state.writing), null);
            releaseWritingImage();
          }
          await page.locator("#writing-screen.active").waitFor();
          await page.waitForFunction(() => state.writingTimer.intervalId !== null);
          assert.equal(await page.locator("#a0-writing-list img").count(), 7);
          assert.ok(await page.locator("#a0-writing-list img").evaluateAll(images =>
            images.every(image => image.complete && image.naturalWidth > 0)));
          const field = page.locator(".a0-prompt-input").first();
          await field.fill("Apple");
          assert.match(await page.locator("#writing-timer").innerText(), /2:|3:00/);
          if (locale === "zh-CN") {
            await page.evaluate(() => { state.writingTimer.remainingSeconds = 1; });
            await page.locator("#writing-results-button").waitFor();
            assert.match(await page.locator("#writing-timer").innerText(), /Time finished/);
          } else {
            await page.locator("#writing-check-button").click();
          }
          await page.locator("#writing-results-button").click();
        } else if (highest && level < 4) {
          await page.locator("#transition-continue-button").click();
        }
      }

      await page.locator("#writing-screen.active").waitFor();
      if (highest) {
        const field = page.locator("#writing-input");
        await field.fill("The two pictures show different places. I prefer the city because there are more things to do.");
        if (locale === "ko-KR") {
          assert.equal(await field.evaluate(element =>
            element.dispatchEvent(new Event("paste", { cancelable: true, bubbles: true }))), false);
          await page.evaluate(() => document.documentElement.classList.add("translated-ltr"));
          await page.locator("#translation-warning").waitFor();
          const remaining = await page.evaluate(() => state.writingTimer.remainingSeconds);
          await page.waitForTimeout(1100);
          assert.equal(await page.evaluate(() => state.writingTimer.remainingSeconds), remaining);
          await page.evaluate(() => document.documentElement.classList.remove("translated-ltr"));
          await page.locator("#translation-recheck").click();
          assert.match(await field.inputValue(), /The two pictures/);
        }
      }
      assert.equal(await page.locator("#translation-warning").isVisible(), false);
      await page.locator("#writing-check-button").click();
      await page.locator("#writing-results-button").click();
      await page.locator("#preview-result-note").waitFor();
      assert.equal(payload.finalLevelCode, highest ? "B2" : "A0");
      assert.equal(payload.roundScores.length, highest ? 5 : 2);
      assert.equal(payload.answers.length, highest ? 60 : 24);
      assert.equal(payload.readingResults.length, highest ? 5 : 2);
      assert.equal(payload.parentEmail, "parent@example.invalid");
      assert.equal(payload.grammarCorrect, highest ? 60 : 12);
      assert.equal(payload.cumulativePercentage, highest ? 100 :
        Math.round(payload.roundScores[0].total * 100 /
          (payload.roundScores[0].total + payload.roundScores[1].total)));
      assert.equal(payload.roundScores[0].placementScore, 12);
      assert.equal(payload.roundScores.at(-1).placementScore, highest ? 12 : 0);
      assert.ok(payload.writingScoreMax > 0);
      if (locale === "en-GB") {
        const events = payload.technicalDiagnostics.imageEvents;
        assert.equal(readingRequests, 4);
        assert.equal(writingRequests, 2);
        assert.deepEqual(events.filter(event => event.section === "reading").map(event => event.attempt),
          [1, 2, 3, 4]);
        assert.ok(events.some(event => event.section === "writing" &&
          event.attempt === 2 && event.outcome === "loaded" && event.elapsedMilliseconds >= 2000));
        assert.ok(payload.technicalDiagnostics.browser);
      }
      assert.ok(payload.integrity.durationMilliseconds > 0);
      assert.ok(Date.parse(payload.integrity.completedAt) >= Date.parse(payload.integrity.startedAt));
      const flagged = locale === "ko-KR";
      assert.equal(payload.integrity.confirmedTranslationEvents, flagged ? 3 : 0);
      assert.equal(payload.integrity.suspectedTranslationEvents, flagged ? 1 : 0);
      assert.equal(payload.integrity.translationWarnings, flagged ? 3 : 0);
      assert.equal(payload.integrity.writingPasteAttempts, flagged ? 1 : 0);
      assert.equal(payload.integrity.copyAttempts, flagged ? 1 : 0);
      assert.equal(payload.integrity.tabSwitches, locale === "en-GB" ? 0 : locale === "ko-KR" ? 1 : 2);
      assert.equal(payload.integrity.status, flagged ? "Teacher review required" :
        locale === "zh-CN" ? "Review recommended" : "No concerns detected");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      assert.deepEqual(errors, []);
      console.log(locale + " | " + payload.finalLevelCode + " | " + payload.integrity.status);
      await context.close();
    }
    const fallback = await browser.newPage();
    await fallback.route("**/*", route => new URL(route.request().url()).origin ===
      base.origin ? route.continue() : route.abort());
    await fallback.addInitScript(() => {
      HTMLDialogElement.prototype.showModal = undefined;
    });
    await fallback.goto(base.href);
    await fallback.evaluate(() => {
      beginFirstRoundFlow();
      document.documentElement.classList.add("translated-ltr");
    });
    await fallback.locator(".translation-warning-fallback[open]").waitFor();
    assert.equal(await fallback.evaluate(() => document.activeElement.id), "translation-recheck");
    assert.equal(await fallback.locator(".test-shell").getAttribute("aria-hidden"), "true");
    await fallback.evaluate(() => document.documentElement.classList.remove("translated-ltr"));
    await fallback.locator("#translation-recheck").click();
    assert.equal(await fallback.locator(".test-shell").getAttribute("aria-hidden"), null);
    await fallback.locator("#transition-continue-button").click();
    await fallback.locator("#question-screen.active").waitFor();
    console.log("Legacy dialog fallback | renewed access after restoring English");
    const assets = [...new Set(Array.from(fs.readFileSync("app.js", "utf8")
      .matchAll(/"(.\/assets\/[\w.-]+\.jpe?g)"/g), match => match[1]))];
    const decoded = await fallback.evaluate(async paths => Promise.all(paths.map(async path => {
      const image = new Image();
      image.src = path;
      await image.decode();
      return image.naturalWidth > 0;
    })), assets);
    assert.equal(decoded.length, 40);
    assert.ok(decoded.every(Boolean));
    for (const index of [1, 2, 3]) {
      await fallback.evaluate(level => {
        state.finalLevelIndex = level;
        showWritingScreen();
      }, index);
      await fallback.locator("#writing-screen.active").waitFor();
      assert.equal(await fallback.locator("#writing-image").evaluate(image => image.naturalWidth > 0), true);
      await fallback.waitForFunction(() => state.writingTimer.intervalId !== null);
    }
    console.log("40 decoded assessment JPEGs | picture writing gates checked for A1–B1");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
