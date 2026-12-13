// Teste de integrare pentru zona chiriasului: abonamentul (aceleasi reguli ca la proprietar, prin /api/abonament)
// si "Contactarile mele" (/api/contactari/luna). Ruleaza cu: npm run test:integrare (pe baza rentify_test).
// Un chirias nou are planul Gratuit al chiriasilor (5 contactari pe luna, din migrari).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pornesteAplicatia, Browser, creeazaUtilizator, creeazaProprietate, creeazaAnunt, unic } = require('./ajutor');
const { container } = require('../../infrastructura/container');
const scop = container.createScope();

const planuri = scop.resolve('planAccessor');
const anunturi = scop.resolve('anuntAccessor');

const planNou = (rol, pretLunar, limite = []) => planuri.addEntity(rol, {
  nume: `Test ${pretLunar} ${unic()}`, pret_lunar: pretLunar, pret_anual: pretLunar * 10, activ: true, recomandat: false,
}, limite);

let aplicatie;
let planChirias; // 30 lei / luna, 20 de contactari
let planProprietar;
before(async () => {
  aplicatie = await pornesteAplicatia();
  planChirias = await planNou('chirias', 30, [{ cheie: 'max_contactari_luna', valoare: 20 }]);
  planProprietar = await planNou('proprietar', 300, [{ cheie: 'max_proprietati', valoare: 3 }]);
});
after(() => aplicatie.opreste());

async function conectat(rol) {
  const cont = await creeazaUtilizator(rol);
  const b = new Browser(aplicatie.url);
  await b.conecteaza(cont.email, cont.parola);
  return { cont, b };
}

test('abonamentul chiriasului: Gratuit, limita de contactari, doar planurile chiriasilor', async () => {
  const { b } = await conectat('chirias');
  const r = await b.get('/api/abonament');
  assert.equal(r.status, 200);
  assert.equal(r.date.curent.plan, 'Gratuit');
  assert.deepEqual(r.date.limite, { contactari: { folosite: 0, maxim: 5, poate_adauga: true } });
  assert.ok(r.date.planuri.every((p) => Object.keys(p.limite).join() === 'max_contactari_luna'));
  const id = r.date.planuri.map((p) => p.id);
  assert.ok(id.includes(planChirias.id));
  assert.ok(!id.includes(planProprietar.id), 'planurile proprietarilor nu apar la chirias');
});

test('chiriasul trece pe un plan platit: upgrade cu plata simulata, limita noua de contactari', async () => {
  const { b } = await conectat('chirias');
  const p = await b.get(`/api/abonament/previzualizare?plan=${planChirias.id}&perioada=lunar`);
  assert.equal(p.status, 200);
  assert.equal(p.date.tip, 'upgrade');
  assert.equal(p.date.de_plata, 30);
  assert.deepEqual(p.date.plan.limite, { max_contactari_luna: 20 }); // limitele rolului lui, nu ale proprietarului
  const s = await b.post('/api/abonament/schimba', { plan: planChirias.id, perioada: 'lunar', pret: 0 }); // "pret" e ignorat
  assert.equal(s.status, 201);
  assert.equal(s.date.plata.suma, 30);
  assert.equal(s.date.plata.simulata, true);
  const dupa = await b.get('/api/abonament');
  assert.equal(dupa.date.curent.plan_id, planChirias.id);
  assert.equal(dupa.date.limite.contactari.maxim, 20);
});

test('fiecare rol doar planurile lui: chiriasul nu poate alege un plan de proprietar (si invers)', async () => {
  const { b: chirias } = await conectat('chirias');
  assert.equal((await chirias.get(`/api/abonament/previzualizare?plan=${planProprietar.id}&perioada=lunar`)).status, 400);
  assert.equal((await chirias.post('/api/abonament/schimba', { plan: planProprietar.id, perioada: 'lunar' })).status, 400);
  const { b: proprietar } = await conectat('proprietar');
  assert.equal((await proprietar.post('/api/abonament/schimba', { plan: planChirias.id, perioada: 'lunar' })).status, 400);
});

test('/api/abonament merge si pentru proprietar (limitele lui), dar nu pentru neconectati', async () => {
  const { b } = await conectat('proprietar');
  const r = await b.get('/api/abonament');
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.date.limite).sort(), ['anunturi', 'proprietati']);
  assert.equal((await new Browser(aplicatie.url).get('/api/abonament')).status, 401);
});

test('Contactarile mele: anuntul contactat apare cu telefonul; cand iese de pe site, telefonul dispare', async () => {
  const proprietar = await creeazaUtilizator('proprietar');
  const proprietate = await creeazaProprietate(proprietar.id);
  const anunt = await creeazaAnunt(proprietate.id);
  const { b } = await conectat('chirias');

  const gol = await b.get('/api/contactari/luna');
  assert.equal(gol.status, 200);
  assert.equal(gol.date.folosite, 0);
  assert.deepEqual(gol.date.lista, []);

  assert.equal((await b.post(`/api/anunturi/${anunt.id}/contact`)).status, 200);
  const r = await b.get('/api/contactari/luna');
  assert.equal(r.date.folosite, 1);
  assert.equal(r.date.ramase, 4);
  assert.equal(r.date.lista.length, 1);
  assert.equal(r.date.lista[0].anunt.id, anunt.id);
  assert.equal(r.date.lista[0].pe_site, true);
  assert.equal(r.date.lista[0].proprietar.telefon, '0711222333');

  await anunturi.schimbaStare(anunt.id, 'inactiv'); // proprietarul il retrage
  const dupa = await b.get('/api/contactari/luna');
  assert.equal(dupa.date.lista[0].pe_site, false);
  assert.equal(dupa.date.lista[0].proprietar, null, 'fara telefon pentru un anunt retras');
  assert.equal(dupa.date.folosite, 1, 'contactarea ramane numarata');
});

test('Contactarile mele sunt doar pentru chiriasi', async () => {
  const { b } = await conectat('proprietar');
  assert.equal((await b.get('/api/contactari/luna')).status, 403);
  assert.equal((await new Browser(aplicatie.url).get('/api/contactari/luna')).status, 401);
});
