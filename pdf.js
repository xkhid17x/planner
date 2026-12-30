// Shared print-to-PDF export for Preaching Notes and WORD.
// Uses the browser's built-in "Save as PDF" so rich text, highlights and images are kept.
(function () {
  const CITE = "The Holy Bible, New International Version® NIV® Copyright © 1973, 1978, 1984, 2011 by Biblica, Inc.® Used by Permission of Biblica, Inc.® All rights reserved worldwide.";
  const safeName = s => String(s || "export").replace(/[\\/:*?"<>|\r\n]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 80) || "export";

  function sheet() {
    let s = document.getElementById("pdf-sheet");
    if (!s) {
      s = document.createElement("div");
      s.id = "pdf-sheet";
      document.body.append(s);
    }
    return s;
  }
  function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }

  function print(opts) {
    const s = sheet();
    s.replaceChildren();
    s.append(el("div", "Weekly Ministry Planner", "pdf-brand"));
    s.append(el("h1", opts.title || "Weekly Ministry Planner"));
    const meta = (opts.meta || []).filter(Boolean);
    if (meta.length) {
      const m = el("div", "", "pdf-meta");
      for (const line of meta) m.append(el("div", line));
      s.append(m);
    }

    const main = el("div", "", "pdf-body");
    if (opts.body) main.append(opts.body);
    for (const sec of (opts.sections || [])) {
      const block = el("section");
      block.append(el("h2", sec.heading));
      if (sec.node) block.append(sec.node);
      else if (sec.text) block.append(el("p", sec.text, "pdf-pre"));
      main.append(block);
    }
    if (!opts.body && !(opts.sections || []).some(x => x.node || x.text)) {
      main.append(el("p", "No content yet.", "pdf-pre"));
    }
    s.append(main);
    if (opts.citation) s.append(el("div", CITE, "pdf-foot"));

    const oldTitle = document.title;
    document.title = safeName(opts.filename || opts.title);
    let restored = false;
    const restore = () => {
      if (restored) return;
      restored = true;
      document.title = oldTitle;
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    setTimeout(() => window.print(), 200);
  }

  window.ExportPDF = { print, citation: CITE };
})();
