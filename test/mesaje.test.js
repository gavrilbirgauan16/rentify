// Laboratorul 13: comenzile (servicii/comenzi.js), legatura cu RabbitMQ (infrastructura/mesaje.js) si consumatorul
// care trimite evenimentele mai departe. Fara broker real si fara emailuri reale: RabbitMQ e inlocuit cu un obiect
// care doar tine minte ce i s-a trimis. Comportamentul cu brokerul adevarat e descris in docs/laborator13.md.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const posta = require('../servicii/email');
const ExpeditorComenzi = require('../servicii/comenzi');
const { COMENZI, COZI, trimiteChitanta, executa } = ExpeditorComenzi;
const Mesaje = require('../infrastructura/mesaje');
const { SCHIMBURI } = Mesaje;
const anuntaInstantele = require('../servicii/consumatori/anuntaInstantele');
const Evenimente = require('../servicii/evenimente');
const { container } = require('../infrastructura/container');

const TACUT = { child: () => ({ info() {}, warn() {}, error() {}, debug() {} }) };
const PLATA = {
  utilizator: { id: 7, email: 'ana@exemplu.ro', prenume: 'Ana', rol: 'chirias' },
  plan: 'Plus', perioada: 'lunar', suma: 20, referinta: 'SIMULAT-AB12CD34',
  data_inceput: '2027-01-16', data_sfarsit: '2027-02-15', motiv: 'schimbare',
};

// Un "RabbitMQ" de proba: disponibil sau nu, tine minte mesajele.
function brokerFals(disponibil) {
  const trimise = [];
  return {
    trimise,
    trimiteComanda: async (coada, comanda) => { if (disponibil) trimise.push({ coada, comanda }); return disponibil; },
    publicaEveniment: async (schimb, ev) => { if (disponibil) trimise.push({ schimb, ev }); return disponibil; },
  };
}

test('comanda TrimiteChitanta: nume la imperativ, id din referinta platii, doar datele de care are nevoie Worker-ul', () => {
  const c = trimiteChitanta(PLATA);
  assert.equal(c.tip, 'TrimiteChitanta');
  assert.equal(c.tip, COMENZI.TRIMITE_CHITANTA);
  assert.equal(c.id, 'chitanta-SIMULAT-AB12CD34');
  assert.deepEqual(c.utilizator, { email: 'ana@exemplu.ro', prenume: 'Ana', rol: 'chirias' }); // fara id-ul din baza
  assert.equal(c.plata.suma, 20);
  assert.equal(c.plata.utilizator, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(c)), c, 'trece prin JSON (prin coada) fara sa se schimbe');
});

test('executa: chitanta pleaca pe email; o comanda necunoscuta e o eroare (ajunge in DLQ, nu se pierde)', async (t) => {
  const trimise = [];
  t.mock.method(posta, 'trimite', async (m) => { trimise.push(m); return true; });
  assert.equal(await executa(trimiteChitanta(PLATA)), true);
  assert.equal(trimise[0].catre, 'ana@exemplu.ro');
  assert.equal(trimise[0].subiect, 'Chitanță Rentify: Plus, 20 lei');
  assert.match(trimise[0].text, /Referința: SIMULAT-AB12CD34/);
  await assert.rejects(() => executa({ tip: 'StergeTot' }), /Comanda necunoscuta: StergeTot/);
});

test('cu RabbitMQ disponibil, comanda merge in coada "comenzi.email" si NU se trimite emailul aici', async (t) => {
  const posta1 = t.mock.method(posta, 'trimite', async () => true);
  const broker = brokerFals(true);
  const rezultat = await new ExpeditorComenzi({ mesaje: broker, logger: TACUT }).trimite(COZI.EMAIL, trimiteChitanta(PLATA));
  assert.equal(rezultat, 'coada');
  assert.equal(broker.trimise[0].coada, 'comenzi.email');
  assert.equal(broker.trimise[0].comanda.tip, 'TrimiteChitanta');
  assert.equal(posta1.mock.callCount(), 0, 'emailul il trimite Worker-ul');
});

test('fara RabbitMQ (varianta A), comanda se executa pe loc: chitanta pleaca oricum', async (t) => {
  const posta1 = t.mock.method(posta, 'trimite', async () => true);
  const rezultat = await new ExpeditorComenzi({ mesaje: brokerFals(false), logger: TACUT }).trimite(COZI.EMAIL, trimiteChitanta(PLATA));
  assert.equal(rezultat, 'direct');
  assert.equal(posta1.mock.callCount(), 1);
});

test('legatura fara adresa (RABBITMQ_URL lipsa): nu se conecteaza si nu trimite nimic, fara erori', async () => {
  const m = new Mesaje({}, null);
  await m.porneste();
  assert.equal(m.configurat, false);
  assert.equal(m.activ, false);
  assert.equal(await m.trimiteComanda(COZI.EMAIL, { tip: 'TrimiteChitanta' }), false);
  assert.equal(await m.publicaEveniment(SCHIMBURI.EVENIMENTE_ANUNTURI, { tip: 'AnuntAprobat' }), false);
  await m.inchide();
});

test('legatura configurata, dar inca neconectata: trimiterea intoarce false (comanda se executa direct)', async () => {
  const m = new Mesaje({}, 'amqp://guest:guest@localhost:5672'); // fara porneste(): nicio conexiune
  assert.equal(m.configurat, true);
  assert.equal(m.activ, false);
  assert.equal(await m.trimiteComanda(COZI.EMAIL, { tip: 'TrimiteChitanta' }), false);
});

test('numele cozilor si al exchange-urilor (le folosesc la fel aplicatia si Worker-ul)', () => {
  assert.deepEqual(COZI, { EMAIL: 'comenzi.email', EMAIL_ESUATE: 'comenzi.email.esuate' });
  assert.deepEqual(SCHIMBURI, { EMAIL_ESUATE: 'comenzi.email.dlx', EVENIMENTE_ANUNTURI: 'evenimente.anunturi' });
});

test('coada de email si DLQ-ul: durabile, iar cea principala trimite mesajele respinse catre DLX', async () => {
  const pasi = [];
  const canal = new Proxy({}, { get: (_, nume) => async (...arg) => { pasi.push([nume, ...arg]); } });
  await Mesaje.declaraCoadaEmail(canal);
  assert.deepEqual(pasi, [
    ['assertExchange', 'comenzi.email.dlx', 'fanout', { durable: true }],
    ['assertQueue', 'comenzi.email.esuate', { durable: true }],
    ['bindQueue', 'comenzi.email.esuate', 'comenzi.email.dlx', ''],
    ['assertQueue', 'comenzi.email', { durable: true, arguments: { 'x-dead-letter-exchange': 'comenzi.email.dlx' } }],
  ]);
});

test('consumatorul "anunta-instantele" trimite prin fanout doar id-ul anuntului si ce s-a intamplat', async () => {
  const broker = brokerFals(true);
  const scop = { resolve: (nume) => (nume === 'mesaje' ? broker : null) };
  const ev = { anunt: { id: 12, titlu: 'Garsonieră' }, proprietar: { email: 'ana@exemplu.ro' }, admin: { id: 3 } };
  await anuntaInstantele.la[Evenimente.ANUNT_APROBAT](ev, scop);
  await anuntaInstantele.la[Evenimente.ANUNT_RESPINS]({ ...ev, motiv: 'poze' }, scop);
  assert.deepEqual(broker.trimise, [
    { schimb: 'evenimente.anunturi', ev: { tip: 'AnuntAprobat', anuntId: 12 } },
    { schimb: 'evenimente.anunturi', ev: { tip: 'AnuntRespins', anuntId: 12 } },
  ]);
  assert.equal(anuntaInstantele.prioritate, 0, 'ruleaza primul');
});

test('in container: o singura conexiune RabbitMQ si un singur expeditor de comenzi (Singleton)', () => {
  assert.equal(container.resolve('mesaje'), container.createScope().resolve('mesaje'));
  assert.equal(container.resolve('comenzi'), container.createScope().resolve('comenzi'));
  assert.equal(container.resolve('comenzi').mesaje, container.resolve('mesaje'));
});
