// DTO-urile pentru "Abonamentul meu": ce TRIMITE API-ul despre un abonament, un plan si calculul unei schimbari.
// Primesc ViewModel-uri (AbonamentViewModel, PlanViewModel) si lasa in raspuns doar campurile de care are nevoie interfata.
const { CARACTERISTICI } = require('../PlanViewModel');

// Un abonament, cum il vede utilizatorul. Sumele sunt numere (lei); "stare" e calculata (platit, programat, expirat...).
const catreDtoAbonament = (a) => ({
  id: a.id,
  plan_id: a.plan_id,
  plan: a.plan_nume,
  perioada: a.perioada,
  data_inceput: a.data_inceput,
  data_sfarsit: a.data_sfarsit,
  pret: Number(a.pret), // platit cash
  credit_aplicat: Number(a.credit_aplicat), // adus dintr-un upgrade
  valoare: Number(a.pret) + Number(a.credit_aplicat),
  total_platit: a.totalPlatit,
  stare: a.stareCod(),
  reinnoire_automata: a.reinnoire_automata,
  plati: a.plati.map((p) => ({ suma: p.suma, metoda: p.metoda, stare: p.stare, data_platii: p.data_platii, referinta: p.referinta })),
});

// Limitele unui plan, ca numere (null = nelimitat): doar cele ale rolului lui.
//   proprietar: { max_proprietati, max_anunturi_active };   chirias: { max_contactari_luna }
const catreLimitePlan = (p) => Object.fromEntries(
  CARACTERISTICI[p.rol].filter((c) => c.tip === 'limita').map(({ cheie }) => [cheie, p.limite[cheie] ? Number(p.limite[cheie]) : null]),
);

// Un plan, cu ce include (textele de pe carduri) si limitele brute.
const catreDtoPlan = (p) => ({
  id: p.id,
  nume: p.nume,
  descriere: p.descriere || null,
  pret_lunar: Number(p.pret_lunar),
  pret_anual: Number(p.pret_anual),
  gratuit: p.esteGratuit,
  recomandat: p.recomandat,
  activ: p.activ,
  limite: catreLimitePlan(p),
  caracteristici: p.caracteristici,
});

// Rezultatul calculului (previzualizare sau dupa plata).
const catreDtoCalcul = (c, perioada) => ({
  tip: c.tip, // nou | upgrade (azi, cu credit) | downgrade (dupa finalul perioadei actuale)
  perioada,
  pret_intreg: c.pretIntreg,
  credit: c.credit,
  de_plata: c.dePlata,
  data_inceput: c.data_inceput,
  data_sfarsit: c.data_sfarsit,
});

module.exports = { catreDtoAbonament, catreDtoPlan, catreDtoCalcul };
