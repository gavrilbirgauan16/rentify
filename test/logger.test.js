// Logurile (laboratorul 11, infrastructura/logger.js): fisier pe zi, randuri cu data, nivelul si modulul,
// erorile cu "stack trace"; in teste, logger-ul tace si nu creeaza fisiere.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { creeazaLogger } = require('../infrastructura/logger');

// Un dosar temporar, sters la final (testele nu lasa fisiere in proiect).
function dosarTemporar(t) {
  const dosar = fs.mkdtempSync(path.join(os.tmpdir(), 'rentify-loguri-'));
  t.after(() => fs.rmSync(dosar, { recursive: true, force: true }));
  return dosar;
}

// Logger-ul scrie asincron: asteptam sa termine, apoi citim fisierul zilei.
async function inchideSiCiteste(logger, dosar) {
  await new Promise((gata) => { logger.on('finish', gata); logger.end(); });
  await new Promise((gata) => setTimeout(gata, 100));
  const fisier = fs.readdirSync(dosar).find((f) => /^aplicatie-\d{4}-\d{2}-\d{2}\.log$/.test(f));
  return { fisier, text: fisier ? fs.readFileSync(path.join(dosar, fisier), 'utf8') : '' };
}

test('scrie in logs/aplicatie-AAAA-LL-ZZ.log: data, nivelul, modulul, mesajul si detaliile', async (t) => {
  const dosar = dosarTemporar(t);
  const logger = creeazaLogger({ dosar, tacut: false, consola: false });
  logger.child({ modul: 'anunturiAdmin' }).info('Anunt aprobat', { anunt: 12, admin: 1 });
  const { fisier, text } = await inchideSiCiteste(logger, dosar);
  assert.ok(fisier, 'fisierul zilei exista');
  assert.match(text, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} INFO {2}\[anunturiAdmin\] Anunt aprobat \{"anunt":12,"admin":1\}/m);
});

test('nivelul: cu "info", mesajele "debug" (ex. din cache / din baza de date) nu se scriu', async (t) => {
  const dosar = dosarTemporar(t);
  const logger = creeazaLogger({ dosar, tacut: false, consola: false, nivel: 'info' });
  logger.debug('din cache: anunturi:public:1');
  logger.warn('Conectare refuzata');
  const { text } = await inchideSiCiteste(logger, dosar);
  assert.doesNotMatch(text, /din cache/);
  assert.match(text, /WARN {2}\[aplicatie\] Conectare refuzata/);
});

test('o eroare se scrie cu "stack trace" (de unde a pornit), ca logger.Error(exception) din NLog', async (t) => {
  const dosar = dosarTemporar(t);
  const logger = creeazaLogger({ dosar, tacut: false, consola: false });
  const eroare = new Error('baza de date indisponibila');
  logger.child({ modul: 'http' }).error(`GET /api/anunturi: ${eroare.message}`, { stack: eroare.stack });
  const { text } = await inchideSiCiteste(logger, dosar);
  assert.match(text, /ERROR \[http\] GET \/api\/anunturi: baza de date indisponibila/);
  assert.match(text, /\n\s+at .*logger\.test\.js/);
});

test('in teste, logger-ul tace si nu creeaza niciun fisier', async (t) => {
  const dosar = dosarTemporar(t);
  const logger = creeazaLogger({ dosar }); // aici ruleaza "node --test": tacut implicit
  logger.error('nu trebuie sa apara nicaieri');
  await new Promise((gata) => { logger.on('finish', gata); logger.end(); });
  assert.deepEqual(fs.readdirSync(dosar), []);
});
