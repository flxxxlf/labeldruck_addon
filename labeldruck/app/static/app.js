/* Labeldruck – Oberfläche (ohne Abhängigkeiten) */
(() => {
  "use strict";

  const LABEL_W = 104, LABEL_H = 210;
  const MIN_SIZE = 0.03; // kleinste Rahmengröße (Anteil)

  const $ = (id) => document.getElementById(id);
  const el = {
    uploadView: $("uploadView"), editView: $("editView"), dropZone: $("dropZone"), fileInput: $("fileInput"),
    fileName: $("fileName"), pageNav: $("pageNav"), pageSelect: $("pageSelect"), prevPage: $("prevPage"),
    nextPage: $("nextPage"), stageWrap: $("stageWrap"), stage: $("stage"), canvas: $("imageCanvas"),
    crop: $("cropBox"), stageLoading: $("stageLoading"), rotLeft: $("rotLeft"), rotRight: $("rotRight"),
    autoCrop: $("autoCrop"), resetCrop: $("resetCrop"), result: $("resultCanvas"), orientHint: $("orientHint"),
    printBtn: $("printBtn"), reprintBtn: $("reprintBtn"), pdfBtn: $("pdfBtn"), newBtn: $("newBtn"),
    statusBox: $("statusBox"), statusIcon: $("statusIcon"), statusTitle: $("statusTitle"), statusText: $("statusText"),
    busy: $("busy"), busyText: $("busyText"), chip: $("printerChip"), chipText: $("printerText"),
  };

  const state = {
    id: null, pages: 1, page: 1, name: "",
    rotation: 0,
    crop: { x: 0, y: 0, w: 1, h: 1 },   // normiert auf das gedrehte Bild
    img: null,                           // Vorschau der aktuellen Seite (ungedreht)
    rotated: null,                       // Canvas mit gedrehter Vorschau
    lastPrint: null,                     // Parameter des letzten Druckauftrags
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

  function showStatus(kind, title, text) {
    el.statusBox.hidden = false;
    el.statusBox.className = "status " + kind;
    el.statusIcon.textContent = kind === "ok" ? "✓" : "✕";
    el.statusTitle.textContent = title;
    el.statusText.textContent = text || "";
    el.statusBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  function clearStatus() {
    el.statusBox.hidden = true;
    el.reprintBtn.hidden = true;
  }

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
        el.chipText.textContent = `${s.printer} bereit`;
      } else if (s.reachable === false) {
        el.chip.classList.add("err");
        el.chipText.textContent = `${s.printer} nicht erreichbar`;
      } else {
        el.chipText.textContent = s.printer;
      }
    } catch (_) {
      el.chipText.textContent = "Status unbekannt";
    }
  }
  el.chip.addEventListener("click", () => {
    el.chipText.textContent = "Prüfe …";
    loadPrinterStatus();
  });

  // ---------- Upload ----------
  async function upload(file) {
    if (!file) return;
    clearStatus();
    busy(true, "Datei wird hochgeladen …");
    try {
      const fd = new FormData();
      fd.append("file", file, file.name || "label");
      const data = await api("api/upload", fd);
      Object.assign(state, { id: data.id, pages: data.pages, page: 1, name: data.name, rotation: 0, lastPrint: null });
      el.fileName.textContent = data.name;
      el.pageSelect.innerHTML = "";
      for (let i = 1; i <= data.pages; i++) {
        const o = document.createElement("option");
        o.value = i; o.textContent = `Seite ${i} von ${data.pages}`;
        el.pageSelect.appendChild(o);
      }
      el.pageNav.hidden = data.pages < 2;
      el.uploadView.hidden = true;
      el.editView.hidden = false;
      busy(false);
      await loadPage(1);
    } catch (e) {
      busy(false);
      alert("Upload fehlgeschlagen:\n" + e.message);
    } finally {
      el.fileInput.value = "";
    }
  }

  el.fileInput.addEventListener("change", () => upload(el.fileInput.files[0]));
  ["dragenter", "dragover"].forEach((t) => el.dropZone.addEventListener(t, (e) => {
    e.preventDefault(); el.dropZone.classList.add("over");
  }));
  ["dragleave", "drop"].forEach((t) => el.dropZone.addEventListener(t, (e) => {
    e.preventDefault(); el.dropZone.classList.remove("over");
  }));
  el.dropZone.addEventListener("drop", (e) => upload(e.dataTransfer.files[0]));

  // ---------- Seiten ----------
  function loadPage(n) {
    state.page = n;
    state.crop = { x: 0, y: 0, w: 1, h: 1 };
    el.pageSelect.value = String(n);
    el.prevPage.disabled = n <= 1;
    el.nextPage.disabled = n >= state.pages;
    el.stageLoading.hidden = false;
    clearStatus();
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        if (state.page !== n) return resolve();
        state.img = img;
        el.stageLoading.hidden = true;
        buildRotated();
        resolve();
      };
      img.onerror = () => {
        el.stageLoading.hidden = true;
        showStatus("err", "Seite konnte nicht geladen werden", "Bitte die Datei erneut hochladen.");
        resolve();
      };
      img.src = `api/preview/${state.id}/${n}`;
    });
  }
  el.pageSelect.addEventListener("change", () => loadPage(parseInt(el.pageSelect.value, 10)));
  el.prevPage.addEventListener("click", () => state.page > 1 && loadPage(state.page - 1));
  el.nextPage.addEventListener("click", () => state.page < state.pages && loadPage(state.page + 1));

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
    const c = state.crop;
    // Rahmen mitdrehen
    state.crop = dir > 0
      ? { x: 1 - (c.y + c.h), y: c.x, w: c.h, h: c.w }
      : { x: c.y, y: 1 - (c.x + c.w), w: c.h, h: c.w };
    state.rotation = (state.rotation + (dir > 0 ? 90 : 270)) % 360;
    clearStatus();
    buildRotated();
  }
  el.rotLeft.addEventListener("click", () => rotate(-1));
  el.rotRight.addEventListener("click", () => rotate(1));

  // ---------- Anzeige ----------
  let disp = { w: 0, h: 0 };

  function layout() {
    const src = state.rotated;
    if (!src) return;
    const wrap = el.stageWrap;
    const cs = getComputedStyle(wrap);
    const availW = wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const wide = window.matchMedia("(min-width: 900px)").matches;
    const availH = Math.max(260, window.innerHeight * (wide ? 0.72 : 0.6));
    const s = Math.min(availW / src.width, availH / src.height);
    disp = { w: Math.round(src.width * s), h: Math.round(src.height * s) };
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cv = el.canvas;
    cv.style.width = disp.w + "px";
    cv.style.height = disp.h + "px";
    cv.width = Math.round(disp.w * dpr);
    cv.height = Math.round(disp.h * dpr);
    const ctx = cv.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, cv.width, cv.height);
    renderCrop();
  }

  function renderCrop() {
    const c = state.crop;
    Object.assign(el.crop.style, {
      left: c.x * disp.w + "px",
      top: c.y * disp.h + "px",
      width: c.w * disp.w + "px",
      height: c.h * disp.h + "px",
    });
    scheduleResult();
  }

  let resultPending = false;
  function scheduleResult() {
    if (resultPending) return;
    resultPending = true;
    requestAnimationFrame(() => { resultPending = false; renderResult(); });
  }

  function renderResult() {
    const src = state.rotated;
    if (!src) return;
    const cv = el.result;
    const W = 312, H = Math.round(312 * LABEL_H / LABEL_W);
    if (cv.width !== W) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, W, H);
    const c = state.crop;
    const sx = c.x * src.width, sy = c.y * src.height, sw = c.w * src.width, sh = c.h * src.height;
    if (sw < 1 || sh < 1) return;
    const s = Math.min(W / sw, H / sh);
    const dw = sw * s, dh = sh * s;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, sx, sy, sw, sh, (W - dw) / 2, (H - dh) / 2, dw, dh);
    // Hinweis, wenn der Ausschnitt quer liegt
    el.orientHint.hidden = !(sw > sh * 1.15);
  }

  window.addEventListener("resize", () => requestAnimationFrame(layout));
  window.addEventListener("orientationchange", () => setTimeout(layout, 250));

  // ---------- Zuschneide-Rahmen (Pointer Events: Finger, Stift, Maus) ----------
  let drag = null;

  function pointFromEvent(e) {
    const r = el.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }

  function onDown(e) {
    if (!state.rotated || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (drag) return; // nur ein Finger
    e.preventDefault();
    const p = pointFromEvent(e);
    let mode = e.target.dataset && e.target.dataset.mode;
    if (!mode) mode = el.crop.contains(e.target) ? "move" : "new";
    drag = { id: e.pointerId, mode, start: p, orig: { ...state.crop } };
    if (mode === "new") {
      drag.anchor = { x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) };
    }
    try { el.stage.setPointerCapture(e.pointerId); } catch (_) { /* ignorieren */ }
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    const p = pointFromEvent(e);
    const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    const o = drag.orig;
    let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;

    if (drag.mode === "move") {
      const nx = clamp(o.x + dx, 0, 1 - o.w), ny = clamp(o.y + dy, 0, 1 - o.h);
      state.crop = { x: nx, y: ny, w: o.w, h: o.h };
      renderCrop();
      return;
    }
    if (drag.mode === "new") {
      const a = drag.anchor, q = { x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) };
      state.crop = { x: Math.min(a.x, q.x), y: Math.min(a.y, q.y), w: Math.abs(q.x - a.x), h: Math.abs(q.y - a.y) };
      renderCrop();
      return;
    }
    const m = drag.mode;
    if (m.includes("w")) x0 = clamp(o.x + dx, 0, x1 - MIN_SIZE);
    if (m.includes("e")) x1 = clamp(o.x + o.w + dx, x0 + MIN_SIZE, 1);
    if (m.includes("n")) y0 = clamp(o.y + dy, 0, y1 - MIN_SIZE);
    if (m.includes("s")) y1 = clamp(o.y + o.h + dy, y0 + MIN_SIZE, 1);
    state.crop = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    renderCrop();
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.mode === "new" && (state.crop.w < MIN_SIZE || state.crop.h < MIN_SIZE)) {
      state.crop = drag.orig; // nur angetippt -> alten Rahmen behalten
      renderCrop();
    }
    drag = null;
    clearStatus();
  }

  el.stage.addEventListener("pointerdown", onDown);
  el.stage.addEventListener("pointermove", onMove);
  el.stage.addEventListener("pointerup", onUp);
  el.stage.addEventListener("pointercancel", onUp);
  // iOS: Scrollen/Zoomen während des Ziehens verhindern
  el.stage.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
  // Auch ein Ziehen im dunklen Rand um das Bild startet einen neuen Rahmen
  el.stageWrap.addEventListener("pointerdown", (e) => { if (e.target === el.stageWrap) onDown(e); });

  // ---------- Zuschneiden ----------
  el.resetCrop.addEventListener("click", () => {
    state.crop = { x: 0, y: 0, w: 1, h: 1 };
    clearStatus();
    renderCrop();
  });

  el.autoCrop.addEventListener("click", async () => {
    busy(true, "Weißer Rand wird entfernt …");
    try {
      const data = await api("api/autocrop", { id: state.id, page: state.page, rotation: state.rotation });
      state.crop = data.crop;
      clearStatus();
      renderCrop();
    } catch (e) {
      showStatus("err", "Automatisches Zuschneiden nicht möglich", e.message);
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
      const data = await api("api/print", p);
      state.lastPrint = p;
      showStatus("ok", "Gedruckt!", data.job
        ? `Auftrag ${data.job} wurde an den Drucker gesendet.`
        : "Der Auftrag wurde an den Drucker gesendet.");
      if (navigator.vibrate) navigator.vibrate(60);
    } catch (e) {
      state.lastPrint = p;
      showStatus("err", "Druck fehlgeschlagen", e.message);
    } finally {
      busy(false);
      el.printBtn.disabled = false;
      el.reprintBtn.disabled = false;
      el.reprintBtn.hidden = !state.lastPrint;
    }
  }

  el.printBtn.addEventListener("click", () => doPrint(params()));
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
      showStatus("err", "PDF konnte nicht erstellt werden", e.message);
    } finally {
      busy(false);
    }
  });

  el.newBtn.addEventListener("click", () => {
    Object.assign(state, { id: null, img: null, rotated: null, lastPrint: null, rotation: 0 });
    clearStatus();
    el.editView.hidden = true;
    el.uploadView.hidden = false;
    window.scrollTo(0, 0);
  });

  loadPrinterStatus();
})();
