// Emailurile de abonament (servicii/consumatori/emailAbonament.js + servicii/emailuri.js): cine primeste, ce scrie
// si ca sunt abonate in container. Fara emailuri reale: posta.trimite e inlocuita cu una care doar tine minte.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Evenimente = require('../servicii/evenimente');
const posta = require('../servicii/email');
const emailAbonament = require('../servicii/consumatori/emailAbonament');
const { container } = require('../infrastructura/container');

const ANA = { id: 7, email: 'ana@exemplu.ro', prenume: 'Ana', rol: 'chirias' };

// Ruleaza consumatorul pentru un eveniment si intoarce emailurile "trimise".
async function trimise(t, eveniment, date) {
  const lista = [];
  t.mock.method(posta, 'trimite', async (m) => { lista.push(m); return true; });
  await emailAbonament.la[eveniment](date, container.createScope()); // fara RabbitMQ: chitanta pleaca direct
  return lista;
}

test('cele 3 evenimente de abonament au consumatorul de email', () => {
  const ev = container.resolve('evenimente');
  for (const nume of [Evenimente.PLATA_ABONAMENT, Evenimente.REINNOIRE_CURAND, Evenimente.ABONAMENT_EXPIRAT]) {
    assert.deepEqual(ev.consumatori(nume), ['email-abonament'], nume);
  }
});

test('chitanta: suma, perioada, referinta, linkul la abonamentul rolului; reinnoirea spune ca a fost automata', async (t) => {
  const plata = { utilizator: ANA, plan: 'Plus', perioada: 'lunar', suma: 20, referinta: 'SIMULAT-REINNOIRE-AB12CD34', data_inceput: '2027-01-16', data_sfarsit: '2027-02-15', motiv: 'reinnoire' };
  const [m] = await trimise(t, Evenimente.PLATA_ABONAMENT, plata);
  assert.equal(m.catre, 'ana@exemplu.ro');
  assert.equal(m.subiect, 'Chitanță Rentify: Plus, 20 lei');
  assert.match(m.text, /reînnoit automat pentru încă o lună/);
  assert.match(m.text, /Suma: 20 lei · Perioada: 16 ianuarie 2027 – 15 februarie 2027 · Referința: SIMULAT-REINNOIRE-AB12CD34/);
  assert.match(m.text, /\/chirias\/abonament/);
  assert.match(m.html, /Plată simulată/);
  const [s] = await trimise(t, Evenimente.PLATA_ABONAMENT, { ...plata, motiv: 'schimbare', utilizator: { ...ANA, rol: 'proprietar' } });
  assert.match(s.text, /Plata pentru planul „Plus” a fost înregistrată/);
  assert.match(s.text, /\/proprietar\/abonament/);
});

test('reamintirea: "se reinnoieste pe ..." cu suma, sau "se incheie" si trecerea pe Gratuit', async (t) => {
  const [r] = await trimise(t, Evenimente.REINNOIRE_CURAND, { utilizator: ANA, tip: 'reinnoire', dataReinnoirii: '2027-01-16', plan: 'Plus', suma: 20, perioada: 'lunar' });
  assert.equal(r.subiect, 'Abonamentul tău „Plus” se reînnoiește pe 16 ianuarie 2027');
  assert.match(r.text, /la prețul de 20 lei/);
  const [e] = await trimise(t, Evenimente.REINNOIRE_CURAND, { utilizator: ANA, tip: 'expirare', dataReinnoirii: '2027-01-16', plan: 'Plus', planNou: 'Gratuit', motiv: 'oprita' });
  assert.equal(e.subiect, 'Abonamentul tău „Plus” se încheie pe 15 ianuarie 2027');
  assert.match(e.text, /ai oprit reînnoirea automată/);
  assert.match(e.text, /Din 16 ianuarie 2027 vei trece pe planul „Gratuit”/);
});

test('trecerea pe Gratuit: planul vechi, motivul, fara plata', async (t) => {
  const [m] = await trimise(t, Evenimente.ABONAMENT_EXPIRAT, { utilizator: ANA, planVechi: 'Plus', planNou: 'Gratuit', motiv: 'plan_dezactivat', data_inceput: '2027-01-16' });
  assert.equal(m.subiect, 'Ai trecut pe planul „Gratuit”');
  assert.match(m.text, /„Plus” s-a încheiat \(planul nu mai este oferit\)/);
  assert.match(m.text, /Nu s-a retras nicio sumă/);
});

test('numele din email e escapat in HTML (fara cod strecurat prin prenume)', async (t) => {
  const [m] = await trimise(t, Evenimente.ABONAMENT_EXPIRAT, { utilizator: { ...ANA, prenume: '<b>Ana</b>' }, planVechi: 'Plus', planNou: 'Gratuit', motiv: 'oprita', data_inceput: '2027-01-16' });
  assert.ok(m.html.includes('&lt;b&gt;Ana&lt;/b&gt;') && !m.html.includes('<b>Ana</b>'));
});

test('fara adresa de email: nu trimite nimic', async (t) => {
  assert.deepEqual(await trimise(t, Evenimente.ABONAMENT_EXPIRAT, { utilizator: { ...ANA, email: null }, planVechi: 'Plus', planNou: 'Gratuit', motiv: 'oprita', data_inceput: '2027-01-16' }), []);
});
