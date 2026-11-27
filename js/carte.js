// carte.js — logica pura delle carte fedeltà (carte.json nel repo privato) e
// delle tessere sanitarie (solo nel localStorage del telefono). Niente DOM.
//
// carte.json lo scrivono solo l'app e l'import una tantum da Klarna: non c'è un
// motore Python da tenere allineato. Lo schema delle voci è in `_schema` del file.

import { slugAppunto } from "./model.js";

// formato del campo `formato` → nome leggibile e nome per JsBarcode (null = non 1D)
export const FORMATI = {
  ean13: { nome: "EAN-13", lib: "EAN13" },
  ean8: { nome: "EAN-8", lib: "EAN8" },
  upca: { nome: "UPC-A", lib: "UPC" },
  code128: { nome: "Code 128", lib: "CODE128" },
  code39: { nome: "Code 39", lib: "CODE39" },
  itf: { nome: "ITF", lib: "ITF" },
  qr: { nome: "QR", lib: null },
  nessuno: { nome: "Solo numero", lib: null },
};

// Tinte delle tessere senza `colore`: scure, così il nome bianco si legge.
export const TINTE = ["#5b7a4a", "#a0522d", "#3f6b8a", "#7a4f7d", "#86621c", "#2f7a73", "#9c3d4f", "#5a5f8f"];

const NUMERICI = new Set(["ean13", "ean8", "upca", "itf"]);

// --- numeri e formati --------------------------------------------------------

/** Cifra di controllo GS1 (EAN-8, UPC-A, EAN-13): pesi 3,1,3,… da destra. */
export function controlloEan(numero) {
  const s = String(numero ?? "");
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(s)) return false;
  let somma = 0;
  for (let i = s.length - 2, peso = 3; i >= 0; i--, peso = 4 - peso) somma += Number(s[i]) * peso;
  return (10 - (somma % 10)) % 10 === Number(s[s.length - 1]);
}

/** Toglie spazi e trattini dai formati di sole cifre, maiuscolo per Code 39. */
export function pulisci(numero, formato) {
  const s = String(numero ?? "").trim();
  if (NUMERICI.has(formato)) return s.replace(/[\s-]+/g, "");
  if (formato === "code39") return s.toUpperCase();
  return s;
}

/** Formato più probabile di un numero scritto a mano o letto dalla fotocamera.
 *  13 cifre = EAN-13 anche se il controllo non torna: è quasi sempre un errore di
 *  battitura, e così il form lo segnala invece di ripiegare zitto su Code 128. */
export function indovinaFormato(numero) {
  const s = String(numero ?? "").trim();
  const cifre = s.replace(/[\s-]+/g, "");
  if (/^\d{13}$/.test(cifre)) return "ean13";
  if (/^\d+$/.test(cifre) && controlloEan(cifre)) {
    if (cifre.length === 8) return "ean8";
    if (cifre.length === 12) return "upca";
  }
  return /^[\x20-\x7E]*$/.test(s) ? "code128" : "qr";
}

/** null se il numero si può disegnare in quel formato, altrimenti il perché. */
export function erroreNumero(numero, formato) {
  const s = pulisci(numero, formato);
  if (!s) return "Manca il numero.";
  const cifre = { ean13: 13, ean8: 8, upca: 12 }[formato];
  if (cifre) {
    if (!new RegExp(`^\\d{${cifre}}$`).test(s)) return `Un ${FORMATI[formato].nome} ha ${cifre} cifre (qui ${s.length}).`;
    if (!controlloEan(s)) return "L'ultima cifra (di controllo) non torna: ricontrolla il numero. Se il codice della carta non è un EAN, scegli Code 128.";
    return null;
  }
  if (formato === "itf") return /^(\d\d)+$/.test(s) ? null : "L'ITF vuole solo cifre, in numero pari.";
  if (formato === "code39") return /^[0-9A-Z \-.$/+%]+$/.test(s) ? null : "Il Code 39 ammette solo cifre, lettere e - . $ / + % spazio.";
  if (formato === "code128") return /^[\x20-\x7E]+$/.test(s) ? null : "Il Code 128 non ammette lettere accentate: prova il formato QR.";
  if (formato === "qr") return s.length <= 1000 ? null : "Testo troppo lungo per un QR.";
  if (formato === "nessuno") return null;
  return "Formato sconosciuto.";
}

// --- voci ------------------------------------------------------------------

function uniqueId(base, ids) {
  let sid = base, n = 2;
  while (ids.has(sid)) { sid = `${base}-${n}`; n++; }
  return sid;
}

function slugDi(nome, ripiego) {
  const ascii = String(nome ?? "").normalize("NFKD").replace(/[^\x00-\x7F]/g, "");
  return /[a-z0-9]/i.test(ascii) ? slugAppunto(nome) : ripiego;
}

const coloreValido = (c) => /^#[0-9a-f]{6}$/i.test(String(c ?? ""));

const alfabetico = (a, b) => String(a.nome).localeCompare(String(b.nome), "it", { sensitivity: "base" });

/** Tinta di ogni carta (id → colore): `colore` se c'è; le altre, in ordine
 *  alfabetico, prendono le tinte a giro (così vicine non si ripetono). */
export function tinte(carte) {
  const out = {};
  [...carte].filter((c) => !coloreValido(c.colore)).sort(alfabetico)
    .forEach((c, i) => { out[c.id] = TINTE[i % TINTE.length]; });
  for (const c of carte) if (coloreValido(c.colore)) out[c.id] = c.colore.toLowerCase();
  return out;
}

/** La tinta meno usata dalle carte che ci sono (a pari merito la prima). */
export function tintaLibera(carte) {
  const usate = Object.values(tinte(carte));
  const conta = (t) => usate.filter((x) => x === t).length;
  return TINTE.reduce((best, t) => (conta(t) < conta(best) ? t : best), TINTE[0]);
}

/** Voce nuova di carte.json (schema in `_schema`). Senza colore scelto prende una tinta libera. */
export function newCarta({ nome, numero, formato, colore, note }, carte = [], fonte = "app") {
  const f = FORMATI[formato] ? formato : indovinaFormato(numero);
  const c = {
    id: uniqueId(slugDi(nome, "carta"), new Set(carte.map((x) => x.id))),
    nome: String(nome).trim(),
    numero: pulisci(numero, f),
    formato: f,
    colore: coloreValido(colore) ? colore.toLowerCase() : tintaLibera(carte),
    data: new Date().toISOString(),
    fonte,
  };
  if (String(note ?? "").trim()) c.note = String(note).trim();
  return c;
}

/** Carta con i campi del form applicati (id, data e fonte restano). */
export function aggiornaCarta(carta, { nome, numero, formato, colore, note }) {
  const f = FORMATI[formato] ? formato : carta.formato;
  const c = { ...carta, nome: String(nome ?? carta.nome).trim(), numero: pulisci(numero ?? carta.numero, f), formato: f };
  if (colore !== undefined) { if (coloreValido(colore)) c.colore = colore.toLowerCase(); else delete c.colore; }
  if (note !== undefined) { if (String(note).trim()) c.note = String(note).trim(); else delete c.note; }
  return c;
}

/** Più usate prima (contatore di questo telefono), poi in ordine alfabetico. */
export function ordina(carte, uso = {}) {
  return [...carte].sort((a, b) => (uso[b.id] || 0) - (uso[a.id] || 0) || alfabetico(a, b));
}

export function segnaUso(uso, id) {
  return { ...uso, [id]: (uso?.[id] || 0) + 1 };
}

/** Due lettere per la tessera: iniziali di due parole o le prime due lettere. */
export function iniziali(nome) {
  const parole = String(nome ?? "").trim().split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p));
  if (!parole.length) return "?";
  if (parole.length > 1) return (parole[0][0] + parole[1][0]).toUpperCase();
  const p = parole[0];
  return p[0].toUpperCase() + (p[1] || "").toLowerCase();
}

/** Numero leggibile sotto il codice: le cifre lunghe a gruppi di 4. */
export function numeroLeggibile(numero) {
  const s = String(numero ?? "");
  if (/^\d{9,}$/.test(s)) return s.replace(/(\d{4})(?=\d)/g, "$1 ");
  return s;
}

// --- tessere sanitarie (solo su questo telefono) ----------------------------

// valori dei caratteri in posizione dispari (1ª, 3ª, …) per il carattere di controllo
const DISPARI = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
const valore = (ch) => (/\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 65); // 0-9 e A-Z → 0-25
const FORMA_CF = /^[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-EHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/;

export function normalizzaCf(cf) {
  return String(cf ?? "").replace(/\s+/g, "").toUpperCase();
}

/** Carattere di controllo atteso dei primi 15 caratteri. */
export function carattereControlloCf(primi15) {
  let somma = 0;
  for (let i = 0; i < 15; i++) {
    const v = valore(primi15[i]);
    somma += i % 2 === 0 ? DISPARI[v] : v;
  }
  return String.fromCharCode(65 + (somma % 26));
}

/** null se il codice fiscale ha forma e carattere di controllo giusti, altrimenti il perché. */
export function erroreCf(cf) {
  const s = normalizzaCf(cf);
  if (!s) return "Manca il codice fiscale.";
  if (s.length !== 16) return `Il codice fiscale ha 16 caratteri (qui ${s.length}).`;
  if (!FORMA_CF.test(s)) return "Forma non valida: 6 lettere, 2 cifre, 1 lettera, 2 cifre, 1 lettera, 3 cifre, 1 lettera.";
  if (carattereControlloCf(s) !== s[15]) return "L'ultima lettera (di controllo) non torna: ricontrolla il codice.";
  return null;
}

/** Voce di buro.tessereLocali. */
export function newTessera({ nome, cf, numero_tessera, scadenza }, tessere = []) {
  return {
    id: uniqueId(slugDi(nome, "tessera"), new Set(tessere.map((x) => x.id))),
    nome: String(nome).trim(),
    cf: normalizzaCf(cf),
    numero_tessera: String(numero_tessera ?? "").replace(/\s+/g, "") || null,
    scadenza: scadenza || null,
  };
}
