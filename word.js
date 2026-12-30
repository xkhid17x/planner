// WORD - daily devotional (Word of the Day, Observation, Reflection, Drop a Prayer).
// Auto-verse uses the same shared verse.js + get-verse Edge Function as Preaching Notes.
(function () {
  let entries = [], current = null, dateKey = "", verse = null;
  let dirty = false, saveTimer = null, fetchTimer = null, saving = false, queuedAuto = false, fetchSeq = 0;

  const todayISO = () => iso(new Date());
  const shiftDate = (d, days) => {
    const x = new Date(d + "T00:00");
    x.setDate(x.getDate() + days);
    return iso(x);
  };

  function build() {
    const root = $("word");
    root.replaceChildren();

    const bar = el("div", "", "w-bar");
    const prev = el("button", "←", "w-nav"); prev.type = "button"; prev.id = "w-prev"; prev.title = "Previous day"; prev.setAttribute("aria-label", "Previous day");
    const date = el("input"); date.type = "date"; date.id = "w-date"; date.setAttribute("aria-label", "Devotional date");
    const next = el("button", "→", "w-nav"); next.type = "button"; next.id = "w-next"; next.title = "Next day"; next.setAttribute("aria-label", "Next day");
    const today = el("button", "Today"); today.type = "button"; today.id = "w-today";
    const state = el("small", "", "n-state"); state.id = "w-state";
    bar.append(prev, date, next, today, state);

    const hist = el("details", "", "w-history"); hist.id = "w-history";
    hist.append(el("summary", "Previous devotionals"));
    const histList = el("div", "", "w-history-list"); histList.id = "w-history-list";
    hist.append(histList);

    const w = el("section", "", "w-section");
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

    const bottom = el("div", "", "w-bottom");
    const save = el("button", "Save", "p"); save.type = "button"; save.id = "w-save";
    bottom.append(save);

    root.append(bar, hist, w, obs, refl, pray, bottom);
    enableDragScroll(box);
    enableDragScroll(obsIn, true);
    enableDragScroll(reflIn, true);
    enableDragScroll(prayIn, true);
  }

  // Touch uses native pan-y scrolling; mouse can drag-scroll long text without selecting it.
  function enableDragScroll(node, editable) {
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

  function setDirty(v) {
    dirty = !!v;
    const s = $("w-state");
    if (s) s.textContent = dirty ? "● Unsaved changes" : (current?.id ? "Saved" : "");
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
  function canLeave() {
    if (!dirty) return true;
    return confirm("You have unsaved changes to this devotional. Leave without saving?");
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
  const ok = r => { if (r.error) throw r.error; return r.data; };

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

  function renderHistory() {
    const list = $("w-history-list");
    const rows = entries.filter(e => e.dev_date !== dateKey);
    if (!rows.length) {
      list.replaceChildren(el("small", "No previous devotionals yet.", "empty"));
      return;
    }
    list.replaceChildren(...rows.map(e => {
      const b = el("button", e.dev_date + (e.reference ? " · " + e.reference : ""), "w-chip");
      b.type = "button";
      b.onclick = () => goToDate(e.dev_date);
      return b;
    }));
  }
  function fill(entry) {
    current = entry || null;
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
  async function goToDate(d) {
    if (!d || d > todayISO()) return;
    clearTimeout(fetchTimer);
    fetchSeq++;
    if (dirty) await save(true);
    if (dirty) { if (!confirm("Could not save changes yet. Leave anyway?")) { $("w-date").value = dateKey; return; } }
    dateKey = d;
    $("w-date").value = d;
    $("w-next").disabled = d >= todayISO();
    fill(entries.find(e => e.dev_date === d) || null);
    renderHistory();
  }
  async function load() {
    if (!DB) return;
    const { data, error } = await DB.from("word_devotionals").select().order("dev_date", { ascending: false });
    if (error) return say(error.message, true);
    entries = data || [];
    renderHistory();
    const row = entries.find(e => e.dev_date === dateKey);
    if (row && !dirty) fill(row);
    window.wordRefresh?.();
  }
  function weekDone(dates) {
    const wanted = new Set(dates || []);
    return entries.filter(e => wanted.has(e.dev_date) && !!(e.reference || e.verse_text || e.observation || e.reflection || e.prayer)).length;
  }
  function reset() {
    clearTimeout(saveTimer);
    clearTimeout(fetchTimer);
    fetchSeq++;
    current = null;
    dirty = false;
    dateKey = todayISO();
    fill(null);
    renderHistory();
  }
  function init() {
    if ($("w-verse-box")) return;
    build();
    dateKey = todayISO();
    $("w-date").value = dateKey;
    $("w-date").max = dateKey;
    $("w-next").disabled = true;

    $("w-prev").onclick = () => goToDate(shiftDate(dateKey, -1));
    $("w-next").onclick = () => goToDate(shiftDate(dateKey, 1));
    $("w-today").onclick = () => goToDate(todayISO());
    $("w-date").onchange = e => goToDate(e.target.value);
    $("w-load").onclick = () => fillVerse($("w-ref").value);
    $("w-clear").onclick = () => {
      fetchSeq++; clearTimeout(fetchTimer);
      $("w-ref").value = ""; $("w-status").textContent = "";
      renderVerse(null);
      scheduleSave();
    };
    $("w-save").onclick = () => save(false);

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

  window.Word = { init, canLeave, reset, load, weekDone, isDirty: () => dirty, flushSave: async () => { clearTimeout(saveTimer); if (dirty) await save(true); } };
})();
