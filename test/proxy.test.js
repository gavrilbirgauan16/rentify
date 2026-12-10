// Aplicatia in spatele unui proxy invers (IIS, laboratorul 8 - vezi deploy/iis/): setarile din config/index.js si
// adresa vizitatorului folosita la limitarea cererilor (middleware/limitaCereri.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const express = require('express');
const { retineAdresaClientului, cheiaClientului } = require('../middleware/limitaCereri');

// Setarile se citesc o singura data, la incarcare: fiecare caz intr-un proces separat, fara .env-ul calculatorului.
function setari(envInPlus) {
  const r = spawnSync(process.execPath, ['-e',
    'const c = require("./config"); console.log(JSON.stringify({ trustProxy: c.trustProxy, adresaPublica: c.adresaPublica }))'], {
    cwd: path.join(__dirname, '..'),
    encoding: 'utf8',
    env: {
      ...process.env,
      DOTENV_CONFIG_PATH: path.join(__dirname, 'nu-exista.env'),
      DATABASE_URL: 'postgresql://x:y@localhost:5432/rentify_test',
      SESSION_SECRET: 'o-cheie-de-test-suficient-de-lunga-0123456789',
      API_KEY: 'o-cheie-api-de-test-suficient-de-lunga-0123456789',
      NODE_ENV: '',
      ADRESA_PUBLICA: '',
      ...envInPlus,
    },
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim());
}

test('pe calculator: se are incredere doar intr-un proxy de pe acelasi calculator (IIS)', () => {
  assert.equal(setari({ NODE_ENV: 'development' }).trustProxy, 'loopback');
});

test('pe server (production): un singur proxy HTTPS in fata', () => {
  assert.equal(setari({ NODE_ENV: 'production' }).trustProxy, 1);
});

test('ADRESA_PUBLICA: fara "/" la final; lipsa = null (serverul foloseste localhost:PORT)', () => {
  assert.equal(setari({ ADRESA_PUBLICA: 'http://proiect-mvc-demo.com/' }).adresaPublica, 'http://proiect-mvc-demo.com');
  assert.equal(setari({}).adresaPublica, null);
});

// O mini-aplicatie care raspunde cu cheia dupa care s-ar numara cererile clientului.
function cheiaVazuta(trustProxy, antete) {
  const app = express();
  app.set('trust proxy', trustProxy);
  app.use(retineAdresaClientului);
  app.get('/', (req, res) => res.json({ cheie: cheiaClientului(req) }));
  return new Promise((gata, esec) => {
    const server = app.listen(0, '127.0.0.1', async () => {
      try {
        const r = await fetch(`http://127.0.0.1:${server.address().port}/`, { headers: antete });
        gata((await r.json()).cheie);
      } catch (e) { esec(e); } finally { server.close(); }
    });
  });
}

test('prin IIS (cerere de la 127.0.0.1 cu X-Forwarded-For): se numara dupa adresa reala a vizitatorului', async () => {
  assert.equal(await cheiaVazuta('loopback', { 'x-forwarded-for': '203.0.113.7' }), '203.0.113.7');
});

test('fara proxy de incredere, X-Forwarded-For e ignorat (nu se poate ocoli limita schimband antetul)', async () => {
  assert.equal(await cheiaVazuta(false, { 'x-forwarded-for': '203.0.113.7' }), '127.0.0.1');
});
