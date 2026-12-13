// API-ul "Proprietatile mele" (proprietarul conectat). Regulile sunt in servicii/proprietatiProprietar.js:
// doar proprietatile lui (altfel 404), proprietarul din sesiune, limita din plan (403 cu explicatia).
const { catreDto, dinJson } = require('../../models/api/ProprietateDto');
const { catreLimitaCuPlan } = require('../../models/api/LimitaDto');
const { citesteId, corp } = require('../../utils/http');

const negasita = (res) => res.status(404).json({ eroare: 'Proprietatea nu există printre proprietățile tale.' });

// Dependency Injection (laboratorul 10): controllerul e o "fabrica" - la fiecare cerere, containerul o apeleaza
// cu serviciul de care are nevoie (primit prin parametru, nu creat aici) si primeste inapoi actiunile.
module.exports = function ProprietatiApiController({ proprietatiProprietar: serviciu }) {
  // GET /api/proprietar/proprietati - lista lui + limita din plan
  async function lista(req, res) {
    const r = await serviciu.lista(res.locals.utilizator.id);
    res.json({ proprietati: r.proprietati.map(catreDto), limita: catreLimitaCuPlan(r.limita), mesaj_limita: r.limita.poateAdauga ? null : r.textLimita });
  }

  // GET /api/proprietar/proprietati/:id
  async function una(req, res) {
    const p = await serviciu.getALui(res.locals.utilizator.id, citesteId(req));
    if (!p) return negasita(res);
    res.json(catreDto(p));
  }

  // POST /api/proprietar/proprietati  { denumire, tip, judet, oras, zona, nr_camere, suprafata_mp, max_locatari, are_balcon, stare }
  async function adauga(req, res) {
    const r = await serviciu.adauga(res.locals.utilizator.id, dinJson(corp(req)));
    if (r.blocat) return res.status(403).json({ eroare: r.blocat });
    if (r.erori) return res.status(400).json({ eroare: 'Date invalide.', erori: r.erori });
    res.status(201).location(`/api/proprietar/proprietati/${r.proprietate.id}`).json(catreDto(r.proprietate));
  }

  // PUT /api/proprietar/proprietati/:id - inlocuieste datele (o proprietate inactiva ramane inactiva)
  async function modifica(req, res) {
    const r = await serviciu.modifica(res.locals.utilizator.id, citesteId(req), dinJson(corp(req)));
    if (r.negasita) return negasita(res);
    if (r.erori) return res.status(400).json({ eroare: 'Date invalide.', erori: r.erori });
    res.json(catreDto(r.proprietate));
  }

  // POST /api/proprietar/proprietati/:id/dezactiveaza - si anunturile ei devin inactive
  async function dezactiveaza(req, res) {
    const r = await serviciu.dezactiveaza(res.locals.utilizator.id, citesteId(req));
    if (r.negasita) return negasita(res);
    res.json({ proprietate: catreDto(r.proprietate), anunturi_dezactivate: r.anunturiDezactivate });
  }

  // POST /api/proprietar/proprietati/:id/activeaza - doar daca planul mai permite; anunturile ei raman inactive
  async function activeaza(req, res) {
    const r = await serviciu.activeaza(res.locals.utilizator.id, citesteId(req));
    if (r.negasita) return negasita(res);
    if (r.blocat) return res.status(403).json({ eroare: r.blocat });
    res.json({ proprietate: catreDto(r.proprietate) });
  }

  return { lista, una, adauga, modifica, dezactiveaza, activeaza };
};
