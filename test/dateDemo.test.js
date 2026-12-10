// Verifica datele demo (prisma/date-demo.js) fara baza de date: ca seed-ul sa nu pice la o regula CHECK
// si ca fiecare cont demo sa respecte limitele planului lui (altfel demonstratia ar arata date „imposibile”).
const test = require('node:test');
const assert = require('node:assert');
const { PLANURI, PROPRIETARI, CHIRIASI, ADMIN } = require('../prisma/date-demo');
const ProprietateViewModel = require('../models/ProprietateViewModel');
const AnuntViewModel = require('../models/AnuntViewModel');

const plan = (rol, nume) => PLANURI[rol].find((p) => p.nume === nume);
const toateAnunturile = PROPRIETARI.flatMap((p) => p.proprietati.flatMap((pr) => pr.anunturi));

test('scara planurilor proprietarului: Gratuit 1/1, Basic 3/3, Standard 10/10, Premium nelimitat', () => {
  assert.deepStrictEqual(plan('proprietar', 'Gratuit').limite, { max_proprietati: 1, max_anunturi_active: 1 });
  assert.deepStrictEqual(plan('proprietar', 'Basic').limite, { max_proprietati: 3, max_anunturi_active: 3 });
  assert.deepStrictEqual(plan('proprietar', 'Standard').limite, { max_proprietati: 10, max_anunturi_active: 10 });
  assert.deepStrictEqual(plan('proprietar', 'Premium').limite, {});
  assert.deepStrictEqual(plan('chirias', 'Plus').limite, {});
});

test('emailurile demo sunt pe domeniul rezervat example.com (nu ajung la persoane reale)', () => {
  for (const u of [ADMIN, ...PROPRIETARI, ...CHIRIASI]) assert.match(u.email, /@example\.com$/);
});

test('fiecare proprietar demo respecta limitele planului sau (proprietati, anunturi active + in asteptare)', () => {
  for (const p of PROPRIETARI) {
    const limite = plan('proprietar', p.plan).limite;
    const ocupate = p.proprietati.flatMap((pr) => pr.anunturi).filter((a) => ['activ', 'in_asteptare'].includes(a.stare ?? 'activ'));
    if (limite.max_proprietati !== undefined) assert.ok(p.proprietati.length <= limite.max_proprietati, p.email);
    if (limite.max_anunturi_active !== undefined) assert.ok(ocupate.length <= limite.max_anunturi_active, p.email);
  }
});

test('proprietatile demo au valori permise', () => {
  for (const pr of PROPRIETARI.flatMap((p) => p.proprietati)) {
    assert.ok(ProprietateViewModel.TIPURI.includes(pr.tip), pr.denumire);
    assert.ok(pr.denumire.length <= 100 && pr.nr_camere >= 1 && pr.max_locatari >= 1, pr.denumire);
  }
});

test('anunturile demo respecta regulile din baza (CHECK-uri)', () => {
  for (const a of toateAnunturile) {
    assert.ok(AnuntViewModel.TIPURI.includes(a.tip), a.titlu);
    assert.ok(AnuntViewModel.STARI.includes(a.stare ?? 'activ'), a.titlu);
    assert.ok(a.titlu.length <= 120 && a.pret > 0, a.titlu);
    // motivul e obligatoriu DOAR la respins
    assert.strictEqual(Boolean(a.motiv_respingere), a.stare === 'respins', a.titlu);
    if (a.pret_o_persoana !== undefined) assert.ok(a.pret_o_persoana > 0 && a.pret_o_persoana < a.pret, a.titlu);
  }
  const titluri = toateAnunturile.map((a) => a.titlu);
  assert.strictEqual(new Set(titluri).size, titluri.length, 'titlurile trebuie sa fie unice (seed-ul cauta dupa titlu)');
});

test('locurile libere nu depasesc numarul maxim de locatari', () => {
  for (const pr of PROPRIETARI.flatMap((p) => p.proprietati)) {
    for (const a of pr.anunturi) if (a.locuri_libere !== undefined) assert.ok(a.locuri_libere <= pr.max_locatari, a.titlu);
  }
});

test('favoritele si contactarile chiriasilor sunt anunturi demo active, in limita planului', () => {
  const active = new Set(toateAnunturile.filter((a) => (a.stare ?? 'activ') === 'activ').map((a) => a.titlu));
  for (const c of CHIRIASI) {
    for (const t of [...c.favorite, ...c.contactari]) assert.ok(active.has(t), `${c.email}: ${t}`);
    const max = plan('chirias', c.plan).limite.max_contactari_luna;
    if (max !== undefined) assert.ok(c.contactari.length <= max, c.email);
  }
});
