(function () {
 const BUCKET = "preaching-note-images";
 const PURIFY = window.DOMPurify;
 let notes = [], current = null, dirty = false, view = "list", search = "";
 let undoStack = [], redoStack = [], lastTypeCommit = 0, verseBusy = false;
 let deleteArmed = null, deleteTimer = null;

 const clean = html => {
  const safe = PURIFY
   ? PURIFY.sanitize(html || "", { ADD_ATTR: ["data-path"], FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "input", "button"] })
   : String(html || "").replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
  // Only images saved in our private bucket are allowed.
  const box = document.createElement("div");
  box.innerHTML = safe;
  for (const img of box.querySelectorAll("img")) {
   if (!img.getAttribute("data-path")) img.remove();
   else img.removeAttribute("src");
  }
  return box.innerHTML;
 };
 const escape = s => String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
 const todayISO = () => iso(new Date());

 function build() {
  const root = $("notes");
  root.replaceChildren();
  const list = el("div", "", "n-view");
  list.id = "n-list-view";
  const head = el("div", "", "n-head");
  const title = el("h2", "Preaching Notes");
  const add = el("button", "+ New note", "p");
  add.type = "button"; add.id = "n-new";
  head.append(title, add);
  const find = el("input");
  find.type = "search"; find.id = "n-search";
  find.placeholder = "Search title, preacher, passage or tagsÔÇª";
  const ul = el("ul", "", "n-cards"); ul.id = "n-cards";
  list.append(head, find, ul);

  const ed = el("div", "", "n-view"); ed.id = "n-editor-view"; ed.hidden = true;
  const bar = el("div", "", "n-bar");
  const back = el("button", "? Notes"); back.type = "button"; back.id = "n-back";
  const state = el("small", "", "n-state"); state.id = "n-state";
  bar.append(back, state);
  const form = el("form", "", "n-form"); form.id = "n-form";
  const t = el("label", "Sermon Title"); const tIn = el("input"); tIn.id = "n-title"; tIn.maxLength = 160; tIn.placeholder = "What is the message about?"; t.append(tIn);
  const row = el("div", "", "row2");
  const pr = el("label", "Preacher"); const prIn = el("input"); prIn.id = "n-preacher"; prIn.maxLength = 120; prIn.placeholder = "Your name"; pr.append(prIn);
  const dt = el("label", "Date"); const dtIn = el("input"); dtIn.type = "date"; dtIn.id = "n-date"; dt.append(dtIn);
  row.append(pr, dt);
  const more = el("details", "", "n-more"); more.id = "n-more";
  more.append(el("summary", "More details"));
  const m1 = el("div", "", "row2");
  const ser = el("label", "Series"); const serIn = el("input"); serIn.id = "n-series"; serIn.maxLength = 120; ser.append(serIn);
  const pas = el("label", "Main passage"); const pasIn = el("input"); pasIn.id = "n-passage"; pasIn.maxLength = 120; pas.append(pasIn);
  m1.append(ser, pas);
  const m2 = el("div", "", "row2");
  const loc = el("label", "Location"); const locIn = el("input"); locIn.id = "n-location"; locIn.maxLength = 120; loc.append(locIn);
  const tag = el("label", "Tags (comma separated)"); const tagIn = el("input"); tagIn.id = "n-tags"; tagIn.maxLength = 200; tagIn.placeholder = "faith, prayer, Sunday"; tag.append(tagIn);
  m2.append(loc, tag);
  more.append(m1, m2);

  const tools = el("div", "", "n-tools"); tools.id = "n-tools";
  tools.setAttribute("role", "toolbar");
  tools.setAttribute("aria-label", "Formatting");
  const CMDS = [
   ["P", "formatBlock", "<P>", "Paragraph"], ["H1", "formatBlock", "<H1>", "Heading 1"],
   ["H2", "formatBlock", "<H2>", "Heading 2"], ["H3", "formatBlock", "<H3>", "Heading 3"],
   ["B", "bold", null, "Bold"], ["I", "italic", null, "Italic"], ["U", "underline", null, "Underline"],
   ["S", "strikeThrough", null, "Strikethrough"],
   ["?", "insertUnorderedList", null, "Bullet list"], ["1.", "insertOrderedList", null, "Numbered list"],
   ["?", "justifyLeft", null, "Align left"], ["?", "justifyCenter", null, "Align center"], ["?", "justifyRight", null, "Align right"],
   ["?", "formatBlock", "<BLOCKQUOTE>", "Quote"], ["?", "divider", null, "Divider"],
   ["??", "image", null, "Insert image"], ["?", "undo", null, "Undo"], ["?", "redo", null, "Redo"]
  ];
  for (const [label, cmd, val, tip] of CMDS) {
   const b = el("button", label); b.type = "button"; b.title = tip; b.setAttribute("aria-label", tip);
   b.dataset.cmd = cmd; b.dataset.val = val || "";
   tools.append(b);
  }
  const hlWrap = el("span", "", "n-hl-wrap");
  const hlBtn = el("button", "??"); hlBtn.type = "button"; hlBtn.title = "Highlight"; hlBtn.setAttribute("aria-label","Highlight"); hlBtn.id = "n-hl-btn";
  const hlPal = el("span", "", "n-hl-pal"); hlPal.id = "n-hl-pal"; hlPal.hidden = true;
  const COLORS = ["#fff176","#a5f3a1","#7ee7f2","#ffb3c7","#ffcc80","#cdb4ff"];
  for (const c of COLORS) {
   const sw = el("button", ""); sw.type = "button"; sw.className = "n-swatch"; sw.style.background = c;
   sw.dataset.color = c; sw.title = "Highlight color"; sw.setAttribute("aria-label", "Highlight color");
   hlPal.append(sw);
  }
  const none = el("button", "?"); none.type = "button"; none.className = "n-swatch n-swatch-none"; none.dataset.color = "none"; none.title = "Remove highlight"; none.setAttribute("aria-label","Remove highlight");
  hlPal.append(none);
  hlWrap.append(hlBtn, hlPal);
  tools.insertBefore(hlWrap, tools.children[8] || null);
  const editor = el("div", "", "n-editor"); editor.id = "n-editor";
  editor.contentEditable = "true"; editor.setAttribute("role", "textbox"); editor.setAttribute("aria-multiline", "true");
  editor.setAttribute("aria-label", "Sermon notes");
  editor.dataset.placeholder = "Write your sermon hereÔÇª Type a reference like John 3:16 or Rom 8:28-30, then press Space or Enter to insert the NIV text.";
  const hint = el("small", "Tip: type a reference such as John 3:16, Rom 8:28-30 or 1 Cor 13 and press Space or Enter to insert the NIV text. Undo removes it.");
  const status = el("div", "", "n-status"); status.id = "n-status"; status.setAttribute("role", "status");
  const copy = el("small", "Scripture text is provided by API.Bible (NIV).", "n-copy"); copy.id = "n-copy";
  const bottom = el("div", "", "n-bottom");
  const botSave = el("button", "Save", "p"); botSave.type = "button"; botSave.id = "n-save-bottom";
  bottom.append(botSave);
  const file = el("input"); file.type = "file"; file.id = "n-image"; file.accept = "image/*"; file.hidden = true;
  form.append(t, row, more, tools, editor, hint, status, copy, bottom, file);
  ed.append(bar, form);
  root.append(list, ed);
 }

 function setDirty(v) {
  dirty = !!v;
  const s = $("n-state");
  if (s) s.textContent = dirty ? "ÔùÅ Unsaved changes" : "";
 }
 function showView(which) {
  view = which;
  $("n-list-view").hidden = which !== "list";
  $("n-editor-view").hidden = which !== "editor";
  scrollTo(0, 0);
 }
 function canLeave() {
  if (!dirty) return true;
  return confirm("You have unsaved changes to this preaching note. Leave without saving?");
 }
 function stripDirtyImages() {
  for (const img of $("n-editor").querySelectorAll("img")) {
   if (img.getAttribute("data-path")) img.removeAttribute("src");
   else img.remove();
  }
 }
 function snapshot() {
  const box = document.createElement("div");
  box.innerHTML = $("n-editor").innerHTML;
  for (const img of box.querySelectorAll("img")) {
   if (img.getAttribute("data-path")) img.removeAttribute("src");
   else img.remove();
  }
  return box.innerHTML;
 }
 function commit() {
  const html = snapshot();
  if (undoStack[undoStack.length - 1] !== html) {
   undoStack.push(html);
   if (undoStack.length > 100) undoStack.shift();
  }
  redoStack = [];
  lastTypeCommit = performance.now();
 }
 function setEditor(html) {
  $("n-editor").innerHTML = clean(html);
  undoStack = [$("n-editor").innerHTML];
  redoStack = [];
 }
 function undo() {
  if (undoStack.length < 2) return;
  redoStack.push(undoStack.pop());
  const html = undoStack[undoStack.length - 1];
  $("n-editor").innerHTML = html;
  resolveImages();
  scheduleSave();
 }
 function redo() {
  if (!redoStack.length) return;
  const html = redoStack.pop();
  undoStack.push(html);
  $("n-editor").innerHTML = html;
  resolveImages();
  scheduleSave();
 }
 function placeEnd() {
  const ed = $("n-editor");
  const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false);
  const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
 }
 function command(cmd, val) {
  const ed = $("n-editor");
  ed.focus();
  if (cmd === "undo") return undo();
  if (cmd === "redo") return redo();
  if (cmd === "divider") {
   commit();
   document.execCommand("insertHTML", false, "<hr><p><br></p>");
   return scheduleSave();
  }
  if (cmd === "image") return $("n-image").click();
  if (cmd === "hilite") {
   commit();
   try { document.execCommand("styleWithCSS", false, true); } catch (_) {}
   if (val === "none") document.execCommand("removeFormat", false, null);
   else document.execCommand("hiliteColor", false, val);
   try { document.execCommand("styleWithCSS", false, false); } catch (_) {}
   const pal = $("n-hl-pal"); if (pal) pal.hidden = true;
   return scheduleSave();
  }
  commit();
  try { document.execCommand("styleWithCSS", false, false); } catch (_) {}
  if (cmd === "formatBlock") {
   const tag = String(val || "<P>").replace(/[<>]/g, "").toUpperCase();
   const sel = window.getSelection();
   let node = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
   let block = node;
   while (block && block !== ed && !(/^(H1|H2|H3|P|BLOCKQUOTE|DIV|LI)$/).test(block.nodeName)) block = block.parentNode;
   if (block && block.nodeName === tag) document.execCommand("formatBlock", false, "<P>");
   else document.execCommand("formatBlock", false, "<" + tag + ">");
  } else {
   document.execCommand(cmd, false, val || null);
  }
  scheduleSave();
 }
 async function resolveImages() {
  if (!DB) return;
  const imgs = [...$("n-editor").querySelectorAll("img[data-path]")];
  for (const img of imgs) {
   const path = img.getAttribute("data-path");
   if (!path) continue;
   const { data, error } = await DB.storage.from(BUCKET).createSignedUrl(path, 7 * 24 * 3600);
   if (!error && data?.signedUrl) img.src = data.signedUrl;
   else img.alt = "Image unavailable";
  }
 }
 async function uploadImage(file) {
  if (!file || !file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
   return say("Please choose an image under 5 MB.", true);
  }
  const { data: { user } } = await DB.auth.getUser();
  if (!user) return say("Please sign in first.", true);
  const ext = (file.name.split(".").pop() || "png").replace(/[^a-z0-9]/gi, "").toLowerCase() || "png";
  const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  $("n-status").textContent = "Uploading imageÔÇª";
  const { error } = await DB.storage.from(BUCKET).upload(path, file, { contentType: file.type });
  if (error) {
   $("n-status").textContent = "";
   return say("Image upload failed: " + error.message, true);
  }
  const ed = $("n-editor");
  commit(); ed.focus();
  const obj = URL.createObjectURL(file);
  document.execCommand("insertHTML", false, `<img data-path="${escape(path)}" src="${obj}" alt="Sermon image">`);
  $("n-status").textContent = "";
  scheduleSave();
 }

 // Reference detection: Space needs chapter:verse; Enter also allows chapter-only.
 function isRefText(cand, onEnter) {
  if (!cand || cand.length > 60 || /^https?:/i.test(cand)) return false;
  if (!/^\d?\s*[A-Za-z][A-Za-z\s.]*\s+\d+(?::\d+(?:\s*-\s*\d+)?)?$/.test(cand)) return false;
  if (!onEnter && !cand.includes(":")) return false; // "John 3" waits for Enter
  return true;
 }
 function candidateBeforeCaret(onEnter) {
  const s = window.getSelection();
  if (!s || !s.rangeCount) return "";
  const r = s.getRangeAt(0);
  if (!r.collapsed || !$("n-editor").contains(r.startContainer)) return "";
  const pre = r.cloneRange();
  pre.setStart(r.startContainer, 0);
  const line = pre.toString().split("\n").pop() || "";
  const tail = line.slice(-90).replace(/[\u2013\u2014]/g, "-").trim();
  if (!tail) return "";
  // Support "John 3:16; Romans 5:8"
  if (tail.includes(";")) {
   const parts = tail.split(";").map(x => x.trim()).filter(Boolean);
   if (parts.length > 1 && parts.length <= 5 && parts.every(p => isRefText(p, onEnter))) return parts.join("; ");
  }
  const parts = tail.split(";");
  const cand = parts[parts.length - 1].trim();
  return isRefText(cand, onEnter) ? cand : "";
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
 async function autoVerse(onEnter) {
  if (verseBusy || !DB) return;
  const ref = candidateBeforeCaret(onEnter);
  if (!ref) return;
  const sel0 = window.getSelection();
  const range0 = (sel0 && sel0.rangeCount) ? sel0.getRangeAt(0).cloneRange() : null;
  verseBusy = true;
  const st = $("n-status");
  try {
   const refs = ref.replace(/[\u2013\u2014]/g, "-").split(";").map(x => x.trim()).filter(Boolean);
   const items = [], tokens = [];
   for (const r of refs) {
    st.textContent = "Loading NIV text for " + r + "ÔÇª";
    const { data, error } = await DB.functions.invoke("get-verse", { body: { reference: r } });
    if (error) {
     let msg = data?.error || "";
     if (!msg) { try { msg = (await error.context?.json())?.error || ""; } catch (_) {} }
     throw new Error(msg || (navigator.onLine === false ? "You are offline. Connect to the internet to load NIV scripture." : "Could not reach the verse service. Check your connection and try again."));
    }
    if (!data || !data.content) throw new Error(data?.error || "No scripture text returned.");
    items.push(data);
    if (data.fumsToken) tokens.push(data.fumsToken);
    // NIV copyright shown once in footer
   }
   const ed = $("n-editor");
   ed.focus();
   if (range0) { const sRestore = window.getSelection(); sRestore.removeAllRanges(); sRestore.addRange(range0); }
   commit(); // snapshot includes typed ref; undo will restore it
   removeTypedRef(ed, ref);
   // Insert after the current top-level block (typed reference removed).
   const sel = window.getSelection();
   let node = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : ed;
   while (node && node.parentNode !== ed) node = node.parentNode;
   const after = node && node.parentNode === ed ? node.nextSibling : null;
   let lastInserted = null;
   for (const item of items) {
    const block = verseBlock(item);
    ed.insertBefore(block, after);
    const spacer = el("p"); spacer.append(el("br"));
    ed.insertBefore(spacer, after);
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
   if (window.fums && tokens.length) window.fums("trackView", tokens);
   st.textContent = "";
   scheduleSave();
  } catch (e) {
   st.textContent = (navigator.onLine === false && !/not a valid|not enabled|Invalid/i.test(e.message))
    ? "You are offline. Connect to the internet to load NIV scripture."
    : (e.message || "Could not load scripture right now.");
  } finally {
   verseBusy = false;
  }
 }

 function fill(n) {
  current = n;
  $("n-title").value = n?.title || "";
  $("n-preacher").value = n?.preacher || "";
  $("n-date").value = n?.note_date || todayISO();
  $("n-series").value = n?.series || "";
  $("n-passage").value = n?.main_passage || "";
  $("n-location").value = n?.location || "";
  $("n-tags").value = n?.tags || "";
  setEditor(n?.body || "");
  resolveImages();
  setDirty(false);
 }
 function open(n) {
  fill(n);
  dirty = false; clearTimeout(saveTimer);
  const st = $("n-state"); if (st) st.textContent = n ? "Saved" : "";
  showView("editor");
  setTimeout(() => $("n-title").focus(), 0);
 }
 async function load() {
  if (!DB) return;
  const { data, error } = await DB.from("preaching_notes").select().order("updated_at", { ascending: false });
  if (error) return say(error.message, true);
  notes = data || [];
  renderList();
 }
 function snippet(html) {
  const box = document.createElement("div");
  box.innerHTML = clean(html);
  return (box.textContent || "").replace(/\s+/g, " ").trim().slice(0, 120);
 }
 function renderList() {
  const q = search.trim().toLowerCase();
  const rows = notes.filter(n => !q || [n.title, n.preacher, n.note_date, n.main_passage, n.series, n.tags]
   .some(v => String(v || "").toLowerCase().includes(q)));
  const ul = $("n-cards");
  ul.replaceChildren(...(rows.length ? rows.map(n => {
   const li = el("li", "", "n-card");
   const main = el("div", "", "n-card-main");
   main.append(el("b", n.title || "Untitled sermon"), el("small", [n.preacher || "No preacher", n.note_date || ""].filter(Boolean).join(" ┬À ")));
   if (n.main_passage) main.append(el("small", n.main_passage));
   const s = snippet(n.body);
   if (s) main.append(el("small", s, "n-snip"));
   const actions = el("div", "", "n-actions");
   const op = el("button", "Open", "n-open"); op.type = "button"; op.onclick = () => open(n);
   const del = el("button", "Ô£ò", "del"); del.type = "button"; del.ariaLabel = "Delete " + (n.title || "note");
   del.onclick = async () => {
    if (deleteArmed !== n.id) {
     deleteArmed = n.id; del.textContent = "?"; del.classList.add("armed");
     say("Tap ? again to delete.");
     clearTimeout(deleteTimer);
     deleteTimer = setTimeout(() => { deleteArmed = null; del.textContent = "Ô£ò"; del.classList.remove("armed"); }, 3000);
     return;
    }
    deleteArmed = null; clearTimeout(deleteTimer); del.disabled = true;
    try {
     const { error } = await DB.from("preaching_notes").delete().eq("id", n.id);
     if (error) throw error;
     if (current?.id === n.id) fill(null);
     say("Note deleted."); await load();
    } catch (e) { say(e.message, true); del.disabled = false; }
   };
   actions.append(op, del);
   main.onclick = () => open(n);
   main.tabIndex = 0;
   main.onkeydown = e => { if (e.key === "Enter") open(n); };
   li.append(main, actions);
   return li;
  }) : [el("li", q ? "No notes match your search." : "No preaching notes yet. Tap + New note to start.", "empty")]));
 }
 let saveTimer = null, saving = false, queuedAuto = false;
 function scheduleSave() {
  clearTimeout(saveTimer);
  dirty = true;
  const st = $("n-state"); if (st) st.textContent = "? Unsaved changes";
  saveTimer = setTimeout(() => save(true), 1200);
 }
 async function save(auto) {
  if (!DB) return;
  clearTimeout(saveTimer);
  if (saving) { queuedAuto = queuedAuto || !!auto; return; }
  saving = true;
  const btn = $("n-save-bottom");
  if (btn) btn.disabled = true;
  $("n-status").textContent = "Saving?";
  try {
   stripDirtyImages();
   const body = clean($("n-editor").innerHTML);
   const { data: { user } } = await DB.auth.getUser();
   const row = {
    title: $("n-title").value.trim() || "Untitled sermon",
    preacher: $("n-preacher").value.trim() || null,
    note_date: $("n-date").value || todayISO(),
    series: $("n-series").value.trim() || null,
    main_passage: $("n-passage").value.trim() || null,
    location: $("n-location").value.trim() || null,
    tags: $("n-tags").value.trim() || null,
    body,
    user_id: user.id,
    updated_at: new Date().toISOString()
   };
   const res = current?.id
    ? await DB.from("preaching_notes").update(row).eq("id", current.id).select().single()
    : await DB.from("preaching_notes").insert(row).select().single();
   if (res.error) throw res.error;
   current = res.data;
   resolveImages();
   dirty = false;
   const st = $("n-state"); if (st) st.textContent = "Saved";
   $("n-status").textContent = "";
   if (!auto) say("Note saved.");
   await load();
  } catch (e) {
   $("n-status").textContent = "";
   const st = $("n-state"); if (st) st.textContent = "? Unsaved changes";
   dirty = true;
   if (!auto) say(e.message, true);
   else $("n-status").textContent = "Could not auto-save: " + (e.message || "check connection");
  } finally {
   saving = false;
   if (btn) btn.disabled = false;
   if (queuedAuto) { queuedAuto = false; scheduleSave(); }
  }
 }
 async function back() {
  clearTimeout(saveTimer);
  if (dirty) { await save(true); }
  if (dirty) { if (!confirm("Could not save changes yet. Leave anyway?")) return; }
  dirty = false;
  const st = $("n-state"); if (st) st.textContent = "";
  showView("list");
  renderList();
 }
 function reset() {
  clearTimeout(saveTimer);
  current = null;
  fill(null);
  dirty = false;
  const st = $("n-state"); if (st) st.textContent = "";
  showView("list");
 }

 function init() {
  if ($("n-list-view")) return;
  build();
  $("n-new").onclick = () => { if (canLeave()) open(null); };
  $("n-search").oninput = e => { search = e.target.value; renderList(); };
  $("n-back").onclick = back;
  $("n-save-bottom").onclick = () => save(false);
  $("n-form").onsubmit = e => { e.preventDefault(); save(false); };
  $("n-tools").onmousedown = e => {
   if (e.target.closest("button")) e.preventDefault();
  };
  $("n-tools").onclick = e => {
   const sw = e.target.closest(".n-swatch");
   if (sw) { command("hilite", sw.dataset.color); return; }
   if (e.target.closest("#n-hl-btn")) { const pal = $("n-hl-pal"); if (pal) pal.hidden = !pal.hidden; return; }
   const b = e.target.closest("button[data-cmd]");
   if (b) { const pal = $("n-hl-pal"); if (pal) pal.hidden = true; command(b.dataset.cmd, b.dataset.val); }
  };
  document.addEventListener("click", e => { const pal = $("n-hl-pal"); if (pal && !e.target.closest(".n-hl-wrap")) pal.hidden = true; });
  $("n-image").onchange = e => {
   const f = e.target.files?.[0];
   e.target.value = "";
   if (f) uploadImage(f);
  };
  const ed = $("n-editor");
  ed.addEventListener("beforeinput", e => {
   if (performance.now() - lastTypeCommit > 900) commit();
  });
  ed.addEventListener("input", () => scheduleSave());
  ed.addEventListener("keydown", e => {
   const mod = e.ctrlKey || e.metaKey;
   if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
   if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
   if (e.key === "Enter" && !e.shiftKey) {
    if (candidateBeforeCaret(true)) { e.preventDefault(); autoVerse(true); }
    return;
   }
   if (e.key === " " || e.key === "Spacebar") {
    const ref = candidateBeforeCaret(false);
    if (ref) { e.preventDefault(); autoVerse(false); }
   }
  });
  for (const id of ["n-title", "n-preacher", "n-date", "n-series", "n-passage", "n-location", "n-tags"]) {
   $(id).oninput = () => scheduleSave();
  }
  window.addEventListener("beforeunload", e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
  if (window.fums) {
   DB?.auth.getUser().then(({ data }) => {
    if (data?.user) window.fums("config", { userId: data.user.id });
   });
  }
  load();
 }

 window.Notes = { init, canLeave, reset, load, openList: load, back, isDirty: () => dirty, flushSave: async () => { clearTimeout(saveTimer); if (dirty) await save(true); } };
})();
