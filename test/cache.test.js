// Regulile cache-ului (servicii/cache.js): fara baza de date, cu o functie de incarcare care numara apelurile.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Cache = require('../servicii/cache');

// O "citire din baza de date" falsa, care tine minte de cate ori a fost chemata.
function citireFalsa(valoare) {
  const f = async () => {
    f.apeluri++;
    return valoare;
  };
  f.apeluri = 0;
  return f;
}

test('a doua cerere pentru aceeasi cheie vine din cache (fara a doua citire)', async () => {
  const cache = new Cache();
  const citeste = citireFalsa(['Gratuit', 'Premium']);
  assert.deepEqual(await cache.obtine('planuri:proprietar', citeste), ['Gratuit', 'Premium']);
  assert.deepEqual(await cache.obtine('planuri:proprietar', citeste), ['Gratuit', 'Premium']);
  assert.equal(citeste.apeluri, 1);
  assert.deepEqual(cache.statistici(), { gasite: 1, citite: 1, chei: ['planuri:proprietar'] });
});

test('dupa ce expira durata, se citeste din nou', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const cache = new Cache();
  const citeste = citireFalsa('date');
  await cache.obtine('k', citeste, { secunde: 60 });
  t.mock.timers.tick(59_000);
  await cache.obtine('k', citeste, { secunde: 60 });
  assert.equal(citeste.apeluri, 1, 'inca valabil la 59 de secunde');
  t.mock.timers.tick(1_000);
  await cache.obtine('k', citeste, { secunde: 60 });
  assert.equal(citeste.apeluri, 2, 'expirat la 60 de secunde');
});

test('stergeDupaPrefix goleste doar cheile cu acel prefix', async () => {
  const cache = new Cache();
  const planuri = citireFalsa('planuri');
  const orase = citireFalsa('orase');
  await cache.obtine('planuri:proprietar', planuri);
  await cache.obtine('planuri:chirias', planuri);
  await cache.obtine('orase', orase);
  assert.equal(cache.stergeDupaPrefix('planuri:'), 2);
  await cache.obtine('planuri:proprietar', planuri);
  await cache.obtine('orase', orase);
  assert.equal(planuri.apeluri, 3, 'planurile s-au citit din nou');
  assert.equal(orase.apeluri, 1, 'orasele au ramas in cache');
});

test('doua cereri simultane pentru aceeasi cheie fac o singura citire', async () => {
  const cache = new Cache();
  const citeste = citireFalsa(42);
  const [a, b] = await Promise.all([cache.obtine('k', citeste), cache.obtine('k', citeste)]);
  assert.equal(a, 42);
  assert.equal(b, 42);
  assert.equal(citeste.apeluri, 1);
});

test('o citire esuata nu ramane in cache (urmatoarea incearca din nou)', async () => {
  const cache = new Cache();
  let incercari = 0;
  const citeste = async () => {
    incercari++;
    if (incercari === 1) throw new Error('baza de date indisponibila');
    return 'ok';
  };
  await assert.rejects(cache.obtine('k', citeste), /indisponibila/);
  assert.equal(await cache.obtine('k', citeste), 'ok');
  assert.equal(incercari, 2);
});

test('metodele din laborator: set / get / contine / sterge / goleste', async () => {
  const cache = new Cache();
  assert.equal(cache.contine('anunturi:public:1'), false);
  assert.equal(await cache.get('anunturi:public:1'), undefined);
  cache.set('anunturi:public:1', { id: 1, titlu: 'Garsonieră' });
  cache.set('anunturi:public:2', { id: 2 });
  cache.set('planuri:chirias', ['Gratuit']);
  assert.equal(cache.contine('anunturi:public:1'), true);
  assert.deepEqual(await cache.get('anunturi:public:1'), { id: 1, titlu: 'Garsonieră' });
  assert.equal(cache.sterge('anunturi:public:1'), true);
  assert.equal(cache.contine('anunturi:public:1'), false);
  cache.goleste();
  assert.deepEqual(cache.statistici().chei, []);
});

test('set fara valoare (undefined) nu pune nimic in cache', () => {
  const cache = new Cache();
  cache.set('k', undefined);
  assert.equal(cache.contine('k'), false);
});

test('o valoare expirata nu mai e "continuta" si nu se mai da', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const cache = new Cache();
  cache.set('k', 'v', { secunde: 10 });
  t.mock.timers.tick(10_000);
  assert.equal(cache.contine('k'), false);
  assert.equal(await cache.get('k'), undefined);
});

test('cache-ul scrie in log ce vine din cache si ce vine din baza de date (nivel debug)', async () => {
  const randuri = [];
  const logger = { child: () => ({ debug: (m) => randuri.push(m), info: (m) => randuri.push(m) }) };
  const cache = new Cache({ logger });
  await cache.obtine('anunturi:public:5', async () => ({ id: 5 }));
  await cache.obtine('anunturi:public:5', async () => ({ id: 5 }));
  cache.stergeDupaPrefix('anunturi:');
  assert.deepEqual(randuri, ['din baza de date: anunturi:public:5', 'din cache: anunturi:public:5', 'golit: 1 intrare "anunturi:*"']);
});
