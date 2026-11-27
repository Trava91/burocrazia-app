// carte-ui.js — carte fedeltà e tessere sanitarie: elenco, schermo intero col
// codice da far leggere alla cassa, form (a mano o inquadrando il codice).
//
// Carte fedeltà: carte.json nel repo privato (sui due telefoni, anche offline).
// Tessere sanitarie: SOLO nel localStorage di questo telefono (buro.tessereLocali),
// mai nello snapshot, mai su GitHub, solo nel profilo di Nicolò: il loro codice è
// il codice fiscale. "Esci" dalle Impostazioni non le tocca; si tolgono con Elimina.
// La logica pura (formati, controlli, ordine) sta in carte.js.

import * as carte from "./carte.js";
import { showToast } from "./ui.js";

const $ = (sel) => document.querySelector(sel);
const SVG = "http://www.w3.org/2000/svg";
const LS_USO = "buro.carteUso";          // quante volte è stata aperta ogni carta, su questo telefono
const LS_TESSERE = "buro.tessereLocali"; // tessere sanitarie: solo qui

// formati di BarcodeDetector → campo `formato`
const DA_DETECTOR = { ean_13: "ean13", ean_8: "ean8", upc_a: "upca", code_128: "code128", code_39: "code39", itf: "itf", qr_code: "qr" };

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function leggi(k, ripiego) {
  try { return JSON.parse(localStorage.getItem(k)) ?? ripiego; } catch { return ripiego; }
}
function scrivi(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
}
function fmtData(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

// Librerie dei codici (in js/vendor, nello shell del service worker: vanno anche offline),
// caricate solo quando servono.
const librerie = {};
function carica(file) {
  if (!librerie[file]) {
    librerie[file] = new Promise((ok, ko) => {
      const s = document.createElement("script");
      s.src = new URL(`./vendor/${file}`, import.meta.url).href;
      s.onload = ok;
      s.onerror = () => { delete librerie[file]; ko(new Error("Non riesco a caricare la libreria dei codici.")); };
      document.head.appendChild(s);
    });
  }
  return librerie[file];
}
const LIB_1D = "JsBarcode.all.min.js";
const LIB_QR = "qrcode.js";

/** Disegna il codice come SVG (scala senza sgranare). Ritorna l'elemento o null. */
export async function disegnaCodice(formato, valore) {
  if (formato === "qr") {
    await carica(LIB_QR);
    const qr = window.qrcode(0, "M");
    if (/^\d+$/.test(valore)) qr.addData(valore, "Numeric");
    else { window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs["UTF-8"]; qr.addData(valore, "Byte"); }
    qr.make();
    const n = qr.getModuleCount(), q = 4; // 4 moduli bianchi attorno (zona di quiete)
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", `0 0 ${n + 2 * q} ${n + 2 * q}`);
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.innerHTML = `<rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/>`;
    return svg;
  }
  const lib = carte.FORMATI[formato]?.lib;
  if (!lib) return null;
  await carica(LIB_1D);
  const svg = document.createElementNS(SVG, "svg");
  let valido = true;
  window.JsBarcode(svg, valore, {
    // il Code 39 del CF è lungo e verrebbe basso: più alto, così il lettore lo prende meglio
    format: lib, width: 2, height: formato === "code39" ? 200 : 110,
    margin: 20, displayValue: false, background: "#ffffff", lineColor: "#000000",
    valid: (ok) => { valido = ok; },
  });
  if (!valido) return null;
  // via le misure fisse: decide il CSS (largo quanto lo schermo, viewBox per le proporzioni)
  svg.removeAttribute("width"); svg.removeAttribute("height"); svg.removeAttribute("style");
  svg.setAttribute("shape-rendering", "crispEdges");
  return svg;
}

export class CarteUI {
  constructor(store, ui) {
    this.store = store;
    this.ui = ui;
    this.uso = leggi(LS_USO, {});
    this.tessere = leggi(LS_TESSERE, []);
    if (!Array.isArray(this.tessere)) this.tessere = [];
    this.aperta = null;  // voce mostrata a schermo intero
    this.lock = null;    // Wake Lock: lo schermo non si spegne mentre la carta è aperta
  }

  get nico() { return this.store.profilo === "nicolo"; }
  lista() { return this.store.list("carte"); }

  // --- wiring -----------------------------------------------------------------
  init() {
    // schermo intero: un tocco ovunque chiude (passa dalla cronologia, come "indietro")
    $("#carta-full").addEventListener("click", () => this._chiudiDaTocco());
    window.addEventListener("popstate", () => { if (this.aperta) this._chiudi(); });
    // il blocco dello schermo cade quando l'app va in secondo piano: riprendilo al ritorno
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this.aperta) this._tieniAcceso();
    });
    $("#carte-body").addEventListener("click", (e) => {
      if (e.target.closest("[data-nuova-tessera]")) this.apriFormTessera();
    });
  }

  // --- elenco -------------------------------------------------------------------
  render() {
    const body = $("#carte-body");
    if (!body) return;
    if (!this.store.data.scadenze) { body.innerHTML = ""; return; } // dati non ancora caricati
    const voci = carte.ordina(this.lista(), this.uso);
    body.innerHTML = `
      <div class="section-head"><h2>Carte fedeltà</h2></div>
      <ul class="list carte-list"></ul>
      ${this.nico ? `<div class="section-head tessere-head"><h2>Tessere sanitarie · solo su questo telefono</h2>
        <button type="button" class="add-inline" data-nuova-tessera>+ Tessera</button></div>
      <ul class="list tessere-list"></ul>` : ""}`;
    const ul = body.querySelector(".carte-list");
    if (!voci.length) ul.appendChild(this._vuota("Nessuna carta. Aggiungila col +."));
    const tinte = carte.tinte(voci);
    for (const c of voci) ul.appendChild(this._rigaCarta(c, tinte[c.id]));
    if (this.nico) {
      const ut = body.querySelector(".tessere-list");
      if (!this.tessere.length) ut.appendChild(this._vuota("Nessuna tessera: restano solo su questo telefono."));
      for (const t of this.tessere) ut.appendChild(this._rigaTessera(t));
    }
    // le librerie in anticipo, così la prima carta si apre subito anche alla cassa
    if (voci.length) setTimeout(() => { carica(LIB_1D).catch(() => {}); if (voci.some((c) => c.formato === "qr")) carica(LIB_QR).catch(() => {}); }, 800);
  }

  _vuota(testo) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = testo;
    return li;
  }

  /** Riga con swipe (modifica / elimina) e tocco = schermo intero. */
  _riga(id, content, { apri, modifica, elimina }) {
    const li = this.ui._buildRow({
      id,
      content,
      primary: null,
      secondary: [
        { cls: "act-edit", label: "✏️", run: modifica },
        { cls: "act-del", label: "🗑️", run: elimina },
      ],
    });
    // tocco = apri (non dopo uno swipe, non se c'era una riga aperta)
    const fg = li.querySelector(".row-fg");
    let sx = 0, sy = 0, mosso = false, aperta = false;
    fg.addEventListener("pointerdown", (e) => {
      sx = e.clientX; sy = e.clientY; mosso = false; aperta = Boolean(this.ui.openRow);
    }, { capture: true });
    fg.addEventListener("pointermove", (e) => {
      if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) mosso = true;
    });
    fg.addEventListener("click", () => { if (!mosso && !aperta) apri(); });
    return li;
  }

  _rigaCarta(c, tinta) {
    const content = `
      <span class="carta-chip" style="background:${esc(tinta)}" aria-hidden="true">${esc(carte.iniziali(c.nome))}</span>
      <div class="row-text">
        <div class="row-title">${esc(c.nome)}</div>
        <div class="row-sub carta-num">${esc(carte.numeroLeggibile(c.numero))}</div>
      </div>
      <span class="carta-go" aria-hidden="true">›</span>`;
    return this._riga(c.id, content, {
      apri: () => this.apri(c),
      modifica: () => this.apriForm(c),
      elimina: () => this.elimina(c.id),
    });
  }

  _rigaTessera(t) {
    const sub = t.scadenza ? `Scade il ${fmtData(t.scadenza)}` : "Scadenza da inserire";
    const content = `
      <span class="carta-chip tessera-chip" aria-hidden="true">TS</span>
      <div class="row-text">
        <div class="row-title">${esc(t.nome)}</div>
        <div class="row-sub">${esc(sub)}</div>
      </div>
      <span class="carta-go" aria-hidden="true">›</span>`;
    return this._riga(`t:${t.id}`, content, {
      apri: () => this.apriTessera(t),
      modifica: () => this.apriFormTessera(t),
      elimina: () => this.chiediEliminaTessera(t),
    });
  }

  // --- schermo intero -------------------------------------------------------------
  apri(c) {
    this.uso = carte.segnaUso(this.uso, c.id);
    scrivi(LS_USO, this.uso);
    return this._mostra({ nome: c.nome, formato: c.formato, valore: c.numero, numero: carte.numeroLeggibile(c.numero), extra: c.note || "" });
  }

  apriTessera(t) {
    const extra = [t.numero_tessera ? `Tessera n. ${t.numero_tessera}` : "", t.scadenza ? `Scade il ${fmtData(t.scadenza)}` : ""]
      .filter(Boolean).join("<br>");
    return this._mostra({ nome: t.nome, formato: "code39", valore: t.cf, numero: t.cf, extra, extraHtml: true });
  }

  async _mostra({ nome, formato, valore, numero, extra, extraHtml = false }) {
    const box = $("#carta-full");
    const solo = formato === "nessuno";
    box.innerHTML = `
      <div class="cf-nome">${esc(nome)}</div>
      <div class="cf-codice${formato === "qr" ? " qr" : ""}"></div>
      <div class="cf-numero${solo ? " solo" : ""}">${esc(numero)}</div>
      ${extra ? `<div class="cf-extra">${extraHtml ? extra : esc(extra)}</div>` : ""}
      <p class="cf-hint">Tocca per chiudere · se la cassa non legge, alza la luminosità</p>`;
    box.hidden = false;
    if (!this.aperta) history.pushState({ carta: true }, "");
    this.aperta = { nome };
    this._tieniAcceso();
    if (solo) return;
    try {
      const svg = await disegnaCodice(formato, valore);
      if (!svg) throw new Error("Questo numero non si disegna nel formato scelto: mostra il numero alla cassa.");
      if (this.aperta?.nome === nome) box.querySelector(".cf-codice").appendChild(svg);
    } catch (err) {
      showToast(err.message, "err");
    }
  }

  async _tieniAcceso() {
    try { this.lock = await navigator.wakeLock?.request("screen"); } catch { /* non supportato o negato: pazienza */ }
  }

  _chiudiDaTocco() {
    if (history.state?.carta) history.back(); // il popstate chiude
    else this._chiudi();
  }

  _chiudi() {
    this.aperta = null;
    $("#carta-full").hidden = true;
    $("#carta-full").innerHTML = "";
    this.lock?.release?.().catch(() => {});
    this.lock = null;
    this.render(); // l'ordine per uso è cambiato
  }

  // --- fotocamera -----------------------------------------------------------------
  puoInquadrare() { return "BarcodeDetector" in window && Boolean(navigator.mediaDevices?.getUserMedia); }

  /** Inquadra un codice con la fotocamera: { valore, formato } oppure null. */
  async inquadra(formati) {
    let det;
    try {
      const ok = await window.BarcodeDetector.getSupportedFormats();
      const usa = formati.filter((f) => ok.includes(f));
      det = new window.BarcodeDetector({ formats: usa.length ? usa : ok });
    } catch {
      showToast("Questo telefono non legge i codici: scrivi il numero a mano.", "err");
      return null;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
    } catch {
      showToast("Fotocamera non disponibile: scrivi il numero a mano.", "err");
      return null;
    }
    const box = $("#scan");
    const video = box.querySelector("video");
    video.srcObject = stream;
    box.hidden = false;
    video.play().catch(() => {});
    return new Promise((fatto) => {
      let finito = false;
      const fine = (r) => {
        if (finito) return;
        finito = true;
        stream.getTracks().forEach((t) => t.stop());
        video.srcObject = null;
        box.hidden = true;
        fatto(r);
      };
      box.querySelector("[data-scan-annulla]").onclick = () => fine(null);
      const giro = async () => {
        if (finito) return;
        try {
          const [r] = video.readyState >= 2 ? await det.detect(video) : [];
          if (r?.rawValue) { navigator.vibrate?.(60); fine({ valore: r.rawValue, formato: DA_DETECTOR[r.format] || carte.indovinaFormato(r.rawValue) }); return; }
        } catch { /* fotogramma non pronto: riprova */ }
        setTimeout(giro, 150);
      };
      giro();
    });
  }

  // --- form carta ------------------------------------------------------------------
  apriForm(c = null) {
    const edit = Boolean(c);
    const formato0 = c?.formato || "";
    const tinta0 = c?.colore || "";
    const opzFormati = Object.entries(carte.FORMATI).map(([k, f]) =>
      `<option value="${k}"${k === formato0 ? " selected" : ""}>${esc(f.nome)}</option>`).join("");
    const tinte = [["", "Auto"], ...carte.TINTE.map((t) => [t, ""])].map(([t, lbl], i) =>
      `<input type="radio" id="ct-${i}" name="colore" value="${t}"${t === tinta0 ? " checked" : ""}><label for="ct-${i}" class="${t ? "" : "auto"}"${t ? ` style="background:${t}" aria-label="colore ${t}"` : ""}>${lbl}</label>`).join("");
    const html = `
      <label>Nome<input name="nome" type="text" required autocomplete="off" placeholder="es. Coop" value="${esc(c?.nome || "")}"></label>
      <div class="field"><span class="field-cap">Numero</span>
        <div class="num-pick">
          <input name="numero" type="text" required autocomplete="off" spellcheck="false" placeholder="il numero sotto il codice" value="${esc(c?.numero || "")}">
          ${this.puoInquadrare() ? `<button type="button" class="btn-scan" data-inquadra>📷 Inquadra</button>` : ""}
        </div>
        <p class="form-hint warn" id="carta-err" hidden></p></div>
      <label>Formato<select name="formato">${opzFormati}</select></label>
      <div class="field"><span class="field-cap">Colore</span><div class="tinte">${tinte}</div></div>
      <label>Note<input name="note" type="text" autocomplete="off" placeholder="facoltative" value="${esc(c?.note || "")}"></label>
      <p class="form-hint">Il <b>formato</b> lo propongo io dal numero; se la carta l'hai inquadrata è quello letto. Con <b>Solo numero</b> alla cassa si vede il numero grande, senza codice.</p>
      ${edit ? `<button type="button" class="btn-danger" id="carta-del">Elimina</button>` : ""}`;
    this.ui.openSheet(edit ? "Modifica carta" : "Nuova carta", html, (d) => {
      const campi = { nome: (d.nome || "").trim(), numero: d.numero, formato: d.formato, colore: d.colore || "", note: d.note || "" };
      if (!campi.nome || carte.erroreNumero(campi.numero, campi.formato)) return;
      if (edit) this.ui.run(this.store.modificaCarta(c.id, campi));
      else this.ui.run(this.store.aggiungiCarta(campi));
    });

    const form = $("#sheet-form");
    const inNum = form.elements.numero, selFor = form.elements.formato;
    let formatoScelto = edit; // finché non lo tocchi, il formato segue il numero
    const aggiorna = () => {
      if (!formatoScelto && inNum.value.trim()) selFor.value = carte.indovinaFormato(inNum.value);
      const err = inNum.value.trim() ? carte.erroreNumero(inNum.value, selFor.value) : null;
      inNum.setCustomValidity(err || "");
      const p = form.querySelector("#carta-err");
      p.hidden = !err;
      p.textContent = err || "";
    };
    if (!edit) selFor.value = "ean13";
    inNum.addEventListener("input", aggiorna);
    selFor.addEventListener("change", () => { formatoScelto = true; aggiorna(); });
    aggiorna();
    form.querySelector("[data-inquadra]")?.addEventListener("click", async () => {
      const r = await this.inquadra(Object.keys(DA_DETECTOR));
      if (!r) return;
      inNum.value = r.valore;
      selFor.value = r.formato;
      formatoScelto = true;
      aggiorna();
    });
    form.querySelector("#carta-del")?.addEventListener("click", () => {
      this.ui.closeSheet();
      this.elimina(c.id);
    });
  }

  /** Elimina con 4 secondi per annullare, come nelle altre liste. */
  elimina(id) {
    const li = document.querySelector(`#carte-body .carte-list li.row[data-id="${CSS.escape(id)}"]`);
    let annullato = false;
    if (li) {
      li.classList.add("removing");
      li.style.maxHeight = li.offsetHeight + "px";
      requestAnimationFrame(() => { li.style.maxHeight = "0px"; li.style.opacity = "0"; });
    }
    const timer = setTimeout(() => { if (!annullato) this.ui.run(this.store.eliminaCarta(id)); }, 4000);
    showToast("Carta eliminata", "ok", {
      actionLabel: "Annulla",
      duration: 4000,
      onAction: () => { annullato = true; clearTimeout(timer); this.render(); },
    });
  }

  // --- tessere sanitarie (solo su questo telefono) -----------------------------------
  _salvaTessere(nuove) {
    if (!scrivi(LS_TESSERE, nuove)) { showToast("Non riesco a salvare sul telefono.", "err"); return false; }
    this.tessere = nuove;
    this.render();
    return true;
  }

  apriFormTessera(t = null) {
    if (!this.nico) return;
    const edit = Boolean(t);
    const html = `
      <label>Di chi<input name="nome" type="text" required autocomplete="off" placeholder="es. Nonna Vilma" value="${esc(t?.nome || "")}"></label>
      <div class="field"><span class="field-cap">Codice fiscale</span>
        <div class="num-pick">
          <input name="cf" type="text" required autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" value="${esc(t?.cf || "")}">
          ${this.puoInquadrare() ? `<button type="button" class="btn-scan" data-inquadra>📷 Inquadra</button>` : ""}
        </div>
        <p class="form-hint warn" id="tess-err" hidden></p></div>
      <div class="row-2">
        <label>Numero tessera<input name="numero_tessera" type="text" inputmode="numeric" autocomplete="off" placeholder="facoltativo" value="${esc(t?.numero_tessera || "")}"></label>
        <label>Scadenza<input name="scadenza" type="date" value="${esc(t?.scadenza || "")}"></label>
      </div>
      <p class="form-hint">Resta <b>solo su questo telefono</b>: non va su GitHub e Valentina non la vede. Il codice a barre è quello del codice fiscale (lo legge la farmacia). Si toglie solo con Elimina.</p>
      ${edit ? `<button type="button" class="btn-danger" id="tess-del">Elimina</button>` : ""}`;
    this.ui.openSheet(edit ? "Modifica tessera" : "Nuova tessera sanitaria", html, (d) => {
      if (!(d.nome || "").trim() || carte.erroreCf(d.cf)) return;
      const altre = this.tessere.filter((x) => !t || x.id !== t.id);
      const nuova = carte.newTessera(d, altre);
      if (edit) nuova.id = t.id;
      this._salvaTessere(edit ? this.tessere.map((x) => (x.id === t.id ? nuova : x)) : [...this.tessere, nuova]);
    });
    const form = $("#sheet-form");
    const inCf = form.elements.cf;
    const aggiorna = () => {
      const err = inCf.value.trim() ? carte.erroreCf(inCf.value) : null;
      inCf.setCustomValidity(err || "");
      const p = form.querySelector("#tess-err");
      p.hidden = !err;
      p.textContent = err || "";
    };
    inCf.addEventListener("input", aggiorna);
    aggiorna();
    form.querySelector("[data-inquadra]")?.addEventListener("click", async () => {
      const r = await this.inquadra(["code_39"]);
      if (!r) return;
      inCf.value = carte.normalizzaCf(r.valore);
      aggiorna();
    });
    form.querySelector("#tess-del")?.addEventListener("click", () => this.chiediEliminaTessera(t));
  }

  /** Tessere: niente copia altrove, quindi conferma esplicita invece dell'annulla. */
  chiediEliminaTessera(t) {
    const box = this.ui.openCustomSheet("Eliminare la tessera?", `
      <p class="conti-conferma">${esc(t.nome)}: esiste solo su questo telefono, dopo va rimessa a mano.</p>
      <button type="button" class="btn-danger" data-si>Sì, elimina</button>
      <button type="button" class="btn-secondary" data-no>Annulla</button>`);
    this.ui.sheetKind = "form";
    box.querySelector("[data-si]").addEventListener("click", () => {
      this.ui.closeSheet();
      if (this._salvaTessere(this.tessere.filter((x) => x.id !== t.id))) showToast("Tessera eliminata.", "ok");
    });
    box.querySelector("[data-no]").addEventListener("click", () => this.ui.closeSheet());
  }
}
