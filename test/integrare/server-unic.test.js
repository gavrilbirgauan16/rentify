// Serverul unic: interfata React (client/dist), API-ul si panoul adminului pe acelasi port; adresele vechi ale
// paginilor EJS de utilizator redirectioneaza spre interfata React. Ruleaza cu: npm run test:integrare.
// Cere interfata construita (npm run build --prefix client); in CI se construieste inaintea acestor teste.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pornesteAplicatia, Browser, creeazaUtilizator } = require('./ajutor');

let aplicatie;
before(async () => { aplicatie = await pornesteAplicatia(); });
after(() => aplicatie.opreste());

const cere = (adresa, antete = { Accept: 'text/html' }) => fetch(aplicatie.url + adresa, { headers: antete, redirect: 'manual' });

test('orice pagina a interfetei primeste index.html (React Router alege pagina)', async () => {
  for (const adresa of ['/', '/cautare', '/intrare', '/cont', '/proprietar/anunturi', '/chirias/favorite', '/resetare/abc']) {
    const r = await cere(adresa);
    assert.equal(r.status, 200, adresa);
    assert.match(await r.text(), /<div id="root">/, adresa);
  }
});

test('fisierele interfetei: cele existente cu cache lung, cele lipsa -> 404 (nu index.html)', async () => {
  const index = await (await cere('/')).text();
  const js = index.match(/src="(\/assets\/[^"]+\.js)"/)[1];
  const r = await cere(js, {});
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control'), /immutable/);
  assert.equal((await cere('/assets/nu-exista.js', {})).status, 404);
});

test('API-ul si adminul raman ale lor: 404 JSON pe /api, redirectionare la /intrare pentru admin', async () => {
  const api = await cere('/api/nu-exista', { Accept: 'application/json' });
  assert.equal(api.status, 404);
  assert.match(api.headers.get('content-type'), /json/);
  const admin = await cere('/admin/anunturi');
  assert.equal(admin.status, 302);
  assert.equal(admin.headers.get('location'), `/intrare?de=${encodeURIComponent('/admin/anunturi')}`);
});

test('adresele vechi (EJS) duc la paginile React', async () => {
  for (const [vechi, nou] of [['/autentificare', '/intrare'], ['/cont/parola', '/cont'], ['/proprietar/anunturi/create', '/proprietar/anunturi/nou'], ['/proprietar/anunturi/7/edit', '/proprietar/anunturi/7']]) {
    const r = await cere(vechi);
    assert.equal(r.status, 301, vechi);
    assert.equal(r.headers.get('location'), nou, vechi);
  }
});

test('adminul se conecteaza prin API (ca din React) si vede panoul EJS', async () => {
  const cont = await creeazaUtilizator('admin');
  const b = new Browser(aplicatie.url);
  await b.conecteaza(cont.email, cont.parola);
  const panou = await b.get('/admin');
  assert.equal(panou.status, 200);
  assert.match(panou.date, /De rezolvat/);
});
