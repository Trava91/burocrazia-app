// ui.js — render delle liste, tab, gesture swipe, form aggiungi/modifica, toast.
// Tutta la manipolazione DOM vive qui; la logica dati sta in store/model.

import { CATEGORIE, RICORRENZA_MESI, PRIORITA_EMOJI, fmtGiorni, parseISODate } from "./model.js";

const $ = (sel) => document.querySelector(sel);

// Scheda "Invia" (link al bot per mandare vocali e foto): spenta il 02/11/2026,
// Nicolò non la usava. Pannello, link e impostazione del bot restano nel codice:
// per rimetterla basta true.
export const TAB_INVIA = false;

// Data leggibile in italiano: "domenica 12 luglio 2026". null → testo neutro.
function fmtDataEstesa(iso) {
  const p = parseISODate(iso);
  if (!p) return "Data da definire";
  const d = new Date(p.y, p.m - 1, p.d);
  return d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

// Voci della spesa barrate: ricordate su questo telefono, anche chiudendo l'app.
const SPUNTATE = "buro.spesaSpuntate";
function leggiSpuntate() {
  try { return new Set(JSON.parse(localStorage.getItem(SPUNTATE)) || []); } catch { return new Set(); }
}

// Sotto-scheda della Spesa (lista o carte): ricordata su questo telefono, così alla
// cassa si riapre sulle carte.
const SPESA_VISTA = "buro.spesaVista";
function leggiSpesaVista() {
  try { return localStorage.getItem(SPESA_VISTA) === "carte" ? "carte" : "lista"; } catch { return "lista"; }
}

// --- toast (anche standalone, usato da main.js) -----------------------------
// opts: { actionLabel, onAction, duration }
let toastTimer = null;
export function showToast(msg, type = "", opts = {}) {
  const t = $("#toast");
  clearTimeout(toastTimer);
  t.innerHTML = "";
  const span = document.createElement("span");
  span.textContent = msg;
  t.appendChild(span);
  if (opts.actionLabel) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-action";
    btn.textContent = opts.actionLabel;
    btn.addEventListener("click", () => {
      t.hidden = true;
      clearTimeout(toastTimer);
      opts.onAction?.();
    });
    t.appendChild(btn);
  }
  t.className = "toast" + (type ? " " + type : "");
  t.hidden = false;
  toastTimer = setTimeout(() => { t.hidden = true; }, opts.duration || 3200);
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export class UI {
  constructor(store) {
    this.store = store;
    this.tab = "calendario"; // l'app si apre sul calendario
    this.includeTutte = false;
    this.openRow = null; // riga con lo swipe aperto (per chiuderla)
    this.cal = null;     // CalendarUI, collegata da main.js
    this.conti = null;   // ContiUI, collegata da main.js
    this.carte = null;   // CarteUI, collegata da main.js
    this.sheetKind = null; // "form" | "giorno" | null (sheet chiuso)
    this.spuntate = leggiSpuntate(); // id delle voci spesa barrate
    this.spesaVista = leggiSpesaVista(); // "lista" | "carte"
  }

  init() {
    // Tab
    document.querySelectorAll(".tab").forEach((btn) =>
      btn.addEventListener("click", () => this.switchTab(btn.dataset.tab)));

    // Toggle "tutte"
    $("#toggle-tutte").addEventListener("change", (e) => {
      this.includeTutte = e.target.checked;
      this.renderScadenze();
    });

    // FAB → nuovo (dipende dal tab)
    $("#fab").addEventListener("click", () => {
      if (this.tab === "calendario") this.cal?.apriFormAppuntamento(null, this.cal.selected);
      else if (this.tab === "scadenze") this.openScadenzaForm();
      else if (this.tab === "appunti") this.openAppuntoForm();
      else if (this.tab === "spesa" && this.spesaVista === "carte") this.carte?.apriForm();
      else if (this.tab === "spesa") this.openSpesaForm();
      else if (this.tab === "conti") this.conti?.apriForm();
    });

    // Sotto-schede della Spesa: LISTA · CARTE
    document.querySelectorAll(".spesa-subtabs button").forEach((b) =>
      b.addEventListener("click", () => this.setSpesaVista(b.dataset.view)));
    this.setSpesaVista(this.spesaVista);

    // Sheet
    $("#sheet-close").addEventListener("click", () => this.closeSheet());
    $("#sheet-backdrop").addEventListener("click", () => this.closeSheet());

    // Tab Invia: deep-link bot
    this.refreshInviaLinks();

    this.applicaProfilo();
    this.switchTab(this.tab);
    this.renderAll();
  }

  // --- esecuzione operazioni con gestione errori ---------------------------
  async run(promise) {
    try {
      await promise;
    } catch (e) {
      showToast(e?.message || "Operazione non riuscita, riprova.", "err");
    }
  }

  // --- tab -----------------------------------------------------------------
  // Schede del profilo: Valentina ha calendario, spesa e conti.
  tabsConsentite() {
    return this.store.profilo === "valentina"
      ? ["calendario", "spesa", "conti"]
      : ["calendario", "scadenze", "appunti", "spesa", "conti", ...(TAB_INVIA ? ["invia"] : [])];
  }

  applicaProfilo() {
    const ok = this.tabsConsentite();
    document.querySelectorAll(".tab").forEach((b) => { b.hidden = !ok.includes(b.dataset.tab); });
    if (!ok.includes(this.tab)) this.tab = "calendario";
  }

  switchTab(tab) {
    if (!this.tabsConsentite().includes(tab)) tab = "calendario";
    this.tab = tab;
    document.querySelectorAll(".tab").forEach((b) =>
      b.classList.toggle("active", b.dataset.tab === tab));
    for (const name of ["calendario", "scadenze", "appunti", "spesa", "conti", "invia"]) {
      $(`#panel-${name}`).hidden = name !== tab;
    }
    $("#fab").hidden = tab === "invia";
    const titoli = { calendario: "Calendario", scadenze: "Scadenze", appunti: "Appunti", spesa: "Spesa", conti: "Conti", invia: "Invia" };
    $("#header-title").textContent = titoli[tab] || "Burocrazia";
    this.closeOpenRow();
  }

  setSpesaVista(vista) {
    this.spesaVista = vista === "carte" ? "carte" : "lista";
    try { localStorage.setItem(SPESA_VISTA, this.spesaVista); } catch { /* best-effort */ }
    document.querySelectorAll(".spesa-subtabs button").forEach((b) =>
      b.classList.toggle("active", b.dataset.view === this.spesaVista));
    $("#spesa-lista").hidden = this.spesaVista !== "lista";
    $("#carte-body").hidden = this.spesaVista !== "carte";
    this.closeOpenRow();
  }

  // --- render --------------------------------------------------------------
  renderAll() {
    this.renderScadenze();
    this.renderAppunti();
    this.renderSpesa();
    this.carte?.render();
    this.cal?.render();
    this.conti?.render();
    this.renderSync();
  }

  renderSync() {
    const s = this.store;
    let txt = "";
    if (s.offline) txt = "offline";
    else if (s.lastSync) {
      const d = new Date(s.lastSync);
      txt = "sync " + d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
    }
    $("#sync-status").textContent = txt;
  }

  renderScadenze() {
    const list = $("#list-scadenze");
    const items = this.store.scadenzeView(this.includeTutte);
    list.innerHTML = "";
    if (!items.length) {
      list.appendChild(this._empty("Nessuna scadenza."));
      return;
    }
    for (const it of items) list.appendChild(this._scadenzaRow(it));
  }

  renderAppunti() {
    const list = $("#list-appunti");
    const items = this.store.appuntiAttivi();
    list.innerHTML = "";
    if (!items.length) {
      list.appendChild(this._empty("Nessun appunto."));
      return;
    }
    for (const a of items) list.appendChild(this._appuntoRow(a));
  }

  renderSpesa() {
    const list = $("#list-spesa");
    const items = this.store.spesaDaComprare();
    // voci sparite (qui, dall'altro telefono, da Telegram): dimenticale, o una riscritta nascerebbe già barrata
    if (this.store.data.spesa) {
      const vive = new Set(items.map((v) => v.id));
      for (const id of this.spuntate) if (!vive.has(id)) this.spuntate.delete(id);
      this._salvaSpuntate();
    }
    list.innerHTML = "";
    if (!items.length) {
      list.appendChild(this._empty("Lista vuota."));
      return;
    }
    for (const v of items) list.appendChild(this._spesaRow(v));
  }

  _empty(text) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = text;
    return li;
  }

  // --- righe ---------------------------------------------------------------
  _scadenzaRow(it) {
    const prio = PRIORITA_EMOJI[it.priorita] || "";
    const ric = it.ricorrenza ? ` · ${it.ricorrenza}` : "";
    const urgent = it._giorni !== null && it._giorni <= 0;
    const content = `
      <span class="prio">${prio}</span>
      <div class="row-text" data-expand>
        <div class="row-title">${esc(it.titolo)}</div>
        <div class="row-sub${urgent ? " urgent" : ""}">${esc(fmtGiorni(it._giorni))} · ${esc(CATEGORIE[it.categoria] || it.categoria)}${esc(ric)}</div>
        <div class="row-date">📅 ${esc(fmtDataEstesa(it.scadenza))}</div>
      </div>`;
    const row = this._buildRow({
      id: it.id,
      content,
      primary: { cls: "act-done", label: "✓", run: () => this.run(this.store.completaScadenza(it.id)) },
      secondary: [
        { cls: "act-edit", label: "✏️", run: () => this.openScadenzaForm(it) },
        { cls: "act-del", label: "🗑️", run: () => this.run(this.store.eliminaScadenza(it.id)) },
      ],
    });
    // tap sul testo = espandi/contrai (titolo intero + data di scadenza)
    row.querySelector("[data-expand]")?.addEventListener("click", (e) => {
      e.currentTarget.classList.toggle("expanded");
    });
    return row;
  }

  _appuntoRow(a) {
    const content = `
      <div class="row-text">
        <div class="row-title" data-expand>${esc(a.testo)}</div>
      </div>`;
    const row = this._buildRow({
      id: a.id,
      content,
      primary: { cls: "act-done", label: "✓", run: () => this.run(this.store.eliminaAppunto(a.id)) },
      secondary: [
        { cls: "act-edit", label: "✏️", run: () => this.openAppuntoForm(a) },
      ],
    });
    // tap sul testo = espandi/contrai
    row.querySelector("[data-expand]")?.addEventListener("click", (e) => {
      e.currentTarget.classList.toggle("expanded");
    });
    return row;
  }

  _salvaSpuntate() {
    try { localStorage.setItem(SPUNTATE, JSON.stringify([...this.spuntate])); } catch { /* best-effort */ }
  }

  /** Tocco su una voce: la barra, o le toglie la barra. Da sola non si cancella mai. */
  _spunta(id) {
    if (!this.spuntate.delete(id)) this.spuntate.add(id);
    this._salvaSpuntate();
    this.renderSpesa();
  }

  _spesaRow(v) {
    const spuntata = this.spuntate.has(v.id);
    const content = `
      <span class="chk" role="checkbox" aria-checked="${spuntata}"></span>
      <div class="row-text"><div class="row-title">${esc(v.testo)}</div></div>`;
    const row = this._buildRow({
      id: v.id,
      content,
      primary: null,
      // l'unico modo di cancellare una voce: barrarla, poi swipe da destra a sinistra
      elimina: spuntata ? () => this.run(this.store.comprata(v.id)) : null,
    });
    row.classList.toggle("spuntata", spuntata);
    // tocco ovunque sulla voce (non uno swipe) = barra / togli la barra
    // (pointerup e non click: lo swipe cattura il dito sulla riga e il click può non arrivare)
    const fg = row.querySelector(".row-fg");
    let inizio = null;
    fg.addEventListener("pointerdown", (e) => { inizio = { x: e.clientX, y: e.clientY }; });
    fg.addEventListener("pointerup", (e) => {
      if (inizio && Math.abs(e.clientX - inizio.x) < 10 && Math.abs(e.clientY - inizio.y) < 10) this._spunta(v.id);
    });
    return row;
  }

  // Costruisce una <li> con swipe: destra → primary (azione diretta),
  // sinistra → rivela i secondary (tap esplicito).
  // elimina = funzione: lo swipe a sinistra oltre la soglia la esegue, senza pulsanti.
  _buildRow({ id, content, primary, secondary = [], elimina = null }) {
    const li = document.createElement("li");
    li.className = "row";
    li.dataset.id = id;

    const left = document.createElement("div");
    left.className = "row-actions row-actions-left";
    if (primary) {
      const b = document.createElement("button");
      b.className = "act " + primary.cls;
      b.textContent = primary.label;
      b.addEventListener("click", () => primary.run());
      left.appendChild(b);
    }

    const right = document.createElement("div");
    right.className = "row-actions row-actions-right";
    for (const a of secondary) {
      const b = document.createElement("button");
      b.className = "act " + a.cls;
      b.textContent = a.label;
      b.addEventListener("click", () => { this.closeOpenRow(); a.run(); });
      right.appendChild(b);
    }
    if (elimina) { // solo un segnale sotto la riga: si cancella con lo swipe, non toccandolo
      const cestino = document.createElement("div");
      cestino.className = "act act-del";
      cestino.textContent = "🗑️";
      right.appendChild(cestino);
    }

    const fg = document.createElement("div");
    fg.className = "row-fg animate";
    fg.innerHTML = content;

    li.append(left, right, fg);
    this._wireSwipe(li, fg, { primary, revealWidth: secondary.length * 72, elimina });
    return li;
  }

  // Swipe destra → completa, ma con conferma annullabile (4s) prima di eseguire davvero.
  _confirmComplete(li, fg, primary) {
    let undone = false;
    li.classList.add("removing");
    li.style.maxHeight = li.offsetHeight + "px";
    requestAnimationFrame(() => {
      li.style.maxHeight = "0px";
      li.style.opacity = "0";
    });
    const timer = setTimeout(() => {
      if (!undone) primary.run();
    }, 4000);
    showToast("Completato", "ok", {
      actionLabel: "Annulla",
      duration: 4000,
      onAction: () => {
        undone = true;
        clearTimeout(timer);
        li.style.maxHeight = "";
        li.style.opacity = "";
        li.classList.remove("removing");
        fg.style.transform = "translateX(0)";
      },
    });
  }

  _wireSwipe(li, fg, { primary, revealWidth, elimina }) {
    let startX = 0, startY = 0, startTime = 0, dx = 0, dragging = false, decided = false, horizontal = false;
    const TRIGGER = 88;      // soglia distanza per far scattare la primary (swipe destra)
    const FLICK_V = 0.45;    // px/ms: uno swipe veloce apre i secondary anche su poca distanza

    const setX = (x) => { fg.style.transform = `translateX(${x}px)`; };

    const onDown = (e) => {
      // se un'altra riga è aperta, chiudila al primo tocco
      if (this.openRow && this.openRow !== li) this.closeOpenRow();
      startX = e.clientX; startY = e.clientY; startTime = performance.now();
      dx = 0; dragging = true; decided = false; horizontal = false;
      fg.classList.remove("animate");
      fg.classList.add("dragging");
      fg.setPointerCapture?.(e.pointerId);
    };

    const onMove = (e) => {
      if (!dragging) return;
      const mx = e.clientX - startX;
      const my = e.clientY - startY;
      if (!decided) {
        if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
        decided = true;
        horizontal = Math.abs(mx) > Math.abs(my);
      }
      if (!horizontal) return;
      e.preventDefault();
      // limiti: a sinistra fino a revealWidth, a destra fino a TRIGGER+un po'
      const minX = elimina ? -li.offsetWidth : revealWidth ? -revealWidth - 20 : 0;
      dx = Math.max(minX, Math.min(primary ? TRIGGER + 30 : 0, mx));
      setX(dx);
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      fg.classList.remove("dragging");
      fg.classList.add("animate");
      const dt = Math.max(1, performance.now() - startTime);
      const velocity = dx / dt; // px/ms, negativo = verso sinistra
      if (elimina && dx < -TRIGGER) {
        setX(-li.offsetWidth);          // esce a sinistra, poi si cancella
        setTimeout(elimina, 200);
        return;
      }
      if (primary && dx > TRIGGER) {
        // swipe destra completo → chiede conferma annullabile
        setX(0);
        this._confirmComplete(li, fg, primary);
        return;
      }
      const farEnough = revealWidth && dx < -revealWidth / 2;
      const fastFlick = revealWidth && dx < -28 && velocity < -FLICK_V;
      if (farEnough || fastFlick) {
        setX(-revealWidth);             // resta aperta sui secondary finché non tocchi altrove
        this.openRow = li;
      } else {
        setX(0);                        // torna a posto
        if (this.openRow === li) this.openRow = null;
      }
    };

    fg.addEventListener("pointerdown", onDown);
    fg.addEventListener("pointermove", onMove);
    fg.addEventListener("pointerup", onUp);
    fg.addEventListener("pointercancel", onUp);
    // tap sulla riga aperta → chiudila
    fg.addEventListener("click", () => {
      if (this.openRow === li && dx <= -revealWidth / 2) this.closeOpenRow();
    });
  }

  closeOpenRow() {
    if (!this.openRow) return;
    const fg = this.openRow.querySelector(".row-fg");
    if (fg) { fg.classList.add("animate"); fg.style.transform = "translateX(0)"; }
    this.openRow = null;
  }

  // --- form (sheet) --------------------------------------------------------
  openSheet(title, html, onSubmit) {
    $("#sheet-title").textContent = title;
    const form = $("#sheet-form");
    form.innerHTML = html + `<button type="submit" class="btn-primary">Salva</button>`;
    form.onsubmit = (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries());
      this.closeSheet();
      onSubmit(data);
    };
    this.sheetKind = "form";
    $("#sheet-backdrop").hidden = false;
    $("#sheet").hidden = false;
    setTimeout(() => form.querySelector("input,textarea,select")?.focus(), 60);
  }

  // Sheet senza "Salva" (dettaglio del giorno del calendario): ritorna il
  // contenitore per collegare i pulsanti. keep=true: aggiornamento sul posto
  // (stessa posizione di scorrimento, niente animazione).
  openCustomSheet(title, html, { keep = false } = {}) {
    const sheet = $("#sheet");
    const scroll = keep ? sheet.scrollTop : 0;
    $("#sheet-title").textContent = title;
    const form = $("#sheet-form");
    form.innerHTML = html;
    form.onsubmit = (e) => e.preventDefault();
    this.sheetKind = "giorno";
    $("#sheet-backdrop").hidden = false;
    sheet.hidden = false;
    sheet.classList.toggle("no-anim", keep);
    sheet.scrollTop = scroll;
    return form;
  }

  closeSheet() {
    this.sheetKind = null;
    $("#sheet").hidden = true;
    $("#sheet-backdrop").hidden = true;
  }

  _catOptions(sel) {
    return Object.entries(CATEGORIE).map(([k, v]) =>
      `<option value="${k}"${k === sel ? " selected" : ""}>${esc(v)}</option>`).join("");
  }
  _ricOptions(sel) {
    const opts = [`<option value=""${!sel ? " selected" : ""}>nessuna</option>`];
    for (const k of Object.keys(RICORRENZA_MESI)) {
      opts.push(`<option value="${k}"${k === sel ? " selected" : ""}>${k}</option>`);
    }
    return opts.join("");
  }
  _prioOptions(sel) {
    return Object.keys(PRIORITA_EMOJI).map((k) =>
      `<option value="${k}"${k === sel ? " selected" : ""}>${PRIORITA_EMOJI[k]} ${k}</option>`).join("");
  }
  _oraOptions(sel) {
    let opts = `<option value="">—</option>`;
    for (let h = 0; h < 24; h++) {
      const hh = String(h).padStart(2, "0");
      opts += `<option value="${hh}"${hh === sel ? " selected" : ""}>${hh}</option>`;
    }
    return opts;
  }

  // preset: valori iniziali per una scadenza nuova (es. { scadenza: "2026-10-20" } dal calendario)
  openScadenzaForm(item = null, preset = {}) {
    const edit = Boolean(item);
    const orarioVal = item?.orario_notifica || "";
    const oraSel = orarioVal.split(":")[0] || "";
    const minSel = orarioVal.split(":")[1] === "30" ? "30" : "00";
    const html = `
      <label>Titolo<input name="titolo" type="text" required value="${esc(item?.titolo || "")}"></label>
      <div class="row-2">
        <label>Scadenza<input name="scadenza" type="date" value="${esc(item?.scadenza || preset.scadenza || "")}"></label>
        <div class="field">
          <span class="field-cap">Ora avviso</span>
          <div class="ora-pick">
            <select name="ora_h">${this._oraOptions(oraSel)}</select>
            <div class="seg">
              <input type="radio" id="min00" name="minuti" value="00"${minSel === "00" ? " checked" : ""}>
              <label for="min00">:00</label>
              <input type="radio" id="min30" name="minuti" value="30"${minSel === "30" ? " checked" : ""}>
              <label for="min30">:30</label>
            </div>
          </div>
        </div>
      </div>
      <div class="row-2">
        <label>Categoria<select name="categoria">${this._catOptions(item?.categoria || "personale")}</select></label>
        <label>Priorità<select name="priorita">${this._prioOptions(item?.priorita || "media")}</select></label>
      </div>
      <div class="row-2">
        <label>Ricorrenza<select name="ricorrenza">${this._ricOptions(item?.ricorrenza || "")}</select></label>
        <label>Preavviso (giorni)<input name="preavviso" type="number" min="0" inputmode="numeric" value="${esc(item?.preavviso_giorni ?? 30)}"></label>
      </div>
      <p class="form-hint">L'<b>ora</b> è facoltativa (lasciala su <b>—</b> per nessun avviso a orario): se la scegli, l'avviso arriva a quell'ora <b>e</b> alle 8:00. Il <b>preavviso</b> è quanti giorni prima inizia l'avviso del mattino.</p>`;
    this.openSheet(edit ? "Modifica scadenza" : "Nuova scadenza", html, (d) => {
      const campi = {
        titolo: d.titolo.trim(),
        scadenza: d.scadenza || null,
        categoria: d.categoria,
        ricorrenza: d.ricorrenza || null,
        priorita: d.priorita,
        orario: d.ora_h ? `${d.ora_h}:${d.minuti || "00"}` : null,
        preavviso: d.preavviso,
      };
      if (!campi.titolo) return;
      if (edit) this.run(this.store.modificaScadenza(item.id, campi));
      else this.run(this.store.aggiungiScadenza(campi));
    });
  }

  openAppuntoForm(item = null) {
    const edit = Boolean(item);
    const html = `<label>Testo<textarea name="testo" required>${esc(item?.testo || "")}</textarea></label>`;
    this.openSheet(edit ? "Modifica appunto" : "Nuovo appunto", html, (d) => {
      const testo = (d.testo || "").trim();
      if (!testo) return;
      if (edit) this.run(this.store.modificaAppunto(item.id, testo));
      else this.run(this.store.aggiungiAppunto(testo));
    });
  }

  openSpesaForm() {
    const html = `<label>Voce<input name="testo" type="text" required placeholder="es. latte"></label>`;
    this.openSheet("Nuova voce spesa", html, (d) => {
      const testo = (d.testo || "").trim();
      if (testo) this.run(this.store.aggiungiSpesa(testo));
    });
  }

  // --- tab Invia -----------------------------------------------------------
  refreshInviaLinks() {
    const url = this.store.telegramUrl();
    const voc = $("#btn-vocale"), foto = $("#btn-foto"), nobot = $("#invia-nobot");
    if (url) {
      voc.href = url; foto.href = url;
      voc.target = foto.target = "_blank"; voc.rel = foto.rel = "noopener";
      nobot.hidden = true;
      voc.classList.remove("disabled"); foto.classList.remove("disabled");
    } else {
      voc.removeAttribute("href"); foto.removeAttribute("href");
      nobot.hidden = false;
    }
  }
}
