(() => {
  const scriptURL = document.currentScript.src;
  const guideRoot = new URL("../mini-hunter/", scriptURL);
  const options = [
    ["library", "Library"],
    ["sections", "Section tabs"],
    ["reader", "Reading view"],
  ];
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  function previewURL(path, layout) {
    const url = new URL(path, guideRoot);
    if (url.pathname.startsWith(guideRoot.pathname)) {
      url.searchParams.set("layout", layout);
      url.searchParams.set("theme", document.documentElement.dataset.theme);
    }
    return url;
  }

  function setupSearch(trigger, groups, layout) {
    const dialog = element("dialog", "concept-search");
    dialog.setAttribute("aria-labelledby", "concept-search-title");
    const bar = element("div", "concept-search-bar");
    const title = element("h2", "", "Search Mini Hunter");
    title.id = "concept-search-title";
    const close = element("button", "concept-button", "Close");
    close.type = "button";
    close.addEventListener("click", () => dialog.close());
    bar.append(title, close);
    const input = element("input", "concept-search-input");
    input.type = "search";
    input.maxLength = 128;
    input.placeholder = "Try XT30, line sensor, or pairing";
    input.setAttribute("aria-label", "Search Mini Hunter guides");
    input.autofocus = true;
    const status = element("p", "concept-search-status");
    status.setAttribute("role", "status");
    const hits = element("ul", "concept-results");
    dialog.append(bar, input, status, hits);
    document.body.append(dialog);

    const categories = new Map(groups.flatMap(([group, pages]) => pages.map(([path]) => [path, group])));
    const findWords = value => value.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    const prepare = ([path, heading, passages]) => ({
      path, heading, passages,
      lowerHeading: heading.toLocaleLowerCase(),
      lowerPassages: passages.map(text => text.toLocaleLowerCase()),
    });
    let indexed;
    let unavailable = false;
    const indexScript = element("script");
    indexScript.src = new URL("guide-search-index.js", scriptURL);
    indexScript.addEventListener("load", () => {
      indexed = window.miniHunterSearchIndex.map(prepare);
      if (dialog.open) render();
    });
    indexScript.addEventListener("error", () => {
      unavailable = true;
      if (dialog.open) render();
    });
    document.head.append(indexScript);

    function excerpt(text, terms) {
      if (text.length <= 158) return text;
      const lower = text.toLocaleLowerCase();
      const starts = terms.map(term => lower.indexOf(term)).filter(index => index >= 0);
      const from = starts.length ? Math.max(0, Math.min(...starts) - 32) : 0;
      return (from > 0 ? "…" : "") + text.slice(from, from + 158) + (from + 158 < text.length ? "…" : "");
    }

    function highlight(node, value, terms) {
      if (!terms.length) {
        node.textContent = value;
        return;
      }
      const pattern = new RegExp("(" + terms.join("|") + ")", "giu");
      for (const [index, part] of value.split(pattern).entries()) {
        node.append(index % 2 ? element("mark", "", part) : document.createTextNode(part));
      }
    }

    function render() {
      hits.replaceChildren();
      const query = input.value.trim().toLocaleLowerCase();
      const terms = [...new Set(findWords(query))].sort((a, b) => b.length - a.length);
      if (!indexed) {
        status.textContent = unavailable ? "The search index could not load." : "Loading the guide index…";
        return;
      }
      if (!terms.length) {
        status.textContent = "Searches page titles and guide text.";
        return;
      }
      const matches = [];
      for (const page of indexed) {
        const { lowerHeading, lowerPassages } = page;
        if (!terms.every(term => lowerHeading.includes(term) || lowerPassages.some(passage => passage.includes(term)))) continue;
        let best = -1;
        let bestScore = 0;
        for (const [index, passage] of lowerPassages.entries()) {
          const score = terms.filter(term => passage.includes(term)).length * 3 + (passage.includes(query) ? 4 : 0);
          if (score > bestScore) {
            best = index;
            bestScore = score;
          }
        }
        const score = terms.filter(term => lowerHeading.includes(term)).length * 10 + (lowerHeading.includes(query) ? 12 : 0) + bestScore;
        matches.push({ page, score, snippet: page.passages[best] || page.passages[0] || "" });
      }
      matches.sort((a, b) => b.score - a.score || a.page.heading.localeCompare(b.page.heading));
      const total = matches.length;
      status.textContent = total > 12 ? "Showing 12 of " + total + " guides"
        : total ? total + (total === 1 ? " guide found" : " guides found")
        : "No guides found. Try a shorter keyword.";
      for (const { page, snippet } of matches.slice(0, 12)) {
        const item = element("li");
        const link = element("a");
        link.href = previewURL(page.path, layout);
        const heading = element("strong");
        highlight(heading, page.heading, terms);
        const category = element("small", "", categories.get(page.path) || "Mini Hunter");
        const text = element("span");
        highlight(text, excerpt(snippet, terms), terms);
        link.append(heading, category, text);
        item.append(link);
        hits.append(item);
      }
    }

    trigger.addEventListener("click", () => {
      dialog.showModal();
      input.focus();
      render();
    });
    input.addEventListener("input", render);
    dialog.addEventListener("keydown", event => {
      const results = [...hits.querySelectorAll("a")];
      if (!results.length) return;
      const index = results.indexOf(document.activeElement);
      if (event.key === "Enter" && document.activeElement === input) results[0].click();
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      if (index < 0 && document.activeElement !== input) return;
      event.preventDefault();
      const next = index + (event.key === "ArrowDown" ? 1 : -1);
      (results[next] || input).focus();
      if (index < 0 && event.key === "ArrowUp") results.at(-1).focus();
    });
    document.addEventListener("keydown", event => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      if (!dialog.open && !document.querySelector("dialog[open]")) trigger.click();
    });
  }

  window.showGuideLayout = (layout, groups) => {
    const style = element("link");
    style.rel = "stylesheet";
    style.href = new URL("guide-layout-concepts.css", scriptURL);
    document.head.append(style);

    const sidebar = document.querySelector(".mini-hunter-nav");
    const article = document.querySelector("article.guide-content");
    const main = article.closest("main");
    const header = document.querySelector(".site-header");
    const headerInner = header.querySelector(".site-header__inner");
    const theme = header.querySelector(".preview-theme-toggle");
    const page = location.pathname.slice(guideRoot.pathname.length) || "index.html";
    const section = groups.find(([, pages]) => pages.some(([path]) => path === page)) || groups[0];

    const search = element("button", "concept-search-button");
    search.type = "button";
    search.setAttribute("aria-label", "Search guides");
    const searchLabel = element("span", "", "Search");
    searchLabel.append(element("span", "concept-search-label-extra", " guides"));
    search.append(element("span", "concept-magnifier"), searchLabel, element("kbd", "", "Ctrl K"));
    headerInner.insertBefore(search, headerInner.querySelector(".global-nav"));
    const contents = element("button", "concept-button concept-contents", "Contents");
    contents.type = "button";
    contents.setAttribute("aria-expanded", "false");
    headerInner.insertBefore(contents, search);
    theme.addEventListener("click", () => {
      for (const link of document.querySelectorAll("[data-concept-link]")) {
        link.href = previewURL(link.dataset.conceptLink, link.dataset.layout || layout);
      }
    });

    function linkTo(path, title, selectedLayout = layout) {
      const link = element("a", "", title);
      link.href = previewURL(path, selectedLayout);
      link.dataset.conceptLink = path;
      link.dataset.layout = selectedLayout;
      if (path === page) link.setAttribute("aria-current", "page");
      return link;
    }

    const controls = element("nav", "concept-switch");
    controls.setAttribute("aria-label", "Compare guide layouts");
    controls.append(element("span", "", "Preview layout"));
    for (const [id, label] of options) {
      const link = linkTo(page, label, id);
      link.removeAttribute("aria-current");
      if (id === layout) link.setAttribute("aria-current", "true");
      controls.append(link);
    }
    header.after(controls);

    for (const link of main.querySelectorAll("a[href]")) {
      const url = new URL(link.href);
      if (!url.pathname.startsWith(guideRoot.pathname) || url.pathname === location.pathname && url.hash) continue;
      if (!url.pathname.endsWith(".html")) continue;
      url.searchParams.set("layout", layout);
      link.href = url;
    }

    const listing = element("nav", "concept-guide-list");
    listing.setAttribute("aria-label", "Mini Hunter guide topics");
    listing.append(linkTo("index.html", "Mini Hunter overview"));
    function pagesList(pages) {
      const list = element("ul");
      for (const [path, title] of pages) {
        const row = element("li");
        row.append(linkTo(path, title));
        list.append(row);
      }
      return list;
    }
    if (layout === "sections") {
      const tabs = element("nav", "concept-tabs");
      tabs.setAttribute("aria-label", "Guide sections");
      for (const [name, pages] of groups) {
        const link = linkTo(pages[0][0], name);
        if (section[0] === name) link.setAttribute("aria-current", "true");
        tabs.append(link);
      }
      controls.after(tabs);
      listing.append(element("h2", "", section[0]), pagesList(section[1]));
    } else {
      for (const [name, pages] of groups) {
        const details = element("details");
        details.name = "concept-guide-group";
        details.open = section[0] === name;
        details.append(element("summary", "", name), pagesList(pages));
        listing.append(details);
      }
    }

    const aside = element("aside", "concept-sidebar");
    aside.id = "concept-sidebar";
    const sidebarHeading = element("div", "concept-sidebar-heading", layout === "sections" ? "Topic list" : "Guide contents");
    aside.append(sidebarHeading, listing);
    sidebar.replaceWith(aside);
    style.addEventListener("load", () => {
      document.body.dataset.guideConcept = layout;
      const activePage = listing.querySelector('[aria-current="page"]');
      if (!activePage || aside.hidden) return;
      const offset = activePage.getBoundingClientRect().bottom - aside.getBoundingClientRect().top;
      if (offset > aside.clientHeight) aside.scrollTop = offset - aside.clientHeight / 2;
    });
    const drawer = element("dialog", "concept-drawer");
    drawer.id = "concept-drawer";
    drawer.setAttribute("aria-label", "Guide contents");
    const closeDrawer = element("button", "concept-button", "Close contents");
    closeDrawer.type = "button";
    closeDrawer.addEventListener("click", () => drawer.close());
    drawer.append(closeDrawer);
    document.body.append(drawer);
    const useDrawer = matchMedia("(max-width: 56rem)");
    function displayContents() {
      contents.setAttribute("aria-controls", layout === "reader" || useDrawer.matches ? drawer.id : aside.id);
      if (!drawer.open && (layout === "reader" || useDrawer.matches)) aside.hidden = true;
      else if (!drawer.open) aside.hidden = main.classList.contains("concept-sidebar-closed");
      contents.setAttribute("aria-expanded", String(!aside.hidden));
    }
    contents.addEventListener("click", () => {
      if (layout === "reader" || useDrawer.matches) {
        drawer.append(listing);
        drawer.showModal();
        contents.setAttribute("aria-expanded", "true");
      } else {
        main.classList.toggle("concept-sidebar-closed");
        displayContents();
      }
    });
    drawer.addEventListener("close", () => {
      aside.append(listing);
      displayContents();
    });
    useDrawer.addEventListener("change", () => {
      if (drawer.open) drawer.close();
      displayContents();
    });
    displayContents();

    const headings = [...article.querySelectorAll("h2[id]")].slice(0, 10);
    if (headings.length > 1) {
      const outline = element("nav", "concept-outline");
      outline.setAttribute("aria-label", "On this page");
      outline.append(element("h2", "", "On this page"));
      for (const heading of headings) {
        const link = element("a", "", heading.textContent.trim());
        link.href = "#" + encodeURIComponent(heading.id);
        outline.append(link);
      }
      article.after(outline);
      article.parentElement.classList.add("concept-has-outline");
    }
    setupSearch(search, groups, layout);
  };
})();
