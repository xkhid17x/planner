// WORD - daily devotional (Word of the Day, Observation, Reflection, Drop a Prayer).
// List + editor layout matches Preaching Notes; auto-verse is shared in verse.js.
(function () {
  let entries = [], current = null, dateKey = "", verse = null, view = "list", search = "";
  let dirty = false, saveTimer = null, fetchTimer = null, saving = false, queuedAuto = false, fetchSeq = 0;
  let deleteArmed = null, deleteTimer = null;

  const todayISO = () => iso(new Date());
  const ok = r => { if (r.error) throw r.error; return r.data; };

  // Touch uses native pan-y scrolling; mouse can drag-scroll long text without selecting it.
  function enableDragScroll(node, editable) {
    if (!node || node.dataset.dragReady) return;
    node.dataset.dragReady = "1";
    let active = false, startY = 0, startScroll = 0, moved = false, onMove = null, onUp = null;
    node.addEventListener("pointerdown", e => {
      if (e.pointerType !== "mouse" || e.button !== 0 || node.scrollHeight <= node.clientHeight) return;
      active = true; moved = false; startY = e.clientY; startScroll = node.scrollTop;
      onMove = ev => {
        if (!active) return;
        const dy = ev.clientY - startY;
        if (!moved && Math.abs(dy) > 6) { moved = true; node.classList.add("dragging"); }
        if (moved) { node.scrollTop = startScroll - dy; ev.preventDefault(); }
      };
      onUp = () => {
        active = false;
        node.classList.remove("dragging");
        if (!moved && editable) node.focus();
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });
    node.addEventListener("selectstart", e => { if (active && moved) e.preventDefault(); });
  }

  function build() {
    const root = $("word");
    root.replaceChildren();

    const list = el("div", "", "n-view"); list.id = "w-list-view";
    const head = el("div", "", "n-head");
    head.append(el("h2", "WORD"));
    const add = el("button", "+ New WORD", "p"); add.type = "button"; add.id = "w-new";
    head.append(add);
    const find = el("input"); find.type = "search"; find.id = "w-search";
    find.placeholder = "Search date, verse or notes…";
    const ul = el("ul", "", "n-cards"); ul.id = "w-cards";
    list.append(head, find, ul);

    const ed = el("div", "", "n-view"); ed.id = "w-editor-view"; ed.hidden = true;
    const bar = el("div", "", "n-bar");
    const back = el("button", "← WORD"); back.type = "button"; back.id = "w-back";
    const state = el("small", "", "n-state"); state.id = "w-state";
    const pdf = el("button", "Export PDF"); pdf.type = "button"; pdf.id = "w-pdf";
    bar.append(back, state, pdf);

    const form = el("form", "", "n-form"); form.id = "w-form";
    const dateLabel = el("label", "Date");
    const dateIn = el("input"); dateIn.type = "date"; dateIn.id = "w-date"; dateIn.max = todayISO();
    dateLabel.append(dateIn);

    const w = el("div", "", "w-section");
    w.append(el("h2", "Word of the Day"), el("small", "The Bible verse or passage for the day."));
    const refLabel = el("label", "Verse reference");
    const ref = el("input"); ref.type = "text"; ref.id = "w-ref"; ref.maxLength = 120; ref.autocomplete = "off";
    ref.placeholder = "Type a reference like John 3:16 or Rom 8:28-30, then Space or Enter";
    refLabel.append(ref);
    const actions = el("div", "", "w-ref-actions");
    const load = el("button", "Load verse"); load.type = "button"; load.id = "w-load";
    const clear = el("button", "Clear verse"); clear.type = "button"; clear.id = "w-clear";
    actions.append(load, clear);
    const status = el("div", "", "n-status"); status.id = "w-status"; status.setAttribute("role", "status");
    const box = el("div", "", "w-verse-box"); box.id = "w-verse-box"; box.hidden = true;
    const copy = el("small", "The Holy Bible, New International Version® NIV® Copyright © 1973, 1978, 1984, 2011 by Biblica, Inc.® Used by Permission of Biblica, Inc.® All rights reserved worldwide.", "n-copy");
    w.append(refLabel, actions, status, box, copy);

    const obs = el("section", "", "w-section");
    obs.append(el("h2", "Observation"), el("small", "What does the verse say?"));
    const obsIn = el("textarea"); obsIn.id = "w-observation"; obsIn.maxLength = 8000;
    obsIn.placeholder = "What do you notice or understand from the passage?";
    obs.append(obsIn);

    const refl = el("section", "", "w-section");
    refl.append(el("h2", "Reflection"), el("small", "What is God teaching me through this verse?"));
    const reflIn = el("textarea"); reflIn.id = "w-reflection"; reflIn.maxLength = 8000;
    reflIn.placeholder = "Your thoughts and realizations…";
    refl.append(reflIn);

    const pray = el("section", "", "w-section");
    pray.append(el("h2", "Drop a Prayer"), el("small", "Your prayer in response to the Word."));
    const prayIn = el("textarea"); prayIn.id = "w-prayer"; prayIn.maxLength = 8000;
    prayIn.placeholder = "Lord, here is my prayer…";
    pray.append(prayIn);

    const bottom = el("div", "", "n-bottom");
    const save = el("button", "Save", "p"); save.type = "button"; save.id = "w-save";
    bottom.append(save);

    form.append(dateLabel, w, obs, refl, pray, bottom);
    ed.append(bar, form);
    root.append(list, ed);

    enableDragScroll(box);
    enableDragScroll(obsIn, true);
    enableDragScroll(reflIn, true);
    enableDragScroll(prayIn, true);
  }

  function setDirty(v) {
    dirty = !!v;
    const s = $("w-state");
    if (s) s.textContent = dirty ? "● Unsaved changes" : (current?.id ? "Saved" : "");
  }
  function showView(which) {
    view = which;
    $("w-list-view").hidden = which !== "list";
    $("w-editor-view").hidden = which !== "editor";
    scrollTo(0, 0);
  }
  function canLeave() {
    if (!dirty) return true;
    return confirm("You have unsaved changes to this devotional. Leave without saving?");
  }
  function renderVerse(v) {
    const box = $("w-verse-box");
    verse = v && v.content ? v : null;
    if (verse) {
      box.replaceChildren(window.Verse.verseBlock({ reference: verse.reference, content: verse.content }));
      box.hidden = false;
    } else {
      box.replaceChildren();
      box.hidden = true;
    }
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    setDirty(true);
    saveTimer = setTimeout(() => save(true), 1200);
  }
  async function save(auto) {
    if (!DB) return;
    clearTimeout(saveTimer);
    if (saving) { queuedAuto = queuedAuto || !!auto; return; }
    saving = true;
    const btn = $("w-save");
    if (btn) btn.disabled = true;
    const st = $("w-state"); if (st) st.textContent = "Saving…";
    try {
      const { data: { user } } = await DB.auth.getUser();
      if (!user) throw new Error("Please sign in first.");
      const refVal = $("w-ref").value.trim();
      const row = {
        user_id: user.id,
        dev_date: dateKey || todayISO(),
        reference: refVal || null,
        verse_text: verse?.content || null,
        fums_token: verse?.tokens || null,
        observation: $("w-observation").value.trim() || null,
        reflection: $("w-reflection").value.trim() || null,
        prayer: $("w-prayer").value.trim() || null,
        updated_at: new Date().toISOString()
      };
      const hasContent = !!(row.reference || row.verse_text || row.observation || row.reflection || row.prayer);
      if (!hasContent) {
        if (current?.id) ok(await DB.from("word_devotionals").delete().eq("id", current.id));
        current = null;
      } else {
        const res = await DB.from("word_devotionals").upsert(row, { onConflict: "user_id,dev_date" }).select().single();
        if (res.error) throw res.error;
        current = res.data;
      }
      dirty = false;
      setDirty(false);
      if (!auto) say("Devotional saved.");
      await load();
    } catch (e) {
      dirty = true;
      setDirty(true);
      if (!auto) say(e.message, true);
      else $("w-status").textContent = "Could not auto-save: " + (e.message || "check connection");
    } finally {
      saving = false;
      if (btn) btn.disabled = false;
      if (queuedAuto) { queuedAuto = false; scheduleSave(); }
    }
  }

  async function fillVerse(raw) {
    const ref = String(raw || "").trim();
    if (!ref) { renderVerse(null); scheduleSave(); return; }
    const seq = ++fetchSeq;
    try {
      const { items, tokens } = await window.Verse.fetchRefs(ref, $("w-status"));
      if (seq !== fetchSeq) return;
      const display = {
        reference: items.map(i => i.reference).join("; "),
        content: items.map(i => String(i.content || "").trim()).join("\n\n"),
        tokens: tokens.join(",")
      };
      renderVerse(display);
      window.Verse.track(tokens);
      $("w-ref").value = ref;
      $("w-status").textContent = "";
      scheduleSave();
    } catch (e) {
      if (seq === fetchSeq) $("w-status").textContent = window.Verse.errorText(e);
    }
  }

  function snippet(text) {
    return String(text || "").replace(/\s+/g, " ").trim().slice(0, 160);
  }
  function renderList() {
    const q = search.trim().toLowerCase();
    const rows = entries.filter(e => !q || [e.dev_date, e.reference, e.verse_text, e.observation, e.reflection, e.prayer]
      .some(v => String(v || "").toLowerCase().includes(q)));
    const ul = $("w-cards");
    ul.replaceChildren(...(rows.length ? rows.map(e => {
      const li = el("li", "", "n-card");
      const main = el("div", "", "n-card-main");
      main.append(el("b", e.reference ? "WORD · " + e.reference : "WORD of the Day"), el("small", e.dev_date || ""));
      if (e.verse_text) {
        main.append(el("small", snippet(e.verse_text), "w-card-verse"));
      }
      const actions = el("div", "", "n-actions");
      const op = el("button", "Open", "n-open"); op.type = "button"; op.onclick = () => open(e);
      const del = el("button", "✕", "del"); del.type = "button"; del.ariaLabel = "Delete WORD for " + (e.dev_date || "");
      del.onclick = async () => {
        if (deleteArmed !== e.id) {
          deleteArmed = e.id; del.classList.add("armed");
          say("Tap ✕ again to delete.");
          clearTimeout(deleteTimer);
          deleteTimer = setTimeout(() => { deleteArmed = null; del.classList.remove("armed"); }, 3000);
          return;
        }
        deleteArmed = null; clearTimeout(deleteTimer); del.disabled = true;
        try {
          ok(await DB.from("word_devotionals").delete().eq("id", e.id));
          if (current?.id === e.id) fill(null);
          say("WORD entry deleted.");
          await load();
        } catch (err) { say(err.message, true); del.disabled = false; }
      };
      actions.append(op, del);
      main.onclick = () => open(e);
      main.tabIndex = 0;
      main.onkeydown = ev => { if (ev.key === "Enter") open(e); };
      li.append(main, actions);
      return li;
    }) : [el("li", q ? "No WORD entries match your search." : "No WORD entries yet. Tap + New WORD to start.", "empty")]));
  }

  function fill(entry) {
    current = entry || null;
    $("w-date").value = dateKey;
    $("w-ref").value = entry?.reference || "";
    const v = entry?.verse_text ? {
      reference: entry.reference || "",
      content: entry.verse_text,
      tokens: entry.fums_token || ""
    } : null;
    renderVerse(v);
    if (v && v.tokens) window.Verse.track(v.tokens.split(","));
    $("w-observation").value = entry?.observation || "";
    $("w-reflection").value = entry?.reflection || "";
    $("w-prayer").value = entry?.prayer || "";
    $("w-status").textContent = "";
    dirty = false;
    setDirty(false);
  }
  function open(entry, d) {
    clearTimeout(saveTimer);
    clearTimeout(fetchTimer);
    fetchSeq++;
    dateKey = d || entry?.dev_date || todayISO();
    fill(entry);
    const st = $("w-state"); if (st) st.textContent = entry ? "Saved" : "";
    showView("editor");
    setTimeout(() => $("w-ref").focus(), 0);
  }
  async function back() {
    clearTimeout(saveTimer);
    if (dirty) await save(true);
    if (dirty) { if (!confirm("Could not save changes yet. Leave anyway?")) return; }
    dirty = false;
    setDirty(false);
    showView("list");
    renderList();
  }
  async function load() {
    if (!DB) return;
    const { data, error } = await DB.from("word_devotionals").select().order("dev_date", { ascending: false });
    if (error) return say(error.message, true);
    entries = data || [];
    renderList();
    window.wordRefresh?.();
  }
  function weekDone(dates) {
    const wanted = new Set(dates || []);
    return entries.filter(e => wanted.has(e.dev_date) && !!(e.reference || e.verse_text || e.observation || e.reflection || e.prayer)).length;
  }
  function exportPDF() {
    const ref = $("w-ref").value.trim();
    const d = $("w-date").value || dateKey || todayISO();
    const title = ref ? "WORD · " + ref : "WORD of the Day";
    const sections = [];
    if (!$("w-verse-box").hidden) {
      const v = $("w-verse-box").cloneNode(true);
      v.hidden = false; v.removeAttribute("id"); v.removeAttribute("class");
      sections.push({ heading: "Word of the Day", node: v });
    }
    for (const [heading, id] of [["Observation", "w-observation"], ["Reflection", "w-reflection"], ["Drop a Prayer", "w-prayer"]]) {
      const t = $(id).value.trim();
      if (t) sections.push({ heading, text: t });
    }
    say("In the print screen, choose \"Save as PDF\".");
    window.ExportPDF.print({
      title, meta: [d], sections, citation: true,
      filename: "WORD - " + d + (ref ? " - " + ref : "")
    });
  }
  function reset() {
    clearTimeout(saveTimer);
    clearTimeout(fetchTimer);
    fetchSeq++;
    current = null;
    dirty = false;
    dateKey = todayISO();
    fill(null);
    showView("list");
  }

  function init() {
    if ($("w-list-view")) return;
    build();
    dateKey = todayISO();
    $("w-new").onclick = () => {
      const today = todayISO();
      open(entries.find(e => e.dev_date === today) || null, today);
    };
    $("w-search").oninput = e => { search = e.target.value; renderList(); };
    $("w-back").onclick = back;
    $("w-pdf").onclick = exportPDF;
    $("w-save").onclick = () => save(false);
    $("w-form").onsubmit = e => { e.preventDefault(); save(false); };
    $("w-date").onchange = async e => {
      const d = e.target.value;
      if (!d || d > todayISO()) { e.target.value = dateKey; return; }
      if (d === dateKey) return;
      if (dirty) await save(true);
      if (dirty) { if (!confirm("Could not save changes yet. Leave anyway?")) { e.target.value = dateKey; return; } }
      dateKey = d;
      fill(entries.find(x => x.dev_date === d) || null);
      renderList();
    };
    $("w-load").onclick = () => fillVerse($("w-ref").value);
    $("w-clear").onclick = () => {
      fetchSeq++; clearTimeout(fetchTimer);
      $("w-ref").value = ""; $("w-status").textContent = "";
      renderVerse(null);
      scheduleSave();
    };

    const ref = $("w-ref");
    ref.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
        const cand = window.Verse.candidateInInput(ref, e.key === "Enter");
        if (cand) { e.preventDefault(); clearTimeout(fetchTimer); fillVerse(cand); }
      }
    });
    ref.addEventListener("input", () => {
      $("w-status").textContent = "";
      clearTimeout(fetchTimer);
      scheduleSave();
      const val = ref.value.trim();
      if (!val) { fetchSeq++; renderVerse(null); return; }
      const cand = window.Verse.detectFromTail(val, false) || window.Verse.detectFromTail(val, true);
      if (cand) fetchTimer = setTimeout(() => { if (ref.value.trim() === val) fillVerse(val); }, 900);
    });
    for (const id of ["w-observation", "w-reflection", "w-prayer"]) $(id).oninput = () => scheduleSave();
    window.addEventListener("beforeunload", e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
    if (window.fums) {
      DB?.auth.getUser().then(({ data }) => {
        if (data?.user) window.fums("config", { userId: data.user.id });
      });
    }
    load();
  }

  window.Word = { init, canLeave, reset, load, openList: load, weekDone, back, isDirty: () => dirty, flushSave: async () => { clearTimeout(saveTimer); if (dirty) await save(true); } };
})();
