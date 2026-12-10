// Planificatorul (infrastructura/planificator.js): porneste verificarea singur, o repeta, nu suprapune doua
// verificari si nu cade daca una esueaza. Cu un container fals si intervale de cateva milisecunde.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pornestePlanificatorul } = require('../infrastructura/planificator');

const asteapta = (ms) => new Promise((r) => setTimeout(r, ms));

// Container fals: fiecare verificare cere un scope nou si serviciul "reinnoiri" din el.
function containerFals(ruleaza) {
  const s = { scopuri: 0, rulari: 0 };
  s.container = { createScope: () => { s.scopuri++; return { resolve: () => ({ ruleaza: async () => { s.rulari++; return ruleaza(); } }) }; } };
  return s;
}
function loggerFals() {
  const erori = [];
  return { erori, child: () => ({ info() {}, error: (m) => erori.push(m) }) };
}

test('prima verificare dupa intarziere, apoi repetata; fiecare intr-un scope nou', async () => {
  const s = containerFals(async () => ({ verificate: 0 }));
  const p = pornestePlanificatorul({ container: s.container, logger: loggerFals(), intarziere: 5, interval: 20 });
  // Asteptam pana la 3 rulari (cel mult 2 secunde), NU un timp fix: cand toate testele ruleaza deodata,
  // calculatorul e ocupat si cronometrele intarzie (cu 60 ms fixe testul pica uneori fara motiv).
  for (const limita = Date.now() + 2000; s.rulari < 3 && Date.now() < limita;) await asteapta(5);
  p.opreste();
  assert.ok(s.rulari >= 3, `a rulat de ${s.rulari} ori`);
  assert.equal(s.scopuri, s.rulari);
  const dupaOprire = s.rulari;
  await asteapta(40);
  assert.equal(s.rulari, dupaOprire, 'dupa opreste() nu mai ruleaza');
});

test('doua declansari deodata: o singura verificare (a doua o asteapta pe prima)', async () => {
  const s = containerFals(async () => { await asteapta(30); return { verificate: 1 }; });
  const p = pornestePlanificatorul({ container: s.container, logger: loggerFals(), intarziere: 10000, interval: 10000 });
  const [a, b] = await Promise.all([p.verifica(), p.verifica()]);
  p.opreste();
  assert.equal(s.rulari, 1);
  assert.deepEqual(a, b);
});

test('o verificare care esueaza (ex. baza de date oprita) se scrie in log, iar planificatorul merge mai departe', async () => {
  let prima = true;
  const s = containerFals(async () => { if (prima) { prima = false; throw new Error('baza de date indisponibila'); } return { verificate: 0 }; });
  const logger = loggerFals();
  const p = pornestePlanificatorul({ container: s.container, logger, intarziere: 10000, interval: 10000 });
  assert.equal(await p.verifica(), null);
  assert.deepEqual(await p.verifica(), { verificate: 0 });
  p.opreste();
  assert.match(logger.erori[0], /baza de date indisponibila/);
});
