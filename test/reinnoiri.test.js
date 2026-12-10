// Serviciul de reinnoire (servicii/reinnoiri.js), fara baza de date: accesorii sunt inlocuiti cu unii "falsi",
// iar magistrala de evenimente e cea reala (se vede ce evenimente pleaca si cu ce date).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Reinnoiri = require('../servicii/reinnoiri');
const Evenimente = require('../servicii/evenimente');

const TACUT = { child: () => ({ info() {}, error() {}, debug() {}, warn() {} }) };
const PLUS = { id: 5, nume: 'Plus', activ: true, pret_lunar: '20', pret_anual: '200' };
const GRATUIT = { id: 4, nume: 'Gratuit', activ: true, pret_lunar: '0', pret_anual: '0' };

// Un abonament asa cum il aduce AbonamentAccessor.getDeVerificat (Plus lunar, ultima zi 15 ianuarie 2027).
const abonament = (alte = {}) => ({
  id: 10, perioada: 'lunar', data_sfarsit: new Date('2027-01-15T00:00:00Z'), reinnoire_automata: true, reamintire_trimisa_la: null,
  utilizator: { id: 7, email: 'ana@exemplu.ro', prenume: 'Ana', rol: { nume: 'chirias' } }, plan_abonament: PLUS, ...alte,
});

// Accesorii falsi: tin minte ce li s-a cerut. "dejaReinnoit" simuleaza o alta verificare care a fost mai rapida.
function pregateste(candidati, { dejaReinnoit = false, reamintireNotata = false } = {}) {
  const facute = { reinnoiri: [], reamintiri: [] };
  const abonamentAccessor = {
    async getDeVerificat(panaLa) { facute.panaLa = panaLa; return candidati; },
    async marcheazaReamintirea(id) { facute.reamintiri.push(id); return !reamintireNotata; },
    async reinnoieste(cerere) { facute.reinnoiri.push(cerere); return dejaReinnoit ? null : { id: 99 }; },
  };
  const planAccessor = { async getGratuit() { return GRATUIT; } };
  const evenimente = new Evenimente();
  const publicate = [];
  for (const nume of [Evenimente.PLATA_ABONAMENT, Evenimente.REINNOIRE_CURAND, Evenimente.ABONAMENT_EXPIRAT]) {
    evenimente.aboneaza(nume, 'test', (date) => publicate.push([nume, date]));
  }
  const s = new Reinnoiri({ abonamentAccessor, planAccessor, evenimente, logger: TACUT });
  return { s, facute, publicate };
}

test('cauta abonamentele care se termina in urmatoarele 7 zile', async () => {
  const { s, facute } = pregateste([]);
  assert.deepEqual(await s.ruleaza('2027-01-09'), { verificate: 0, reamintiri: 0, reinnoite: 0, gratuit: 0, erori: 0 });
  assert.equal(facute.panaLa, '2027-01-16');
});

test('reamintirea: se noteaza in baza, apoi pleaca evenimentul cu data si suma', async () => {
  const { s, facute, publicate } = pregateste([abonament()]);
  const r = await s.ruleaza('2027-01-10');
  assert.equal(r.reamintiri, 1);
  assert.deepEqual(facute.reamintiri, [10]);
  assert.deepEqual(publicate, [[Evenimente.REINNOIRE_CURAND, {
    utilizator: { id: 7, email: 'ana@exemplu.ro', prenume: 'Ana', rol: 'chirias' }, tip: 'reinnoire', dataReinnoirii: '2027-01-16', plan: 'Plus', suma: 20, perioada: 'lunar',
  }]]);
});

test('reamintirea deja notata de alta verificare: niciun email in plus', async () => {
  const { s, publicate } = pregateste([abonament()], { reamintireNotata: true });
  assert.equal((await s.ruleaza('2027-01-10')).reamintiri, 0);
  assert.deepEqual(publicate, []);
});

test('reinnoirea: abonament nou cu plata simulata, apoi evenimentul de plata (pentru chitanta)', async () => {
  const { s, facute, publicate } = pregateste([abonament()]);
  assert.equal((await s.ruleaza('2027-01-16')).reinnoite, 1);
  const cerere = facute.reinnoiri[0];
  assert.equal(cerere.curentId, 10);
  assert.deepEqual(cerere.abonamentNou, {
    plan_id: 5, perioada: 'lunar', pret: 20, data_inceput: new Date('2027-01-16T00:00:00Z'), data_sfarsit: new Date('2027-02-15T00:00:00Z'),
  });
  assert.equal(cerere.plata.suma, 20);
  assert.match(cerere.plata.referinta, /^SIMULAT-REINNOIRE-[0-9A-F]{8}$/);
  const [nume, date] = publicate[0];
  assert.equal(nume, Evenimente.PLATA_ABONAMENT);
  assert.deepEqual({ ...date, referinta: 'x' }, {
    utilizator: { id: 7, email: 'ana@exemplu.ro', prenume: 'Ana', rol: 'chirias' }, plan: 'Plus', perioada: 'lunar', suma: 20, referinta: 'x',
    data_inceput: '2027-01-16', data_sfarsit: '2027-02-15', motiv: 'reinnoire',
  });
});

test('reinnoita deja de alta verificare (null din tranzactie): nicio plata, niciun email', async () => {
  const { s, publicate } = pregateste([abonament()], { dejaReinnoit: true });
  assert.equal((await s.ruleaza('2027-01-16')).reinnoite, 0);
  assert.deepEqual(publicate, []);
});

test('gratuitul se reinnoieste fara plata si fara email', async () => {
  const { s, facute, publicate } = pregateste([abonament({ perioada: 'anual', plan_abonament: GRATUIT })]);
  assert.equal((await s.ruleaza('2027-01-16')).reinnoite, 1);
  assert.equal(facute.reinnoiri[0].plata, null);
  assert.deepEqual(publicate, []);
});

test('reinnoirea oprita: trece pe Gratuit si pleaca evenimentul "expirat"', async () => {
  const { s, facute, publicate } = pregateste([abonament({ reinnoire_automata: false })]);
  assert.equal((await s.ruleaza('2027-01-16')).gratuit, 1);
  assert.equal(facute.reinnoiri[0].abonamentNou.plan_id, 4);
  assert.equal(facute.reinnoiri[0].plata, null);
  assert.deepEqual(publicate, [[Evenimente.ABONAMENT_EXPIRAT, {
    utilizator: { id: 7, email: 'ana@exemplu.ro', prenume: 'Ana', rol: 'chirias' }, planVechi: 'Plus', planNou: 'Gratuit', motiv: 'oprita', data_inceput: '2027-01-16',
  }]]);
});

test('o eroare la un abonament nu le opreste pe celelalte', async () => {
  const { s, facute } = pregateste([abonament({ id: 1, plan_abonament: null }), abonament({ id: 2 })]);
  const r = await s.ruleaza('2027-01-16');
  assert.equal(r.erori, 1);
  assert.equal(r.reinnoite, 1);
  assert.equal(facute.reinnoiri[0].curentId, 2);
});
