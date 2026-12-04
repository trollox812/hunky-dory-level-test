const assessmentImages = (() => {
  const imageVersion = "20261204";
  const attemptTimeout = 30000;
  const maxAttempts = 3;
  const maxEvents = 60;
  let events = [];
  let omittedEvents = 0;
  let activeBatch;

  function record(source, section, level, attempt, started, outcome) {
    const elapsedMilliseconds = Math.round(performance.now() - started);
    if (outcome === "loaded" && attempt === 1 && elapsedMilliseconds < 2000) return;
    if (events.length >= maxEvents) {
      omittedEvents += 1;
      return;
    }
    events.push({
      url: source.href, section, level, attempt, elapsedMilliseconds, outcome,
      at: new Date().toISOString()
    });
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      function finish(error) {
        window.clearTimeout(timeout);
        image.onload = null;
        image.onerror = null;
        if (error) {
          image.removeAttribute("src");
          reject(error);
        } else {
          resolve(image);
        }
      }
      const timeout = window.setTimeout(() => finish("timeout"), attemptTimeout);
      image.onerror = () => finish("download error");
      image.onload = async () => {
        try {
          if (typeof image.decode === "function") await image.decode();
          if (!image.naturalWidth || !image.naturalHeight) throw new Error("Empty image");
          finish();
        } catch {
          finish("decode error");
        }
      };
      image.src = url.href;
    });
  }

  async function load(sources, section, level, ready, update, failed) {
    const batch = { images: new Map(), attempts: new Map(), busy: false };
    activeBatch = batch;
    const uniqueSources = [...new Set(sources.filter(Boolean))];

    async function run() {
      if (batch.busy || activeBatch !== batch) return;
      batch.busy = true;
      update(batch.images.size, uniqueSources.length);
      const pending = uniqueSources.filter(source => !batch.images.has(source));

      async function worker() {
        while (pending.length && activeBatch === batch) {
          const source = pending.shift();
          const originalUrl = new URL(source, document.baseURI);
          const url = new URL(originalUrl.href);
          url.searchParams.set("v", imageVersion);

          for (let retry = 0; retry < maxAttempts; retry += 1) {
            const attempt = (batch.attempts.get(source) || 0) + 1;
            batch.attempts.set(source, attempt);
            if (attempt > 1) {
              url.searchParams.set("retry", Date.now() + "-" + attempt);
            }

            const started = performance.now();
            try {
              const image = await loadImage(url);
              if (activeBatch !== batch) return;
              record(originalUrl, section, level, attempt, started, "loaded");
              batch.images.set(source, image);
              update(batch.images.size, uniqueSources.length);
              break;
            } catch (reason) {
              if (activeBatch !== batch) return;
              record(originalUrl, section, level, attempt, started, reason);
              if (retry < maxAttempts - 1) {
                await new Promise(resolve => window.setTimeout(resolve, 400 * (retry + 1)));
                if (activeBatch !== batch) return;
              }
            }
          }
        }
      }

      await Promise.all(pending.slice(0, 3).map(worker));
      if (activeBatch !== batch) return;
      batch.busy = false;
      if (batch.images.size === uniqueSources.length) ready(batch.images);
      else failed(run);
    }

    await run();
  }

  function report() {
    if (!events.length) return null;
    return {
      version: 1,
      browser: navigator.userAgent.slice(0, 300),
      omittedEvents,
      imageEvents: events.slice()
    };
  }

  function reset() {
    activeBatch = null;
    events = [];
    omittedEvents = 0;
  }

  return { load, report, reset };
})();
