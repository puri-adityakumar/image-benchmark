(() => {
  "use strict";

  const toc = document.querySelector(".toc");
  if (!toc) return;

  const entries = Array.from(toc.querySelectorAll('a[href^="#"]'))
    .map(link => ({ link, target: document.getElementById(decodeURIComponent(link.hash.slice(1))) }))
    .filter(entry => entry.target);
  if (!entries.length) return;

  const topItems = Array.from(toc.querySelectorAll(":scope > ol > li"));
  toc.classList.add("toc-ready");

  const railQuery = window.matchMedia("(min-width: 68.75rem)");
  let current = null;

  // Closed appendix entries hide their content, so open the one a link points to.
  const openTarget = hash => {
    const id = decodeURIComponent((hash || "").slice(1));
    const target = id && document.getElementById(id);
    if (target && target.tagName === "DETAILS") target.open = true;
  };

  // Keep the active link visible inside the rail without scrolling the page.
  const revealInRail = link => {
    if (!railQuery.matches || toc.scrollHeight <= toc.clientHeight) return;
    const box = toc.getBoundingClientRect();
    const item = link.getBoundingClientRect();
    if (item.top < box.top) toc.scrollTop -= box.top - item.top + 16;
    else if (item.bottom > box.bottom) toc.scrollTop += item.bottom - box.bottom + 16;
  };

  const setCurrent = link => {
    if (link === current) return;
    if (current) current.removeAttribute("aria-current");
    const activeTop = link ? link.closest(".toc > ol > li") : null;
    topItems.forEach(item => item.classList.toggle("toc-open", item === activeTop));
    if (link) {
      link.setAttribute("aria-current", "true");
      revealInRail(link);
    }
    current = link;
  };

  const update = () => {
    const line = window.innerHeight * 0.25;
    const atBottom = Math.ceil(window.innerHeight + window.scrollY) >= document.documentElement.scrollHeight - 4;
    let active = null;
    for (const entry of entries) {
      const top = entry.target.getBoundingClientRect().top;
      if (top <= line || (atBottom && top < window.innerHeight)) active = entry;
    }
    // At the end of the page several short entries share the screen; prefer the one just linked to.
    if (atBottom && location.hash) {
      const linked = entries.find(entry => entry.link.hash === location.hash);
      const box = linked && linked.target.getBoundingClientRect();
      if (box && box.top < window.innerHeight && box.bottom > 0) active = linked;
    }
    setCurrent((active || entries[0]).link);
  };

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      update();
    });
  };

  const observer = new IntersectionObserver(schedule, {
    rootMargin: "0px 0px -75% 0px",
    threshold: [0, 1]
  });
  entries.forEach(entry => observer.observe(entry.target));

  const footer = document.querySelector(".report-footer");
  if (footer) new IntersectionObserver(schedule, { threshold: [0, 1] }).observe(footer);

  document.addEventListener("click", event => {
    const link = event.target.closest('a[href^="#"]');
    if (link) openTarget(link.hash);
  });
  window.addEventListener("hashchange", () => openTarget(location.hash));
  document.addEventListener("toggle", schedule, true);
  window.addEventListener("resize", schedule);

  openTarget(location.hash);
  update();
})();
