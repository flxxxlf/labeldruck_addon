/* Labeldruck – Oberfläche (ohne Abhängigkeiten) */
(() => {
  "use strict";

  const LABEL_W = 104, LABEL_H = 210;
  const LABEL_RATIO = LABEL_W / LABEL_H;
  const MIN_SIZE = 0.03; // kleinste Rahmengröße (Anteil)

  const $ = (id) => document.getElementById(id);
  const el = {
    uploadView: $("uploadView"), editView: $("editView"), dropZone: $("dropZone"), fileInput: $("fileInput"),
    pasteBtn: $("pasteBtn"), pasteZone: $("pasteZone"), pasteHint: $("pasteHint"),
    pageStrip: $("pageStrip"), stageWrap: $("stageWrap"), stage: $("stage"), canvas: $("imageCanvas"),
    crop: $("cropBox"), stageLoading: $("stageLoading"), rotLeft: $("rotLeft"), rotRight: $("rotRight"),
    autoCrop: $("autoCrop"), resetCrop: $("resetCrop"), modeHint: $("modeHint"),
    sheet: $("printSheet"), sheetImg: $("sheetImg"), sheetBody: $("sheetBody"), sheetCancel: $("sheetCancel"),
    sheetPrint: $("sheetPrint"), sheetInfo: $("sheetInfo"),
    actionBar: $("actionBar"), printBtn: $("printBtn"), reprintBtn: $("reprintBtn"), pdfBtn: $("pdfBtn"), newBtn: $("newBtn"),
    toast: $("toast"), toastIcon: $("toastIcon"), toastTitle: $("toastTitle"), toastText: $("toastText"), toastClose: $("toastClose"),
    busy: $("busy"), busyText: $("busyText"), chip: $("printerChip"), chipText: $("printerText"),
  };
  const segButtons = [...document.querySelectorAll(".segmented button")];

  const FULL = () => ({ x: 0, y: 0, w: 1, h: 1 });

  const state = {
    id: null, pages: 1, page: 1,
    lock: true,                          // Rahmen im Labelformat 104:210
    rotation: 0,
    crop: FULL(),                        // normiert auf das gedrehte Bild
    pageState: {},                       // je Seite: { rotation, crop, edited }
    img: null,                           // Vorschau der aktuellen Seite (ungedreht)
    rotated: null,                       // Canvas mit gedrehter Vorschau
    lastPrint: null,
  };

  // ---------- Hilfen ----------
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function busy(on, text) {
    el.busy.hidden = !on;
    if (text) el.busyText.textContent = text;
  }

  async function api(path, body) {
    const opts = body instanceof FormData
      ? { method: "POST", body }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    let res;
    try {
      res = await fetch(path, opts);
    } catch (e) {
      throw new Error("Keine Verbindung zum Labeldruck-Server.");
    }
    let data = null;
    try { data = await res.json(); } catch (_) { /* ignorieren */ }
    if (!res.ok || !data || data.ok === false) {
      throw new Error((data && data.error) || `Serverfehler (${res.status})`);
    }
    return data;
  }

  let toastTimer = null;
  function toast(kind, title, text, { reprint = false, autohide = 0 } = {}) {
    clearTimeout(toastTimer);
    el.toast.hidden = false;
    el.toast.className = "toast glass " + kind;
    el.toastIcon.textContent = kind === "ok" ? "✓" : "!";
    el.toastTitle.textContent = title;
    el.toastText.textContent = text || "";
    el.toastText.hidden = !text;
    el.reprintBtn.hidden = !reprint;
    el.reprintBtn.textContent = kind === "ok" ? "Nochmal drucken" : "Erneut versuchen";
    // Animation neu starten
    el.toast.style.animation = "none"; void el.toast.offsetWidth; el.toast.style.animation = "";
    if (autohide) toastTimer = setTimeout(hideToast, autohide);
  }
  function hideToast() { clearTimeout(toastTimer); el.toast.hidden = true; }
  el.toastClose.addEventListener("click", hideToast);

  function params() {
    return { id: state.id, page: state.page, rotation: state.rotation, crop: { ...state.crop } };
  }

  // ---------- Druckerstatus ----------
  async function loadPrinterStatus() {
    try {
      const r = await fetch("api/status");
      const s = await r.json();
      el.chip.classList.remove("ok", "err");
      el.chip.title = `${s.printer} @ ${s.host}:${s.port}\n${s.detail || ""}`;
      if (s.reachable === true) {
        el.chip.classList.add("ok");
        el.chipText.textContent = "Labeldrucker bereit";
      } else if (s.reachable === false) {
        el.chip.classList.add("err");
        el.chipText.textContent = "Labeldrucker nicht erreichbar";
      } else {
        el.chipText.textContent = "Labeldrucker";
      }
    } catch (_) {
      el.chipText.textContent = "Status unbekannt";
    }
  }
  el.chip.addEventListener("click", () => {
    el.chip.classList.remove("ok", "err");
    el.chipText.textContent = "Prüfe …";
    loadPrinterStatus();
  });

  // ---------- Upload ----------
  function openJob(data) {
    Object.assign(state, { id: data.id, pages: data.pages, page: 1, rotation: 0, crop: FULL(), pageState: {}, lastPrint: null });
    buildPageStrip();
    el.uploadView.hidden = true;
    el.editView.hidden = false;
    el.actionBar.hidden = false;
    resetPasteZone();
    return loadPage(1).then(() => {
      // Seitenauswahl + Zuschneidebereich ganz ins Bild holen
      const top = (state.pages > 1 ? el.pageStrip : el.stageWrap).getBoundingClientRect().top + window.scrollY - 8;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    });
  }

  async function sendToServer(path, body) {
    hideToast();
    busy(true, "Wird geladen …");
    try {
      const data = await api(path, body);
      busy(false);
      await openJob(data);
    } catch (e) {
      busy(false);
      toast("err", "Datei konnte nicht geladen werden", e.message);
    } finally {
      el.fileInput.value = "";
    }
  }

  function upload(file) {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file, file.name || "zwischenablage");
    return sendToServer("api/upload", fd);
  }
  const uploadUrl = (url) => sendToServer("api/upload_url", { url });

  el.fileInput.addEventListener("change", () => upload(el.fileInput.files[0]));
  ["dragenter", "dragover"].forEach((t) => el.dropZone.addEventListener(t, (e) => {
    e.preventDefault(); el.dropZone.classList.add("over");
  }));
  ["dragleave", "drop"].forEach((t) => el.dropZone.addEventListener(t, (e) => {
    e.preventDefault(); el.dropZone.classList.remove("over");
  }));
  el.dropZone.addEventListener("drop", (e) => upload(e.dataTransfer.files[0]));

  // Geteilt per iOS-Kurzbefehl: Seite wird mit ?job=<id> geöffnet
  (async () => {
    const q = new URLSearchParams(location.search);
    const job = q.get("job"), shareError = q.get("error");
    if (shareError) {
      history.replaceState(null, "", location.pathname);
      toast("err", "Teilen hat nicht geklappt", shareError);
      return;
    }
    if (!job) return;
    history.replaceState(null, "", location.pathname);
    busy(true, "Wird geladen …");
    try {
      const r = await fetch(`api/job/${encodeURIComponent(job)}`);
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.error || "Label nicht gefunden.");
      busy(false);
      await openJob(data);
    } catch (e) {
      busy(false);
      toast("err", "Geteiltes Label nicht gefunden", e.message);
    }
  })();

  // ---------- Zwischenablage ----------
  const EXT = { "application/pdf": "pdf", "com.adobe.pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "image/heic": "heic", "image/heif": "heif", "image/gif": "gif", "image/webp": "webp", "image/tiff": "tif" };
  const isText = (type) => !type || type.startsWith("text/");
  const asFile = (blob, type) => new File([blob], `zwischenablage.${EXT[type] || "bin"}`, { type: blob.type || type });
  const URL_RE = /^\s*(https?:\/\/\S+)\s*$/i;

  function resetPasteZone() {
    el.pasteZone.hidden = true;
    el.pasteHint.hidden = true;
    el.pasteZone.textContent = "";
  }

  function showPasteZone() {
    el.pasteZone.hidden = false;
    el.pasteHint.hidden = false;
    el.pasteZone.focus();
  }

  // PDF zuerst, dann Bilder, dann sonstige Dateien (Server erkennt den Inhalt selbst)
  const rank = (t) => (/pdf/i.test(t) ? 0 : t.startsWith("image/") ? 1 : isText(t) ? 9 : 2);

  el.pasteBtn.addEventListener("click", async () => {
    // Direkter Zugriff – nur in sicherem Kontext (HTTPS). iOS fragt dabei kurz mit „Einfügen“ nach.
    if (window.isSecureContext && navigator.clipboard && navigator.clipboard.read) {
      try {
        const items = await navigator.clipboard.read();
        const seen = [];
        for (const item of items) {
          seen.push(...item.types);
          const type = [...item.types].sort((a, b) => rank(a) - rank(b))[0];
          if (type && !isText(type)) return upload(asFile(await item.getType(type), type));
        }
        for (const item of items) {
          for (const t of ["text/uri-list", "text/plain"]) {
            if (!item.types.includes(t)) continue;
            const m = (await (await item.getType(t)).text()).match(URL_RE);
            if (m) return uploadUrl(m[1]);
          }
        }
        // Safari gibt PDFs über diesen Weg nicht heraus -> Einfüge-Feld als Ausweg
        showPasteZone();
        toast("err", "Kein Bild in der Zwischenablage gefunden",
          seen.length ? `PDFs bitte über das Feld einfügen oder per „Teilen“ senden. (Typen: ${seen.join(", ")})` : "", { autohide: 8000 });
        return;
      } catch (_) { /* abgelehnt -> Einfüge-Feld */ }
    }
    showPasteZone();
  });

  function fileFromClipboardEvent(dt) {
    const files = [...(dt.files || [])];
    for (const it of dt.items || []) {
      if (it.kind === "file") {
        const f = it.getAsFile();
        if (f) files.push(f.name ? f : asFile(f, it.type));
      }
    }
    files.sort((a, b) => rank(a.type) - rank(b.type));
    return files[0] || null;
  }

  document.addEventListener("paste", (e) => {
    const dt = e.clipboardData;
    if (!dt) return;
    const f = fileFromClipboardEvent(dt);
    if (f) { e.preventDefault(); upload(f); return; }

    const text = dt.getData("text/uri-list") || dt.getData("text/plain") || "";
    const m = text.match(URL_RE);
    if (m) { e.preventDefault(); uploadUrl(m[1]); return; }

    // iOS fügt manche Inhalte (z. B. PDFs) nur als eingebettetes Element ein:
    // Einfügen zulassen und danach aus dem Feld herausholen.
    const types = [...(dt.types || [])].join(", ");
    if (document.activeElement === el.pasteZone) {
      setTimeout(async () => {
        const node = el.pasteZone.querySelector("img[src], object[data], embed[src], attachment");
        const src = node && (node.getAttribute("src") || node.getAttribute("data"));
        el.pasteZone.textContent = "";
        if (src && /^(blob:|data:)/.test(src)) {
          try {
            const blob = await (await fetch(src)).blob();
            return upload(asFile(blob, blob.type));
          } catch (_) { /* weiter unten melden */ }
        }
        toast("err", "Nichts zum Einfügen gefunden",
          `Bitte ein Bild oder PDF kopieren.${types ? ` (Typen: ${types})` : ""}`, { autohide: 8000 });
      }, 50);
      return;
    }
    e.preventDefault();
    toast("err", "Nichts zum Einfügen gefunden",
      `Bitte ein Bild oder PDF kopieren.${types ? ` (Typen: ${types})` : ""}`, { autohide: 8000 });
  });
  // Getippten Text im Einfüge-Feld verwerfen
  el.pasteZone.addEventListener("input", (e) => {
    if (e.inputType === "insertText") el.pasteZone.textContent = "";
  });

  // ---------- Seiten ----------
  function buildPageStrip() {
    el.pageStrip.innerHTML = "";
    el.pageStrip.hidden = state.pages < 2;
    if (state.pages < 2) return;
    for (let i = 1; i <= state.pages; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "page-thumb";
      b.dataset.page = i;
      b.innerHTML = `<img alt="" loading="lazy" src="api/thumb/${state.id}/${i}"><span class="check">✓</span><span>Seite ${i}</span>`;
      b.addEventListener("click", () => i !== state.page && loadPage(i));
      el.pageStrip.appendChild(b);
    }
  }

  function updatePageStrip() {
    for (const b of el.pageStrip.children) {
      const n = parseInt(b.dataset.page, 10);
      b.classList.toggle("active", n === state.page);
      b.classList.toggle("edited", !!(state.pageState[n] && state.pageState[n].edited));
      if (n === state.page) b.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    }
  }

  function saveCurrentPage(edited = true) {
    if (!state.id) return;
    const prev = state.pageState[state.page];
    state.pageState[state.page] = {
      rotation: state.rotation, crop: { ...state.crop }, edited: edited || !!(prev && prev.edited),
    };
  }

  function loadPage(n) {
    if (state.img) saveCurrentPage(false);
    state.page = n;
    const saved = state.pageState[n];
    state.rotation = saved ? saved.rotation : 0;
    state.crop = saved ? { ...saved.crop } : null; // null = nach dem Laden Standard setzen
    updatePageStrip();
    el.stageLoading.hidden = false;
    hideToast();
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        if (state.page !== n) return resolve();
        state.img = img;
        el.stageLoading.hidden = true;
        buildRotated();
        if (!state.crop) state.crop = defaultCrop();
        layout();
        resolve();
      };
      img.onerror = () => {
        el.stageLoading.hidden = true;
        toast("err", "Seite konnte nicht geladen werden", "Bitte die Datei erneut auswählen.");
        resolve();
      };
      img.src = `api/preview/${state.id}/${n}`;
    });
  }

  // ---------- Labelformat-Rahmen ----------
  // Breite/Höhe-Verhältnis des Rahmens in normierten Koordinaten des gedrehten Bildes
  function kRatio() {
    const r = state.rotated;
    return r ? LABEL_RATIO * (r.height / r.width) : LABEL_RATIO;
  }

  // Wie weit der Rahmen über die Seite hinausragen darf (Anteil je Seite).
  // So groß, dass ein Rahmen im Labelformat die ganze Seite umschließen kann.
  function margins() {
    const k = kRatio();
    const h = Math.max(1, 1 / k), w = k * h;
    return { mx: Math.max((w - 1) / 2, 0) + 0.05, my: Math.max((h - 1) / 2, 0) + 0.05 };
  }
  // Angezeigter Rand: nur so viel, wie der Rahmen gerade über die Seite hinausragt (+ etwas Luft)
  function viewMargins() {
    const c = state.crop, pad = 0.04;
    if (!c) return { mx: pad, my: pad };
    const { mx: maxX, my: maxY } = margins();
    const ox = Math.max(0, -c.x, c.x + c.w - 1), oy = Math.max(0, -c.y, c.y + c.h - 1);
    return { mx: Math.min(maxX, ox + pad), my: Math.min(maxY, oy + pad) };
  }

  function bounds() {
    const { mx, my } = margins();
    return { x0: -mx, y0: -my, x1: 1 + mx, y1: 1 + my };
  }

  // Rahmen im Labelformat, der die ganze Seite enthält (Rest wird weiß)
  function coverRatioBox() {
    const k = kRatio();
    const h = Math.max(1, 1 / k), w = k * h;
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  }

  function defaultCrop() { return state.lock ? coverRatioBox() : FULL(); }

  // Rahmen auf Labelformat bringen, sodass der alte Rahmen hineinpasst (Mitte bleibt)
  function toRatio(c) {
    const k = kRatio(), b = bounds();
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
    let h = Math.max(c.h, c.w / k), w = k * h;
    const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
    if (w > bw) { w = bw; h = w / k; }
    if (h > bh) { h = bh; w = k * h; }
    return { x: clamp(cx - w / 2, b.x0, b.x1 - w), y: clamp(cy - h / 2, b.y0, b.y1 - h), w, h };
  }

  function setLock(on) {
    state.lock = on;
    segButtons.forEach((b) => {
      const active = (b.dataset.lock === "1") === on;
      b.classList.toggle("active", active);
      b.setAttribute("aria-checked", String(active));
    });
    el.crop.classList.toggle("locked", on);
    el.modeHint.textContent = on
      ? "Rahmen = Druckformat. Verschieben mit einem Finger, größer/kleiner an Ecken, Kanten oder mit zwei Fingern – auch über den Seitenrand hinaus (wird weiß)."
      : "Freier Rahmen – wird mit weißem Rand ins Druckformat eingepasst. Größer/kleiner an Ecken, Kanten oder mit zwei Fingern.";
    if (on && state.rotated) { state.crop = toRatio(state.crop); layout(); }
  }
  segButtons.forEach((b) => b.addEventListener("click", () => { setLock(b.dataset.lock === "1"); saveCurrentPage(); }));

  // ---------- Drehen ----------
  function buildRotated() {
    const img = state.img;
    if (!img) return;
    const r = state.rotation;
    const swap = r === 90 || r === 270;
    const c = document.createElement("canvas");
    c.width = swap ? img.naturalHeight : img.naturalWidth;
    c.height = swap ? img.naturalWidth : img.naturalHeight;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((r * Math.PI) / 180);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    state.rotated = c;
    layout();
  }

  function rotate(dir) {
    if (!state.rotated) return;
    const c = state.crop;
    state.crop = dir > 0
      ? { x: 1 - (c.y + c.h), y: c.x, w: c.h, h: c.w }
      : { x: c.y, y: 1 - (c.x + c.w), w: c.h, h: c.w };
    state.rotation = (state.rotation + (dir > 0 ? 90 : 270)) % 360;
    hideToast();
    buildRotated();
    if (state.lock) state.crop = toRatio(state.crop);
    layout();
    saveCurrentPage();
  }
  el.rotLeft.addEventListener("click", () => rotate(-1));
  el.rotRight.addEventListener("click", () => rotate(1));

  // ---------- Anzeige ----------
  let disp = { w: 0, h: 0, ox: 0, oy: 0 };

  function layout() {
    const src = state.rotated;
    if (!src) return;
    const wrap = el.stageWrap;
    const cs = getComputedStyle(wrap);
    const availW = wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const wide = window.matchMedia("(min-width: 900px)").matches;
    // So hoch wie möglich, aber Kopf, Seitenleiste und schwebende Druckleiste frei lassen
    const chrome = el.pageStrip.hidden ? 190 : 270;
    const availH = Math.max(280, Math.min(window.innerHeight * (wide ? 0.7 : 1), window.innerHeight - chrome)
      - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
    const { mx, my } = viewMargins();
    const s = Math.min(availW / (src.width * (1 + 2 * mx)), availH / (src.height * (1 + 2 * my)));
    disp = { w: Math.round(src.width * s), h: Math.round(src.height * s) };
    disp.ox = Math.round(src.width * s * mx);
    disp.oy = Math.round(src.height * s * my);
    el.stage.style.width = disp.w + 2 * disp.ox + "px";
    el.stage.style.height = disp.h + 2 * disp.oy + "px";
    el.canvas.style.left = disp.ox + "px";
    el.canvas.style.top = disp.oy + "px";
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cv = el.canvas;
    cv.style.width = disp.w + "px";
    cv.style.height = disp.h + "px";
    cv.width = Math.round(disp.w * dpr);
    cv.height = Math.round(disp.h * dpr);
    const ctx = cv.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, cv.width, cv.height);
    if (state.crop) renderCrop();
  }

  function renderCrop() {
    const c = state.crop;
    if (!c) return;
    Object.assign(el.crop.style, {
      left: disp.ox + c.x * disp.w + "px",
      top: disp.oy + c.y * disp.h + "px",
      width: c.w * disp.w + "px",
      height: c.h * disp.h + "px",
    });
  }

  window.addEventListener("resize", () => requestAnimationFrame(layout));
  window.addEventListener("orientationchange", () => setTimeout(layout, 250));

  // ---------- Zuschneide-Rahmen (Pointer Events: Finger, Stift, Maus) ----------
  // Ein Finger: verschieben, an Ecken/Kanten größer und kleiner ziehen, außerhalb neu aufziehen.
  // Zwei Finger: Rahmen auseinander-/zusammenziehen (größer/kleiner) und gleichzeitig verschieben.
  let drag = null;
  const pointers = new Map();     // pointerId -> {x, y} in Bildschirm-Pixeln

  function pointFromEvent(e) {
    const r = el.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }
  const toNorm = (pt) => {
    const r = el.canvas.getBoundingClientRect();
    return { x: (pt.x - r.left) / r.width, y: (pt.y - r.top) / r.height };
  };

  function pinchInfo() {
    const [p1, p2] = [...pointers.values()];
    return { dist: Math.hypot(p2.x - p1.x, p2.y - p1.y), mid: toNorm({ x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }) };
  }

  function startPinch(orig) {
    const info = pinchInfo();
    drag = { mode: "pinch", startDist: Math.max(info.dist, 1), startMid: info.mid, orig };
  }

  function onDown(e) {
    if (!state.rotated || !state.crop || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { el.stage.setPointerCapture(e.pointerId); } catch (_) { /* ignorieren */ }

    if (pointers.size === 2) {
      // Zweiter Finger: in Zwei-Finger-Zoom wechseln (vom Rahmen vor dem ersten Finger aus)
      startPinch(drag && drag.orig ? drag.orig : { ...state.crop });
      return;
    }
    if (pointers.size > 2 || drag) return;

    const p = pointFromEvent(e);
    let mode = e.target.dataset && e.target.dataset.mode;
    if (!mode) mode = el.crop.contains(e.target) ? "move" : "new";
    const o = { ...state.crop };
    drag = { id: e.pointerId, mode, start: p, orig: o };
    if (mode === "new") {
      const b = bounds();
      drag.anchor = { x: clamp(p.x, b.x0, b.x1), y: clamp(p.y, b.y0, b.y1) };
    } else if (mode.length === 2) {
      // Ecke: gegenüberliegende Ecke bleibt fest
      drag.anchor = { x: mode.includes("w") ? o.x + o.w : o.x, y: mode.includes("n") ? o.y + o.h : o.y };
    }
  }

  // Rahmen im Labelformat von einem festen Ankerpunkt aus aufziehen
  function ratioFromAnchor(a, p, dirX, dirY, b) {
    const k = kRatio();
    const wc = Math.abs(p.x - a.x), hc = Math.abs(p.y - a.y);
    const maxW = dirX > 0 ? b.x1 - a.x : a.x - b.x0;
    const maxH = dirY > 0 ? b.y1 - a.y : a.y - b.y0;
    let h = Math.max(hc, wc / k);
    h = Math.min(h, maxH, maxW / k);
    const w = k * h;
    return { x: dirX > 0 ? a.x : a.x - w, y: dirY > 0 ? a.y : a.y - h, w, h };
  }

  // Rahmen um seinen Mittelpunkt skalieren (Seitenverhältnis bleibt), in den Grenzen halten
  function scaledBox(o, factor, center, b) {
    const maxF = Math.min((b.x1 - b.x0) / o.w, (b.y1 - b.y0) / o.h);
    const minF = MIN_SIZE / Math.min(o.w, o.h);
    const f = clamp(factor, Math.min(minF, 1), maxF);
    const w = o.w * f, h = o.h * f;
    return { x: clamp(center.x - w / 2, b.x0, b.x1 - w), y: clamp(center.y - h / 2, b.y0, b.y1 - h), w, h };
  }

  function onMove(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!drag) return;
    e.preventDefault();
    const b = bounds();
    const o = drag.orig, m = drag.mode;

    if (m === "pinch") {
      if (pointers.size < 2) return;
      const info = pinchInfo();
      const center = {
        x: o.x + o.w / 2 + (info.mid.x - drag.startMid.x),
        y: o.y + o.h / 2 + (info.mid.y - drag.startMid.y),
      };
      state.crop = scaledBox(o, info.dist / drag.startDist, center, b);
      renderCrop();
      return;
    }
    if (e.pointerId !== drag.id) return;

    const p = pointFromEvent(e);
    const q = { x: clamp(p.x, b.x0, b.x1), y: clamp(p.y, b.y0, b.y1) };
    const dx = p.x - drag.start.x, dy = p.y - drag.start.y;

    if (m === "move") {
      state.crop = { x: clamp(o.x + dx, b.x0, b.x1 - o.w), y: clamp(o.y + dy, b.y0, b.y1 - o.h), w: o.w, h: o.h };
    } else if (state.lock && (m === "new" || m.length === 2)) {
      const a = drag.anchor;
      const dirX = m === "new" ? (q.x >= a.x ? 1 : -1) : (m.includes("e") ? 1 : -1);
      const dirY = m === "new" ? (q.y >= a.y ? 1 : -1) : (m.includes("s") ? 1 : -1);
      const box = ratioFromAnchor(a, q, dirX, dirY, b);
      if (m === "new" || box.h >= MIN_SIZE) state.crop = box;
    } else if (state.lock) {
      // Kante im Labelformat: Größe ändert sich proportional, gegenüberliegende Kante bleibt fest
      const k = kRatio();
      let h;
      if (m === "n") h = o.h - dy;
      else if (m === "s") h = o.h + dy;
      else if (m === "w") h = (o.w - dx) / k;
      else h = (o.w + dx) / k;
      const f = Math.max(h, MIN_SIZE) / o.h;
      const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
      const center = {
        x: m === "w" ? o.x + o.w - (o.w * f) / 2 : m === "e" ? o.x + (o.w * f) / 2 : cx,
        y: m === "n" ? o.y + o.h - (o.h * f) / 2 : m === "s" ? o.y + (o.h * f) / 2 : cy,
      };
      state.crop = scaledBox(o, f, center, b);
    } else if (m === "new") {
      const a = drag.anchor;
      state.crop = { x: Math.min(a.x, q.x), y: Math.min(a.y, q.y), w: Math.abs(q.x - a.x), h: Math.abs(q.y - a.y) };
    } else {
      let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
      if (m.includes("w")) x0 = clamp(o.x + dx, b.x0, x1 - MIN_SIZE);
      if (m.includes("e")) x1 = clamp(o.x + o.w + dx, x0 + MIN_SIZE, b.x1);
      if (m.includes("n")) y0 = clamp(o.y + dy, b.y0, y1 - MIN_SIZE);
      if (m.includes("s")) y1 = clamp(o.y + o.h + dy, y0 + MIN_SIZE, b.y1);
      state.crop = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    renderCrop();
  }

  function onUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!drag) return;
    if (drag.mode === "pinch") {
      // Erst wenn alle Finger weg sind, ist die Geste vorbei
      if (pointers.size > 0) return;
    } else {
      if (e.pointerId !== drag.id) return;
      if (drag.mode === "new" && (state.crop.w < MIN_SIZE || state.crop.h < MIN_SIZE)) {
        state.crop = drag.orig; // nur angetippt -> alten Rahmen behalten
        renderCrop();
      }
    }
    drag = null;
    hideToast();
    layout();          // Ansicht an den neuen Rahmen anpassen (Rand nur so groß wie nötig)
    saveCurrentPage();
    updatePageStrip();
  }

  el.stage.addEventListener("pointerdown", onDown);
  el.stage.addEventListener("pointermove", onMove);
  el.stage.addEventListener("pointerup", onUp);
  el.stage.addEventListener("pointercancel", onUp);
  // iOS: Scrollen/Zoomen der Seite während des Ziehens verhindern
  el.stageWrap.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
  ["gesturestart", "gesturechange"].forEach((t) => el.stageWrap.addEventListener(t, (e) => e.preventDefault()));
  // Auch ein Ziehen im dunklen Rand um das Bild startet einen neuen Rahmen / Zwei-Finger-Geste
  el.stageWrap.addEventListener("pointerdown", (e) => { if (e.target === el.stageWrap) onDown(e); });

  // ---------- Zuschneiden ----------
  el.resetCrop.addEventListener("click", () => {
    state.crop = defaultCrop();
    hideToast();
    layout();
    saveCurrentPage();
  });

  el.autoCrop.addEventListener("click", async () => {
    busy(true, "Weißer Rand wird entfernt …");
    try {
      const data = await api("api/autocrop", { id: state.id, page: state.page, rotation: state.rotation });
      hideToast();
      state.crop = state.lock ? toRatio(data.crop) : data.crop;
      const r = state.rotated;
      if (r && data.crop.w * r.width > data.crop.h * r.height * 1.15) {
        toast("err", "Tipp: Label liegt quer", "Einmal drehen, dann wird es größer gedruckt.", { autohide: 6000 });
      }
      layout();
      saveCurrentPage();
      updatePageStrip();
    } catch (e) {
      toast("err", "Automatisch zuschneiden nicht möglich", e.message);
    } finally {
      busy(false);
    }
  });

  // ---------- Drucken ----------
  async function doPrint(p) {
    el.printBtn.disabled = true;
    el.reprintBtn.disabled = true;
    busy(true, "Wird gedruckt …");
    try {
      await api("api/print", p);
      state.lastPrint = p;
      toast("ok", "Gedruckt", "Das Label kommt gleich aus dem Labeldrucker.", { reprint: true });
      if (navigator.vibrate) navigator.vibrate(60);
    } catch (e) {
      state.lastPrint = p;
      toast("err", "Druck fehlgeschlagen", e.message, { reprint: true });
    } finally {
      busy(false);
      el.printBtn.disabled = false;
      el.reprintBtn.disabled = false;
    }
  }

  // Vor dem Drucken: Vollbild-Vorschau mit genau dem Bild, das gedruckt wird
  let sheetParams = null, sheetUrl = null;

  async function showPrintPreview() {
    const p = params();
    el.printBtn.disabled = true;
    busy(true, "Vorschau wird erstellt …");
    try {
      const res = await fetch("api/render", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p),
      });
      if (!res.ok) {
        let msg = `Serverfehler (${res.status})`;
        try { msg = (await res.json()).error || msg; } catch (_) { /* ignorieren */ }
        throw new Error(msg);
      }
      const mode = res.headers.get("X-Label-Mode");
      if (sheetUrl) URL.revokeObjectURL(sheetUrl);
      sheetUrl = URL.createObjectURL(await res.blob());
      await new Promise((resolve) => { el.sheetImg.onload = resolve; el.sheetImg.onerror = resolve; el.sheetImg.src = sheetUrl; });
      el.sheetInfo.textContent = mode === "pdf"
        ? `${LABEL_W} × ${LABEL_H} mm · Kompatibilitätsmodus (PDF)`
        : `${LABEL_W} × ${LABEL_H} mm · 832 × 1680 Punkte · Schwarzweiß`;
      sheetParams = p;
      hideToast();
      el.sheetBody.classList.remove("zoom");
      el.sheet.hidden = false;
      document.body.classList.add("sheet-open");
      el.sheetPrint.focus({ preventScroll: true });
    } catch (e) {
      toast("err", "Vorschau nicht möglich", e.message);
    } finally {
      busy(false);
      el.printBtn.disabled = false;
    }
  }

  function closeSheet() {
    el.sheet.hidden = true;
    document.body.classList.remove("sheet-open");
  }

  el.printBtn.addEventListener("click", showPrintPreview);
  el.sheetCancel.addEventListener("click", closeSheet);
  el.sheetPrint.addEventListener("click", () => { closeSheet(); doPrint(sheetParams || params()); });
  // Antippen: zwischen „ganz sehen“ und „Originalgröße (Barcodes prüfen)“ wechseln
  el.sheetImg.addEventListener("click", (e) => {
    const body = el.sheetBody;
    const zoomIn = !body.classList.contains("zoom");
    const r = el.sheetImg.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    body.classList.toggle("zoom", zoomIn);
    if (zoomIn) {
      body.scrollLeft = fx * body.scrollWidth - body.clientWidth / 2;
      body.scrollTop = fy * body.scrollHeight - body.clientHeight / 2;
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !el.sheet.hidden) closeSheet(); });
  el.reprintBtn.addEventListener("click", () => doPrint(state.lastPrint || params()));

  el.pdfBtn.addEventListener("click", async () => {
    // Fenster sofort öffnen (iOS blockiert sonst Pop-ups nach await)
    const standalone = window.navigator.standalone || window.matchMedia("(display-mode: standalone)").matches;
    const win = standalone ? null : window.open("", "_blank");
    busy(true, "PDF wird erstellt …");
    try {
      const res = await fetch("api/pdf", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params()),
      });
      if (!res.ok) {
        let msg = `Serverfehler (${res.status})`;
        try { msg = (await res.json()).error || msg; } catch (_) { /* ignorieren */ }
        throw new Error(msg);
      }
      const url = URL.createObjectURL(await res.blob());
      if (win) {
        win.location.href = url;
      } else {
        const a = document.createElement("a");
        a.href = url; a.download = "label-104x210.pdf";
        document.body.appendChild(a); a.click(); a.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      if (win) win.close();
      toast("err", "PDF konnte nicht erstellt werden", e.message);
    } finally {
      busy(false);
    }
  });

  el.newBtn.addEventListener("click", () => {
    Object.assign(state, { id: null, img: null, rotated: null, crop: null, lastPrint: null, rotation: 0, pageState: {} });
    hideToast();
    el.editView.hidden = true;
    el.actionBar.hidden = true;
    el.uploadView.hidden = false;
    window.scrollTo(0, 0);
  });

  // URL für den Kurzbefehl: immer der direkte Port 8099 (nicht über Ingress)
  const shareUrl = (location.port === "8099" ? location.origin : `http://${location.hostname}:8099`) + "/api/upload";
  $("shareUrl").textContent = shareUrl;
  $("copyShareUrl").addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText(shareUrl); e.target.textContent = "Kopiert ✓"; }
    catch (_) {
      const r = document.createRange(); r.selectNodeContents($("shareUrl"));
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      document.execCommand("copy"); e.target.textContent = "Kopiert ✓";
    }
  });

  setLock(true);
  loadPrinterStatus();
})();
