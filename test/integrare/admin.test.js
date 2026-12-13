// Teste de integrare pentru zona adminului (MVC cu EJS): toate listele se deschid, iar proprietatile si anunturile
// (cele doua entitati legate prin cheie straina) se adauga, se vad si se modifica din formulare.
// Ruleaza cu: npm run test:integrare.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pornesteAplicatia, Browser, creeazaUtilizator, creeazaProprietate, creeazaAnunt, unic, pozaPng } = require('./ajutor');
const context = require('../../src/Repository_CodeFirst/context');

let aplicatie;
let admin;
before(async () => {
  aplicatie = await pornesteAplicatia();
  const cont = await creeazaUtilizator('admin');
  admin = new Browser(aplicatie.url);
  await admin.conecteaza(cont.email, cont.parola);
});
after(() => aplicatie.opreste());

// Trimite un formular, ca butonul "Salveaza" (cu poze, daca exista). Nu urmeaza redirectionarea: 302 = salvat.
async function trimiteFormular(adresa, campuri, poze = []) {
  const fd = poze.length || adresa.includes('/anunturi/') ? new FormData() : new URLSearchParams();
  for (const [nume, valoare] of Object.entries(campuri)) fd.append(nume, String(valoare));
  for (const p of poze) fd.append('imagini', new Blob([p.continut], { type: p.tip }), p.nume);
  const r = await fetch(aplicatie.url + adresa, {
    method: 'POST', body: fd, redirect: 'manual', headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
  });
  return { status: r.status, text: await r.text() };
}

test('toate sectiunile adminului se deschid', async () => {
  for (const adresa of ['', '/proprietati', '/anunturi', '/planuri', '/abonamente', '/utilizatori', '/jurnal', '/cautare?q=test',
    '/proprietati/create', '/anunturi/create']) {
    assert.equal((await admin.get(`/admin${adresa}`)).status, 200, `/admin${adresa}`);
  }
});

test('proprietate: adaugare (cu proprietarul ales din lista), detalii, modificare, date gresite', async () => {
  const proprietar = await creeazaUtilizator('proprietar');
  const date = {
    denumire: `Casa ${unic()}`, tip: 'apartament', stare: 'liber', judet: 'Suceava', oras: 'Suceava', zona: 'Centru',
    nr_camere: 2, max_locatari: 3, suprafata_mp: 55, proprietar_id: proprietar.id,
  };
  assert.equal((await trimiteFormular('/admin/proprietati/create', date)).status, 302);
  const p = await context.proprietate.findFirst({ where: { denumire: date.denumire } });
  assert.equal(p.proprietar_id, proprietar.id);
  assert.ok((await admin.get(`/admin/proprietati/${p.id}`)).date.includes(date.denumire));

  assert.equal((await trimiteFormular(`/admin/proprietati/${p.id}/edit`, { ...date, nr_camere: 4 })).status, 302);
  assert.equal((await context.proprietate.findUnique({ where: { id: p.id } })).nr_camere, 4);

  const gresit = await trimiteFormular('/admin/proprietati/create', { ...date, denumire: '' });
  assert.equal(gresit.status, 400); // formularul reapare, cu erorile
});

test('anunt: adaugare cu o poza, modificare cu stergerea pozei, date gresite', async () => {
  const proprietar = await creeazaUtilizator('proprietar');
  const proprietate = await creeazaProprietate(proprietar.id);
  const date = { proprietate_id: proprietate.id, titlu: `Anunt ${unic()}`, tip: 'inchiriere', stare: 'inactiv', pret: 1200, moneda: 'RON' };

  assert.equal((await trimiteFormular('/admin/anunturi/create', date, [pozaPng('fata.png')])).status, 302);
  const a = await context.anunt.findFirst({ where: { titlu: date.titlu } });
  assert.equal(a.proprietate_id, proprietate.id);
  const pagina = (await admin.get(`/admin/anunturi/${a.id}/edit`)).date;
  const idPoza = pagina.match(/name="sterge_imagini" value="(\d+)"/)?.[1];
  assert.ok(idPoza, 'poza incarcata apare in formularul de modificare');

  assert.equal((await trimiteFormular(`/admin/anunturi/${a.id}/edit`, { ...date, pret: 1300, sterge_imagini: idPoza })).status, 302);
  assert.equal(Number((await context.anunt.findUnique({ where: { id: a.id } })).pret), 1300);
  assert.ok(!(await admin.get(`/admin/anunturi/${a.id}/edit`)).date.includes('name="sterge_imagini"'));

  const gresit = await trimiteFormular('/admin/anunturi/create', { ...date, titlu: '' });
  assert.equal(gresit.status, 400);
});

test('paginile de detalii si de modificare se deschid; un id gresit da 404', async () => {
  const proprietar = await creeazaUtilizator('proprietar');
  const proprietate = await creeazaProprietate(proprietar.id);
  const anunt = await creeazaAnunt(proprietate.id);
  for (const adresa of [`/proprietati/${proprietate.id}`, `/proprietati/${proprietate.id}/edit`, `/anunturi/${anunt.id}`, `/utilizatori/${proprietar.id}`]) {
    assert.equal((await admin.get(`/admin${adresa}`)).status, 200, adresa);
  }
  assert.equal((await admin.get('/admin/anunturi/abc')).status, 404);
  assert.equal((await admin.get('/admin/proprietati/999999')).status, 404);
});
