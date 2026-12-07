// Cache-ul anunturilor publice (laboratorul 11): "din cache sau din baza de date", vizualizarile mereu proaspete,
// iar o modificare a unui anunt goleste cache-ul. Fara baza de date: accesorii sunt inlocuiti cu unii "falsi"
// care numara de cate ori au fost chemati (asa se vede cand s-a intrebat baza de date).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Cache = require('../servicii/cache');
const AnunturiPublice = require('../servicii/anunturiPublice');
const AnunturiProprietar = require('../servicii/anunturiProprietar');

// Logger fals: tine minte mesajele scrise.
function loggerFals() {
  const mesaje = [];
  const copil = { info: (m, d) => mesaje.push([m, d]), debug() {}, warn: (m, d) => mesaje.push([m, d]), error: (m, d) => mesaje.push([m, d]) };
  return { mesaje, child: () => copil };
}

// Accesor fals pentru anunturi: numara apelurile.
function anunturiFalse() {
  const apeluri = { cautaPublice: 0, getPublicById: 0, vizualizari: 0 };
  let vizualizari = 10;
  return {
    apeluri,
    async numaraPublice() { return 1; },
    async cautaPublice() { apeluri.cautaPublice++; return [{ id: 1, titlu: 'Garsonieră' }]; },
    async getImagini() { return []; },
    async getPublicById(id) { apeluri.getPublicById++; return id === 1 ? { id: 1, titlu: 'Garsonieră', vizualizari } : null; },
    async inregistreazaVizualizare(id) { apeluri.vizualizari++; if (id !== 1) return null; vizualizari++; return vizualizari; },
    async getByIdSiProprietar(id) { return { id, stare: 'activ', proprietate: { stare: 'liber' } }; },
    async schimbaStare() {},
  };
}

const filtre = { q: '', oras: 'Suceava', pagina: 1, pe_pagina: 12, sort: 'noi' };

test('cautarea: a doua oara (aceleasi filtre, in alta ordine) vine din cache, fara baza de date', async () => {
  const anunturi = anunturiFalse();
  const s = new AnunturiPublice({ anuntAccessor: anunturi, proprietateAccessor: {}, cache: new Cache(), logger: loggerFals() });
  await s.cauta(filtre);
  await s.cauta({ sort: 'noi', pe_pagina: 12, pagina: 1, oras: 'Suceava', q: '' });
  assert.equal(anunturi.apeluri.cautaPublice, 1);
  await s.cauta({ ...filtre, oras: 'Iasi' }); // alte filtre = alta cheie
  assert.equal(anunturi.apeluri.cautaPublice, 2);
});

test('pagina anuntului: continutul din cache, dar vizualizarile se numara si se citesc la fiecare deschidere', async () => {
  const anunturi = anunturiFalse();
  const s = new AnunturiPublice({ anuntAccessor: anunturi, proprietateAccessor: {}, cache: new Cache(), logger: loggerFals() });
  const a = await s.unulPublic(1);
  const b = await s.unulPublic(1);
  assert.equal(anunturi.apeluri.getPublicById, 1, 'continutul s-a citit o singura data');
  assert.equal(anunturi.apeluri.vizualizari, 2, 'fiecare deschidere s-a numarat');
  assert.deepEqual([a.entitate.vizualizari, b.entitate.vizualizari], [11, 12]);
});

test('daca anuntul nu mai e public (desi era in cache), raspunsul e null si iese din cache', async () => {
  const anunturi = anunturiFalse();
  const cache = new Cache();
  const s = new AnunturiPublice({ anuntAccessor: anunturi, proprietateAccessor: {}, cache, logger: loggerFals() });
  cache.set('anunturi:public:7', { entitate: { id: 7, vizualizari: 0 }, imagini: [] }); // ramas in cache din greseala
  assert.equal(await s.unulPublic(7), null);
  assert.equal(cache.contine('anunturi:public:7'), false);
});

test('o modificare (proprietarul retrage anuntul) goleste anunturile din cache si se scrie in log', async () => {
  const anunturi = anunturiFalse();
  const cache = new Cache();
  const logger = loggerFals();
  const publice = new AnunturiPublice({ anuntAccessor: anunturi, proprietateAccessor: {}, cache, logger });
  const proprietar = new AnunturiProprietar({ anuntAccessor: anunturi, proprietateAccessor: {}, verificariPlan: {}, cache, logger });
  await publice.cauta(filtre);
  cache.set('planuri:proprietar', ['Gratuit']);
  await proprietar.retrage(5, 1);
  assert.deepEqual(cache.statistici().chei, ['planuri:proprietar'], 'doar anunturile s-au golit');
  await publice.cauta(filtre);
  assert.equal(anunturi.apeluri.cautaPublice, 2, 'dupa golire, cautarea merge din nou la baza de date');
  assert.deepEqual(logger.mesaje.find(([m]) => m === 'Anunt retras'), ['Anunt retras', { anunt: 1, proprietar: 5, stareVeche: 'activ' }]);
});
