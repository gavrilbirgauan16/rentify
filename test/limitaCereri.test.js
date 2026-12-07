// Limitarea cererilor (middleware/limitaCereri.js): o cerere al carei client a inchis deja conexiunea (req.ip gol)
// nu mai opreste serverul cu eroare, si TOT se numara (nu poti ocoli limita anuland cererile).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { limitaCereri, retineAdresaClientului } = require('../middleware/limitaCereri');

// O aplicatie mica: adresa retinuta la inceput, apoi "conexiunea se inchide" (req.ip dispare), apoi limitatorul.
function aplicatie(limit) {
  const app = express();
  app.use(retineAdresaClientului);
  app.use((req, res, next) => {
    Object.defineProperty(req, 'ip', { get: () => undefined }); // ca dupa o cerere anulata de browser
    next();
  });
  app.use(limitaCereri({ windowMs: 60 * 1000, limit }));
  app.get('/', (req, res) => res.json({ ok: true }));
  const erori = [];
  app.use((err, req, res, next) => { erori.push(err); res.status(500).end(); });
  return { app, erori };
}

async function cuServer(app, lucru) {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    return await lucru(`http://localhost:${server.address().port}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

test('fara adresa IP in momentul limitarii: raspuns normal, fara eroare, cu antetul RateLimit', async () => {
  const { app, erori } = aplicatie(5);
  await cuServer(app, async (url) => {
    const r = await fetch(url);
    assert.equal(r.status, 200);
    assert.ok(r.headers.get('ratelimit'), 'antetul standard RateLimit (draft-8)');
  });
  assert.deepEqual(erori, []);
});

test('cererile fara adresa IP tot se numara: dupa limita vine 429', async () => {
  const { app, erori } = aplicatie(2);
  await cuServer(app, async (url) => {
    const coduri = [];
    for (let i = 0; i < 3; i++) coduri.push((await fetch(url)).status);
    assert.deepEqual(coduri, [200, 200, 429]);
  });
  assert.deepEqual(erori, []);
});
