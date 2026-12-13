// Mici ajutoare folosite de mai multe controllere (scrise o singura data, nu copiate).

// Transforma id-ul din adresa in numar; intoarce null daca nu e un id valid (ex. /admin/anunturi/abc).
function citesteId(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Pagina 404 "nu exista", cu titlul si mesajul potrivite.
function negasit(res, titlu, mesaj) {
  return res.status(404).render('eroare', { titlu, mesaj_eroare: mesaj });
}

// Pune un mesaj care apare o singura data pe pagina urmatoare (verde implicit, galben cu 'warning').
function mesajFlash(req, text, tip = 'success') {
  req.session.mesaj = text;
  req.session.tipMesaj = tip;
}

// Unde ne intoarcem dupa un buton (ex. Dezactiveaza din lista filtrata): doar adrese din sectiunea data,
// ca nimeni sa nu poata trimite utilizatorul pe alt site. Altfel, inapoi la lista sectiunii.
// O cerere POST fara continut (ex. trimisa de un program, nu de formular) nu are req.body: atunci, la lista.
function adresaInapoi(req, sectiune) {
  const a = req.body?.inapoi;
  const buna = typeof a === 'string' && !a.includes('//') && (a === sectiune || a.startsWith(`${sectiune}/`) || a.startsWith(`${sectiune}?`));
  return buna ? a : sectiune;
}

// true doar pentru un obiect JSON { ... } (nu lista, nu text, nu null).
const esteObiect = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Continutul (Body) unei cereri catre API, mereu un obiect: daca lipseste sau e altceva (o lista, text), intoarce {}.
// Asa validarea raspunde cu "camp obligatoriu" (400), in loc ca programul sa se opreasca cu o eroare (500).
const corp = (req) => (esteObiect(req.body) ? req.body : {});

module.exports = { citesteId, negasit, mesajFlash, adresaInapoi, esteObiect, corp };
