// Shared NIV auto-verse logic used by Preaching Notes (Edit) and WORD.
// All scripture text comes only from the signed-in get-verse Edge Function (API.Bible).
(function () {
  let busy = false;

  // Reference detection: Space needs chapter:verse; Enter also allows chapter-only.
  function isRefText(cand, onEnter) {
    if (!cand || cand.length > 60 || /^https?:/i.test(cand)) return false;
    if (!/^\d?\s*[A-Za-z][A-Za-z\s.]*\s+\d+(?::\d+(?:\s*-\s*\d+)?)?$/.test(cand)) return false;
    if (!onEnter && !cand.includes(":")) return false; // "John 3" waits for Enter
    return true;
  }

  function detectFromTail(tailRaw, onEnter) {
    const tail = String(tailRaw || "").slice(-90).replace(/[\u2013\u2014]/g, "-").trim();
    if (!tail) return "";
    // Support "John 3:16; Romans 5:8"
    if (tail.includes(";")) {
      const parts = tail.split(";").map(x => x.trim()).filter(Boolean);
      if (parts.length > 1 && parts.length <= 5 && parts.every(p => isRefText(p, onEnter))) return parts.join("; ");
    }
    const cand = tail.split(";").pop().trim();
    return isRefText(cand, onEnter) ? cand : "";
  }

  function candidateBeforeCaret(ed, onEnter) {
    const s = window.getSelection();
    if (!s || !s.rangeCount) return "";
    const r = s.getRangeAt(0);
    if (!r.collapsed || !ed.contains(r.startContainer)) return "";
    const pre = r.cloneRange();
    pre.setStart(r.startContainer, 0);
    const line = pre.toString().split("\n").pop() || "";
    return detectFromTail(line, onEnter);
  }

  function candidateInInput(input, onEnter) {
    if (!input) return "";
    const pos = input.selectionStart == null ? String(input.value || "").length : input.selectionStart;
    return detectFromTail(String(input.value || "").slice(0, pos), onEnter);
  }

  function verseBlock(item) {
    const bq = el("blockquote", "", "auto-verse");
    bq.append(el("p", item.reference + " (NIV)", "verse-label"));
    const text = el("p", "", "verse-text");
    text.textContent = (item.content || "").trim();
    bq.append(text);
    return bq;
  }

  function removeTypedRef(ed, ref) {
    const want = ref.replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim();
    if (!want) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const r = sel.getRangeAt(0);
    if (!r.collapsed || !ed.contains(r.startContainer)) return;
    let node = r.startContainer;
    while (node && node.parentNode !== ed) node = node.parentNode;
    const scope = (node && node.parentNode === ed) ? node : ed;
    const texts = [];
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) texts.push(walker.currentNode);
    let caretNode = r.startContainer, caretOff = r.startOffset;
    if (caretNode.nodeType !== 3) {
      const t = texts[texts.length - 1]; if (!t) return; caretNode = t; caretOff = t.nodeValue.length;
    }
    let idx = texts.indexOf(caretNode);
    if (idx < 0) return;
    let before = "";
    for (let i = 0; i < idx; i++) before += texts[i].nodeValue;
    before += caretNode.nodeValue.slice(0, caretOff);
    const normBefore = before.replace(/[\u2013\u2014]/g, "-");
    const low = normBefore.toLowerCase();
    const wlow = want.toLowerCase();
    const pos = low.lastIndexOf(wlow);
    if (pos < 0) return;
    const endPos = pos + want.length;
    let cur = 0;
    for (const t of texts) {
      const v = t.nodeValue; const start = cur; const end = cur + v.length; cur = end;
      const a = Math.max(pos, start); const b = Math.min(endPos, end);
      if (b <= a) continue;
      const la = a - start; const lb = b - start;
      t.nodeValue = v.slice(0, la) + v.slice(lb);
      if (t === caretNode) {
        const removedBeforeCaret = Math.max(0, Math.min(caretOff, lb) - la);
        caretOff = Math.max(la, caretOff - removedBeforeCaret);
        try { r.setStart(t, Math.min(caretOff, t.nodeValue.length)); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); } catch (_) {}
      }
    }
    if (scope !== ed && (scope.textContent || "").trim() === "" && !scope.querySelector("img,hr,br")) scope.innerHTML = "<br>";
  }

  function track(tokens) {
    if (window.fums && tokens && tokens.length) window.fums("trackView", tokens);
  }

  function errorText(e) {
    const msg = String(e?.message || "");
    return (navigator.onLine === false && !/not a valid|not enabled|Invalid/i.test(msg))
      ? "You are offline. Connect to the internet to load NIV scripture."
      : (msg || "Could not load scripture right now.");
  }

  async function fetchRefs(input, statusEl) {
    if (!window.DB) throw new Error("Please sign in first.");
    const refs = String(input || "").replace(/[\u2013\u2014]/g, "-").split(";").map(x => x.trim()).filter(Boolean);
    const items = [], tokens = [];
    for (const r of refs) {
      if (statusEl) statusEl.textContent = "Loading NIV text for " + r + "\u2026";
      const { data, error } = await window.DB.functions.invoke("get-verse", { body: { reference: r } });
      if (error) {
        let msg = data?.error || "";
        if (!msg) { try { msg = (await error.context?.json())?.error || ""; } catch (_) {} }
        throw new Error(msg || (navigator.onLine === false
          ? "You are offline. Connect to the internet to load NIV scripture."
          : "Could not reach the verse service. Check your connection and try again."));
      }
      if (!data || !data.content) throw new Error(data?.error || "No scripture text returned.");
      items.push(data);
      if (data.fumsToken) tokens.push(data.fumsToken);
    }
    if (statusEl) statusEl.textContent = "";
    return { items, tokens };
  }

  // Editor mode (Preaching Notes): detect reference before caret, remove it, insert verse block(s).
  async function autoVerse(opts) {
    const { editor, statusEl, commit, onChange, onEnter } = opts || {};
    if (busy || !window.DB || !editor) return false;
    const ref = candidateBeforeCaret(editor, !!onEnter);
    if (!ref) return false;
    const sel0 = window.getSelection();
    const range0 = (sel0 && sel0.rangeCount && editor.contains(sel0.getRangeAt(0).startContainer))
      ? sel0.getRangeAt(0).cloneRange() : null;
    busy = true;
    try {
      const { items, tokens } = await fetchRefs(ref, statusEl);
      editor.focus();
      if (range0) { const sRestore = window.getSelection(); sRestore.removeAllRanges(); sRestore.addRange(range0); }
      if (commit) commit(); // snapshot includes typed ref; undo will restore it
      removeTypedRef(editor, ref);
      const sel = window.getSelection();
      let node = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : editor;
      while (node && node.parentNode !== editor) node = node.parentNode;
      const after = node && node.parentNode === editor ? node.nextSibling : null;
      let lastInserted = null;
      for (const item of items) {
        const block = verseBlock(item);
        editor.insertBefore(block, after);
        const spacer = el("p"); spacer.append(el("br"));
        editor.insertBefore(spacer, after);
        lastInserted = spacer;
      }
      if (lastInserted) {
        const range = document.createRange();
        range.setStart(lastInserted, 0);
        range.collapse(true);
        const s2 = window.getSelection();
        s2.removeAllRanges();
        s2.addRange(range);
      }
      track(tokens);
      if (statusEl) statusEl.textContent = "";
      if (onChange) onChange();
      return true;
    } catch (e) {
      if (statusEl) statusEl.textContent = errorText(e);
      return false;
    } finally {
      busy = false;
    }
  }

  window.Verse = { isRefText, detectFromTail, candidateBeforeCaret, candidateInInput, verseBlock, removeTypedRef, fetchRefs, track, errorText, autoVerse, isBusy: () => busy };
})();
