// carte.test.mjs — test della logica pura di carte.js (carte fedeltà e tessere).
//
// Come lanciarlo (da app/):  node --test test/
// Solo numeri di esempio pubblici: questo repo è pubblico, i numeri veri stanno in
// carte.json (repo privato) e i codici fiscali dei nonni solo sul telefono.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../js/carte.js";

test("cifra di controllo EAN", () => {
  assert.equal(c.controlloEan("4006381333931"), true);   // EAN-13 d'esempio
  assert.equal(c.controlloEan("4006381333932"), false);
  assert.equal(c.controlloEan("96385074"), true);        // EAN-8
  assert.equal(c.controlloEan("96385075"), false);
  assert.equal(c.controlloEan("036000291452"), true);    // UPC-A
  assert.equal(c.controlloEan("036000291453"), false);
  assert.equal(c.controlloEan("400638133393"), false);   // 12 cifre ma non un UPC valido
  assert.equal(c.controlloEan("40063813339a"), false);
  assert.equal(c.controlloEan(""), false);
  assert.equal(c.controlloEan(null), false);
});

test("formato indovinato", () => {
  assert.equal(c.indovinaFormato("4006381333931"), "ean13");
  assert.equal(c.indovinaFormato(" 4006 3813 3393 1 "), "ean13");
  assert.equal(c.indovinaFormato("4006381333932"), "ean13");   // 13 cifre: resta EAN, il controllo segnala l'errore
  assert.equal(c.indovinaFormato("96385074"), "ean8");
  assert.equal(c.indovinaFormato("96385075"), "code128");      // 8 o 12 cifre: EAN solo se il controllo torna
  assert.equal(c.indovinaFormato("036000291452"), "upca");
  assert.equal(c.indovinaFormato("%%12345"), "code128");
  assert.equal(c.indovinaFormato("ABC-123"), "code128");
  assert.equal(c.indovinaFormato("caffè"), "qr");
});

test("numero adatto al formato", () => {
  assert.equal(c.erroreNumero("4006381333931", "ean13"), null);
  assert.equal(c.erroreNumero("4006 3813 3393 1", "ean13"), null);
  assert.match(c.erroreNumero("4006381333932", "ean13"), /controllo/);
  assert.match(c.erroreNumero("400638133393", "ean13"), /13 cifre/);
  assert.match(c.erroreNumero("", "code128"), /Manca/);
  assert.equal(c.erroreNumero("%%12345", "code128"), null);
  assert.match(c.erroreNumero("caffè", "code128"), /QR/);
  assert.equal(c.erroreNumero("caffè", "qr"), null);
  assert.equal(c.erroreNumero("rssmra85t10a562s", "code39"), null); // diventa maiuscolo
  assert.match(c.erroreNumero("a_b", "code39"), /Code 39/);
  assert.equal(c.erroreNumero("1234", "itf"), null);
  assert.match(c.erroreNumero("123", "itf"), /pari/);
  assert.equal(c.erroreNumero("qualsiasi cosa", "nessuno"), null);
});

test("pulizia del numero", () => {
  assert.equal(c.pulisci(" 4006-3813 33931 ", "ean13"), "4006381333931");
  assert.equal(c.pulisci(" %%12 34 ", "code128"), "%%12 34");   // il Code 128 resta com'è
  assert.equal(c.pulisci("abc", "code39"), "ABC");
});

test("carta nuova: schema e id univoco", () => {
  const carte = [{ id: "coop" }, { id: "coop-2" }];
  const x = c.newCarta({ nome: " Coop ", numero: "4006 3813 3393 1", formato: "", colore: "#AA3300", note: " " }, carte);
  assert.equal(x.id, "coop-3");
  assert.equal(x.nome, "Coop");
  assert.equal(x.numero, "4006381333931");
  assert.equal(x.formato, "ean13");      // formato vuoto → indovinato
  assert.equal(x.colore, "#aa3300");
  assert.equal("note" in x, false);
  assert.equal(x.fonte, "app");
  assert.match(x.data, /^\d{4}-\d\d-\d\dT/);
  assert.equal(c.newCarta({ nome: "Farmacia Già Lì", numero: "1", formato: "nessuno" }, []).id, "farmacia-gia-li");
  assert.equal(c.newCarta({ nome: "☕", numero: "1", formato: "nessuno" }, []).id, "carta");
  // colore non valido o "Auto" → la tinta meno usata
  assert.equal(c.newCarta({ nome: "X", numero: "1", formato: "nessuno", colore: "rosso" }, []).colore, c.TINTE[0]);
  assert.equal(c.newCarta({ nome: "X", numero: "1", formato: "nessuno", colore: "" }, [{ id: "a", nome: "A" }]).colore, c.TINTE[1]);
});

test("carta modificata: id, data e fonte restano", () => {
  const prima = { id: "coop", nome: "Coop", numero: "4006381333931", formato: "ean13", colore: "#112233", note: "vecchia", data: "2026-11-26T10:00:00Z", fonte: "klarna" };
  const dopo = c.aggiornaCarta(prima, { nome: "Coop Alleanza", numero: "96385074", formato: "ean8", colore: "", note: "" });
  assert.deepEqual(dopo, { id: "coop", nome: "Coop Alleanza", numero: "96385074", formato: "ean8", data: prima.data, fonte: "klarna" });
});

test("ordine: più usate prima, poi alfabetico", () => {
  const carte = [{ id: "z", nome: "Zara" }, { id: "a", nome: "ali" }, { id: "b", nome: "Bricoio" }, { id: "c", nome: "Comet" }];
  assert.deepEqual(c.ordina(carte).map((x) => x.id), ["a", "b", "c", "z"]);
  let uso = c.segnaUso({}, "z");
  uso = c.segnaUso(uso, "c");
  uso = c.segnaUso(uso, "z");
  assert.deepEqual(uso, { z: 2, c: 1 });
  assert.deepEqual(c.ordina(carte, uso).map((x) => x.id), ["z", "c", "a", "b"]);
  assert.equal(carte[0].id, "z"); // l'originale non cambia
});

test("tinte: a giro in ordine alfabetico, il colore scelto vince", () => {
  const otto = ["Meta", "Lidl", "Coop", "Conad", "Comet", "Bricoio", "Ali", "Farmacia"].map((n) => ({ id: n, nome: n }));
  const t = c.tinte(otto);
  assert.equal(new Set(Object.values(t)).size, 8);          // otto carte, otto tinte diverse
  assert.equal(t.Ali, c.TINTE[0]);
  assert.equal(t.Meta, c.TINTE[7]);
  const conColore = [...otto, { id: "x", nome: "Aaa", colore: "#ABCDEF" }];
  assert.equal(c.tinte(conColore).x, "#abcdef");
  assert.equal(c.tinte(conColore).Ali, c.TINTE[0]);         // chi ha il colore non sposta gli altri
  assert.equal(c.tintaLibera(otto), c.TINTE[0]);            // tutte usate una volta: la prima
  assert.equal(c.tintaLibera([{ id: "a", nome: "A", colore: c.TINTE[0] }, { id: "b", nome: "B" }]), c.TINTE[1]);
});

test("iniziali e numero leggibile", () => {
  assert.equal(c.iniziali("Ali Aliper"), "AA");
  assert.equal(c.iniziali("coop"), "Co");
  assert.equal(c.iniziali("  "), "?");
  assert.equal(c.numeroLeggibile("4006381333931"), "4006 3813 3393 1");
  assert.equal(c.numeroLeggibile("96385074"), "96385074");
  assert.equal(c.numeroLeggibile("%%12345"), "%%12345");
});

test("codice fiscale: forma e carattere di controllo", () => {
  assert.equal(c.erroreCf("RSSMRA85T10A562S"), null);      // esempio pubblico
  assert.equal(c.erroreCf("rss mra 85t10 a562s"), null);   // spazi e minuscole
  assert.equal(c.carattereControlloCf("RSSMRA85T10A562"), "S");
  assert.match(c.erroreCf("RSSMRA85T10A562T"), /controllo/);
  assert.match(c.erroreCf("RSSMRA85T10A562"), /16 caratteri/);
  assert.match(c.erroreCf("RSSMRA85Z10A562S"), /Forma/);   // Z non è un mese
  assert.match(c.erroreCf(""), /Manca/);
});

test("tessera nuova", () => {
  const t = c.newTessera({ nome: "Nonno", cf: "rss mra 85t10 a562s", numero_tessera: "8038 0000", scadenza: "" }, [{ id: "nonno" }]);
  assert.deepEqual(t, { id: "nonno-2", nome: "Nonno", cf: "RSSMRA85T10A562S", numero_tessera: "80380000", scadenza: null });
});
