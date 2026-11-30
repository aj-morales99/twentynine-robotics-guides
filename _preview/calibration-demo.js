var calibrationClipRoot = new URL("illustrations/calibration-demos/", document.currentScript.src);

function attachCalibrationClip(figure, total) {
  if (window.captureGuideClips || !figure.hasAttribute("data-cal-clip")) return null;
  let image = figure.querySelector("[data-clip-image]");
  const media = figure.querySelector("[data-clip-media]");
  const fullSize = figure.querySelector("[data-clip-open]");
  const still = figure.querySelector("[data-clip-stop]");
  const number = figure.querySelector("[data-clip-number]");
  const series = figure.dataset.clipSeries;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let request = 0;
  let loadedStep;
  let endsAt = 0;

  function pause() {
    request += 1;
    endsAt = 0;
    media.hidden = true;
    image.removeAttribute("src");
    figure.classList.remove("is-clip-playing");
    if (fullSize) fullSize.hidden = true;
    if (still) still.hidden = true;
  }

  async function show(step, explicit = false) {
    const attempt = ++request;
    endsAt = 0;
    const name = step === undefined ? series : series + "-" + (step + 1);
    const duration = window.calibrationClipTimes?.[name];
    if (!duration || (reducedMotion.matches && !explicit)) {
      pause();
      return undefined;
    }
    const url = new URL(name + ".gif", calibrationClipRoot);
    url.searchParams.set("replay", attempt);
    const replacement = image.cloneNode(false);
    replacement.src = url.href;
    try {
      await replacement.decode();
    } catch {
      if (attempt === request) pause();
      return undefined;
    }
    if (attempt !== request) return undefined;
    image.replaceWith(replacement);
    image = replacement;
    number.textContent = step === undefined ? figure.dataset.clipLabel : "Step " + (step + 1) + " of " + total;
    media.hidden = false;
    figure.classList.add("is-clip-playing");
    if (fullSize) {
      fullSize.href = url.href;
      fullSize.hidden = false;
    }
    if (still) still.hidden = false;
    loadedStep = step;
    endsAt = performance.now() + duration;
    return duration;
  }

  still?.addEventListener("click", () => {
    pause();
    figure.querySelector("[data-clip-replay]")?.focus({ preventScroll: true });
  });
  return { show, setDescription: value => { image.alt = value; }, remaining: step => endsAt && loadedStep === step ? Math.max(0, endsAt - performance.now()) : undefined };
}

for (const figure of document.querySelectorAll("[data-cal-clip]")) {
  const replay = figure.querySelector("[data-clip-replay]");
  if (!replay) continue;
  const clip = attachCalibrationClip(figure);
  if (!clip) continue;
  replay.hidden = false;
  replay.addEventListener("click", () => clip.show(undefined, true));
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    clip.show();
  });
  observer.observe(figure);
}

