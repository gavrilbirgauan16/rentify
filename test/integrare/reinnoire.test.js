// Teste de integrare pentru reinnoirea automata: comutatorul din "Abonamentul meu" (PUT /api/abonament/reinnoire),
// chitanta pe email dupa plata si verificarea care reinnoieste / trece pe Gratuit (servicii/reinnoiri.js).
// Ruleaza cu: npm run test:integrare (pe baza rentify_test). Emailurile NU pleaca: posta.trimite e inlocuita in teste
// cu una care doar le tine minte (aplicatia ruleaza in acelasi proces cu testul).
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { pornesteAplicatia, Browser, creeazaUtilizator, unic } = require('./ajutor');
const { container } = require('../../infrastructura/container');
const posta = require('../../servicii/email');
const D = require('../../servicii/date');

const scop = container.createScope();
const planuri = scop.resolve('planAccessor');
const context = scop.resolve('context');

let aplicatie;
let plan; // 300 lei / luna, pentru proprietari
let trimise = []; // emailurile "trimise" in testul curent
before(async () => {
  aplicatie = await pornesteAplicatia();
  plan = await planuri.addEntity('proprietar', { nume: `Reinnoire ${unic()}`, pret_lunar: 300, pret_anual: 3000, activ: true, recomandat: false }, []);
});
after(() => aplicatie.opreste());
beforeEach((t) => {
  trimise = [];
  t.mock.method(posta, 'trimite', async (m) => { trimise.push(m); return true; });
});

async function conectat(rol = 'proprietar') {
  const cont = await creeazaUtilizator(rol);
  const b = new Browser(aplicatie.url);
  await b.conecteaza(cont.email, cont.parola);
  return { cont, b };
}
const comuta = (b, activa) => b.cere('PUT', '/api/abonament/reinnoire', { activa });
const reinnoirea = async (b) => (await b.get('/api/abonament')).date.reinnoire;

test('planul gratuit: se reinnoieste mereu, comutatorul nu se poate opri', async () => {
  const { b } = await conectat();
  const r = await reinnoirea(b);
  assert.equal(r.gratuit, true);
  assert.equal(r.suma, 0);
  const c = await comuta(b, false);
  assert.equal(c.status, 400);
  assert.match(c.date.eroare, /gratuit se reînnoiește mereu/);
});

test('dupa plata: chitanta pe email, iar reinnoirea e pornita, cu data si suma', async () => {
  const { cont, b } = await conectat();
  assert.equal((await b.post('/api/abonament/schimba', { plan: plan.id, perioada: 'lunar' })).status, 201);
  const chitanta = trimise.find((m) => m.catre === cont.email);
  assert.ok(chitanta, 'chitanta a fost trimisa');
  assert.match(chitanta.subiect, /^Chitanță Rentify: Reinnoire .*, 300 lei$/);
  assert.match(chitanta.text, /a fost înregistrată/);
  const r = await reinnoirea(b);
  assert.deepEqual(r, { gratuit: false, activa: true, data: D.adunaZile(D.sfarsitPerioada(D.azi(), 'lunar'), 1), suma: 300, plan_disponibil: true });
});

test('comutatorul: oprit / pornit, valori gresite refuzate', async () => {
  const { b } = await conectat();
  await b.post('/api/abonament/schimba', { plan: plan.id, perioada: 'lunar' });
  const oprita = await comuta(b, false);
  assert.equal(oprita.status, 200);
  assert.equal(oprita.date.reinnoire.activa, false);
  assert.equal((await reinnoirea(b)).activa, false, 'salvat in baza');
  assert.equal((await comuta(b, true)).date.reinnoire.activa, true);
  assert.equal((await comuta(b, 'nu')).status, 400);
  assert.equal((await b.cere('PUT', '/api/abonament/reinnoire', [])).status, 400);
});

test('cu o schimbare programata (downgrade), reinnoirea nu se mai poate comuta', async () => {
  const { b } = await conectat();
  await b.post('/api/abonament/schimba', { plan: plan.id, perioada: 'lunar' });
  const gratuit = await planuri.getGratuit('proprietar');
  assert.equal((await b.post('/api/abonament/schimba', { plan: gratuit.id, perioada: 'anual' })).status, 201); // programat
  assert.equal(await reinnoirea(b), null);
  assert.match((await comuta(b, true)).date.eroare, /schimbare de plan programată/);
});

test('fara autentificare: 401; fara tokenul CSRF: 403', async () => {
  assert.equal((await new Browser(aplicatie.url).cere('PUT', '/api/abonament/reinnoire', { activa: false })).status, 401);
  const { b } = await conectat();
  b.csrf = '';
  assert.equal((await comuta(b, false)).status, 403);
});

test('verificarea zilnica: abonamentul terminat ieri se reinnoieste (plata + chitanta), cel oprit trece pe Gratuit', async () => {
  const pornit = await conectat();
  const oprit = await conectat();
  for (const u of [pornit, oprit]) await u.b.post('/api/abonament/schimba', { plan: plan.id, perioada: 'lunar' });
  await comuta(oprit.b, false);
  // Mutam abonamentele in trecut: ultima zi = ieri.
  const ieri = D.adunaZile(D.azi(), -1);
  await context.abonament.updateMany({
    where: { utilizator_id: { in: [pornit.cont.id, oprit.cont.id] }, plan_id: plan.id },
    data: { data_inceput: D.catreDate(D.adunaZile(ieri, -29)), data_sfarsit: D.catreDate(ieri) },
  });
  trimise = [];

  const [r1, r2] = await Promise.all([1, 2].map(() => container.createScope().resolve('reinnoiri').ruleaza()));
  assert.ok(r1.reinnoite + r2.reinnoite >= 1 && r1.gratuit + r2.gratuit >= 1);

  const sp = (await pornit.b.get('/api/abonament')).date;
  assert.equal(sp.curent.plan_id, plan.id);
  assert.equal(sp.curent.data_inceput, D.azi(), 'perioada noua incepe azi');
  const plati = sp.istoric.flatMap((a) => a.plati).filter((p) => /^SIMULAT-REINNOIRE-/.test(p.referinta));
  assert.equal(plati.length, 1, 'o singura plata, desi au rulat doua verificari deodata');
  assert.equal((await oprit.b.get('/api/abonament')).date.curent.plan, 'Gratuit');

  const catre = (email) => trimise.filter((m) => m.catre === email).map((m) => m.subiect);
  assert.deepEqual(catre(pornit.cont.email).length, 1);
  assert.match(catre(pornit.cont.email)[0], /^Chitanță Rentify/);
  assert.deepEqual(catre(oprit.cont.email), ['Ai trecut pe planul „Gratuit”']);
});
