(function () {
  const root = document.documentElement;
  const previewScript = document.currentScript.src;
  let theme = new URLSearchParams(location.search).get("theme");
  if (theme !== "dark" && theme !== "light") {
    try { theme = localStorage.getItem("twentynine-preview-theme"); } catch {}
  }
  if (theme !== "light" && theme !== "dark") theme = "dark";
  root.dataset.theme = theme;

  function update() {
    const button = document.querySelector(".preview-theme-toggle");
    button.textContent = theme === "dark" ? "Light mode" : "Dark mode";
    button.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    document.querySelectorAll("[data-dark-src][data-light-src]").forEach(image => {
      image.src = theme === "dark" ? image.dataset.darkSrc : image.dataset.lightSrc;
      const link = image.closest("a[data-themed-image]");
      if (link) link.href = image.src;
      const captionLink = image.closest("figure")?.querySelector("[data-themed-image-link]");
      if (captionLink) captionLink.href = image.src;
    });
    for (const link of document.querySelectorAll("a[href]")) {
      const href = new URL(link.href);
      const isGuide = href.pathname.includes("/Student%20Guide/") &&
        (href.pathname.endsWith(".html") || href.pathname.endsWith("/"));
      const isArena = href.pathname.endsWith("%20-%20arena%20simulator.html");
      if (href.protocol === "file:" && (isGuide || isArena)) {
        href.searchParams.set("theme", theme);
        link.href = href.href;
      }
    }
  }
  const miniHunterTopics = [
    ["First use", [
      ["getting-started.html", "First-use overview"],
      ["first-use/controls.html", "Find the controls"],
      ["first-use/safety.html", "Before powering on"],
      ["first-use/battery.html", "Check the battery"],
      ["first-use/charge.html", "Charge the battery"],
      ["first-use/power-on.html", "Power on the robot"],
      ["first-use/choose-mode.html", "Choose a control mode"],
      ["first-use/stop.html", "Stop and leave a mode"],
      ["first-use/wheel-test.html", "Test with the wheels raised"],
      ["first-use/first-run.html", "Do the first-use check"],
      ["first-use/calibration.html", "Check sensors for Auto"],
      ["first-use/arena.html", "Get ready for the arena"],
      ["first-use/power-off.html", "Power off after use"],
      ["first-use/programming.html", "Tune or edit firmware"]
    ]],
    ["Connectivity", [
      ["connectivity/index.html", "Connectivity"],
      ["bluetooth-sinyas-v2-8.html", "Sinyas setup · V2.8"],
      ["connectivity/sinyas-calibration.html", "Connect Sinyas for calibration"],
      ["bluetooth-application-setup.html", "Bluetooth app setup"],
      ["rc-controller-setup.html", "RC controller setup"],
      ["rc-lessons/identify.html", "Find the RC equipment"],
      ["rc-lessons/wire.html", "Connect the RC cable"],
      ["rc-lessons/bind.html", "Bind the receiver"],
      ["rc-lessons/transmitter.html", "Prepare the transmitter"],
      ["rc-lessons/neutral.html", "Center the transmitter"],
      ["rc-lessons/rc-mode.html", "Open RC Mode"],
      ["rc-lessons/wheel-test.html", "Test on the stand"],
      ["connectivity/practice.html", "Practice connecting Mini Hunter"]
    ]],
    ["Calibration", [
      ["calibration/index.html", "Calibration overview"],
      ["calibration/sinyas-v2-8.html", "Set up calibration · V2.8"],
      ["calibration/sensor-check-v2-8.html", "Sensor Check"],
      ["calibration/motor-check-v2-8.html", "Motor Check"],
      ["calibration/line-tune-v2-8.html", "Line Tune"],
      ["../sinyas/enemy-tuning.html", "Enemy Detection · Sinyas"],
      ["calibration/wheel-alignment-v2-8.html", "Wheel Alignment"],
      ["calibration/modes-tune-v2-8.html", "Modes Tune"],
      ["calibration/practice.html", "Practice calibration"],
      ["calibration/line-sensors.html", "Line sensors · V2.7"],
      ["calibration/enemy-detection.html", "Distance sensors · V2.7"],
      ["calibration/board-map.html", "FullVision board map"]
    ]],
    ["Robot modes", [
      ["modes/introduction.html", "Robot Modes overview"],
      ["modes/mode-lessons/controls.html", "Read the mode menu"],
      ["modes/mode-lessons/start-auto.html", "Start Auto mode"],
      ["modes/mode-lessons/v28-search.html", "Choose a V2.8 search move"],
      ["modes/mode-lessons/v27-modes.html", "Check the V2.7 mode list"],
      ["modes/mode-lessons/systems.html", "Count the sensors and modes"],
      ["modes/mode-lessons/practice.html", "Practice Auto modes"]
    ]],
    ["Hardware & upgrades", [
      ["hardware/index.html", "Hardware & upgrades overview"],
      ["specifications-and-upgrades.html", "Specs & upgrades"],
      ["hardware/wheels-gears-checkup.html", "Wheels & gears check-up"],
      ["attachments/index.html", "Attachment guides"],
      ["upgrades/index.html", "Upgrade kits"]
    ]],
    ["Programming", [
      ["programming/index.html", "Programming · Coming soon"]
    ]],
    ["Troubleshooting", [
      ["troubleshooting/index.html", "Troubleshooting overview"],
      ["troubleshooting/no-port.html", "Find a missing COM port"],
      ["troubleshooting/upload-fails.html", "Sketch won’t upload"],
      ["troubleshooting/startup.html", "Fix a robot that starts incorrectly"],
      ["troubleshooting/bluetooth.html", "Bluetooth won’t drive"],
      ["troubleshooting/rc-neutral.html", "Check an RC robot that moves at neutral"],
      ["troubleshooting/line-sensor.html", "Line sensor misses white"],
      ["troubleshooting/distance-sensor.html", "Distance reading is stuck"],
      ["troubleshooting/compile.html", "Fix a sketch that no longer verifies"],
      ["troubleshooting/ask-for-help.html", "Record the problem before asking for help"]
    ]]
  ];

  function addMiniHunterNavigation() {
    const marker = "/Student%20Guide/mini-hunter/";
    const offset = location.pathname.indexOf(marker);
    if (offset < 0) return;
    const base = new URL(location.pathname.slice(0, offset + marker.length), location.href);
    const page = location.pathname.slice(offset + marker.length) || "index.html";
    const article = document.querySelector("main article.guide-content");
    if (!article) return;

    const directory = document.createElement("details");
    directory.className = "first-use-nav mini-hunter-nav";
    const summary = document.createElement("summary");
    const summaryLabel = document.createElement("span");
    summaryLabel.textContent = "Guide contents";
    summary.append(summaryLabel);
    directory.addEventListener("toggle", () => {
      summary.title = directory.open ? "Hide guide contents" : "Show guide contents";
    });
    const nav = document.createElement("nav");
    nav.setAttribute("aria-label", "Mini Hunter topics");

    function linkTo(path, label) {
      const link = document.createElement("a");
      link.href = new URL(path, base);
      link.textContent = label;
      if (page === path) link.setAttribute("aria-current", "page");
      return link;
    }

    const overview = linkTo("index.html", "Overview");
    overview.className = "mini-hunter-overview";
    const sections = document.createElement("div");
    sections.className = "mini-hunter-sections";
    const topics = document.createElement("div");
    topics.className = "mini-hunter-topics";
    nav.append(overview, sections, topics);
    for (const [index, [label, pages]] of miniHunterTopics.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      const active = pages.some(([path]) => page === path);
      if (active) button.dataset.currentSection = "";
      button.setAttribute("aria-expanded", String(active));
      const section = document.createElement("section");
      section.className = "mini-hunter-topic-panel";
      section.id = "mini-hunter-topic-" + index;
      section.hidden = !active;
      button.setAttribute("aria-controls", section.id);
      const heading = document.createElement("h2");
      heading.textContent = label + " guides";
      const list = document.createElement("ul");
      for (const [path, title] of pages) {
        const item = document.createElement("li");
        item.append(linkTo(path, title));
        list.append(item);
      }
      section.append(heading, list);
      sections.append(button);
      topics.append(section);
    }
    topics.hidden = !topics.querySelector("section:not([hidden])");
    sections.addEventListener("click", event => {
      const selected = event.target.closest("button");
      if (!selected) return;
      const opening = selected.getAttribute("aria-expanded") === "false";
      for (const button of sections.children) {
        const expanded = button === selected && opening;
        button.setAttribute("aria-expanded", String(expanded));
        document.getElementById(button.getAttribute("aria-controls")).hidden = !expanded;
      }
      topics.hidden = !opening;
      topics.scrollTop = 0;
    });
    directory.append(summary, nav);
    const existing = article.parentElement.querySelector(":scope > .calibration-aside");
    if (existing) {
      existing.replaceWith(directory);
    } else {
      const layout = document.createElement("div");
      layout.className = "first-use-layout";
      article.closest("main").classList.add("first-use-shell");
      article.before(layout);
      layout.append(directory, article);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    addMiniHunterNavigation();
    const guides = document.querySelectorAll(".calibration-aside, .section-outline, .first-use-nav");
    if (guides.length) {
      const desktop = matchMedia("(min-width: 57.01rem)");
      const setTopics = () => {
        for (const guide of guides) {
          guide.open = desktop.matches;
          const topics = guide.querySelector(".mini-hunter-topics");
          const current = topics?.querySelector('[aria-current="page"]');
          if (desktop.matches && current) {
            const offset = current.getBoundingClientRect().top - topics.getBoundingClientRect().top;
            topics.scrollTop += Math.max(0, offset - topics.clientHeight / 2);
          }
        }
      };
      setTopics();
      desktop.addEventListener("change", setTopics);
    }
    const button = document.querySelector(".preview-theme-toggle");
    if (!button) return;
    button.addEventListener("click", () => {
      theme = theme === "dark" ? "light" : "dark";
      root.dataset.theme = theme;
      try { localStorage.setItem("twentynine-preview-theme", theme); } catch {}
      const url = new URL(location.href);
      url.searchParams.set("theme", theme);
      try { history.replaceState(null, "", url.href); } catch {}
      update();
    });
    update();
    const layout = new URLSearchParams(location.search).get("layout");
    if (["library", "sections", "reader"].includes(layout) && document.querySelector(".mini-hunter-nav")) {
      const script = document.createElement("script");
      script.src = new URL("guide-layout-concepts.js", previewScript);
      script.addEventListener("load", () => window.showGuideLayout(layout, miniHunterTopics));
      document.head.append(script);
    }
  });
})();
