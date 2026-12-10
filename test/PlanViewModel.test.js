// Teste automate pentru PlanViewModel (planurile de abonament). Rulare: npm test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const PlanViewModel = require('../models/PlanViewModel');

const formularBun = () => ({ nume: 'Plus', pret_lunar: '20', pret_anual: '200', activ: 'on' });

test('un plan corect nu are erori', () => {
  assert.deepEqual(PlanViewModel.dinFormular(formularBun(), 'chirias').valideaza(), {});
});

test('plata anuala nu poate costa mai mult decat 12 luni', () => {
  assert.ok(PlanViewModel.dinFormular({ ...formularBun(), pret_anual: '241' }, 'chirias').valideaza().pret_anual);
  assert.equal(PlanViewModel.dinFormular({ ...formularBun(), pret_anual: '240' }, 'chirias').valideaza().pret_anual, undefined);
});

test('preturile negative sau lipsa sunt respinse', () => {
  const erori = PlanViewModel.dinFormular({ ...formularBun(), pret_lunar: '-1', pret_anual: '' }, 'chirias').valideaza();
  assert.ok(erori.pret_lunar);
  assert.ok(erori.pret_anual);
});

test('limita goala = nelimitat (fara rand in limita_plan); limita trebuie sa fie numar intreg', () => {
  const nelimitat = PlanViewModel.dinFormular({ ...formularBun(), limita_max_proprietati: '' }, 'proprietar');
  assert.deepEqual(nelimitat.catreLimite(), []);
  assert.ok(PlanViewModel.dinFormular({ ...formularBun(), limita_max_proprietati: '0' }, 'proprietar').valideaza().limita_max_proprietati);
  assert.ok(PlanViewModel.dinFormular({ ...formularBun(), limita_max_proprietati: '2.5' }, 'proprietar').valideaza().limita_max_proprietati);
  assert.deepEqual(PlanViewModel.dinFormular({ ...formularBun(), limita_max_proprietati: '3' }, 'proprietar').catreLimite(), [{ cheie: 'max_proprietati', valoare: 3 }]);
});

// Bug reparat: la salvarea unui plan, limitele se sterg si se refac DOAR din CARACTERISTICI.
// Daca o limita folosita de aplicatie lipsea de acolo, salvarea planului din admin o stergea fara sa se vada.
test('limita de anunturi active a proprietarului se pastreaza la salvarea planului', () => {
  const p = PlanViewModel.dinFormular({ ...formularBun(), limita_max_proprietati: '1', limita_max_anunturi_active: '1' }, 'proprietar');
  assert.deepEqual(p.valideaza(), {});
  assert.deepEqual(p.catreLimite(), [{ cheie: 'max_proprietati', valoare: 1 }, { cheie: 'max_anunturi_active', valoare: 1 }]);
  assert.ok(PlanViewModel.dinFormular({ ...formularBun(), limita_max_anunturi_active: '0' }, 'proprietar').valideaza().limita_max_anunturi_active);
});

test('fiecare limita verificata de aplicatie apare in CARACTERISTICI (altfel s-ar pierde la salvare)', () => {
  const chei = PlanViewModel.CARACTERISTICI.proprietar.map((c) => c.cheie);
  for (const cheie of ['max_proprietati', 'max_anunturi_active']) assert.ok(chei.includes(cheie), cheie);
});

test('oferta cinstita: un beneficiu care nu exista in aplicatie nu se salveaza, chiar daca vine din formular', () => {
  const p = PlanViewModel.dinFormular({ ...formularBun(), limita_sesizari: 'on', limita_raport_pdf: 'on' }, 'chirias');
  const limite = Object.fromEntries(p.catreLimite().map((l) => [l.cheie, l.valoare]));
  assert.deepEqual(limite, {}, 'doar contactarile, iar gol = nelimitat');
  assert.deepEqual(PlanViewModel.CARACTERISTICI.chirias.map((c) => c.cheie), ['max_contactari_luna']);
});

test('un plan inactiv nu poate fi recomandat', () => {
  assert.ok(PlanViewModel.dinFormular({ ...formularBun(), activ: undefined, recomandat: 'on' }, 'chirias').valideaza().recomandat);
});

test('cardul: pret, economie si ce include', () => {
  const p = PlanViewModel.dinEntitate({
    id: 2, nume: 'Standard', descriere: null, pret_lunar: 450, pret_anual: 4500, activ: true, recomandat: true,
    rol: { nume: 'proprietar' }, limita_plan: [{ cheie: 'max_proprietati', valoare: 3 }], _count: { abonament: 4 },
  });
  assert.equal(p.pretLunarAfisat, '450 lei');
  assert.equal(p.economieAnuala, '900 lei');
  assert.equal(p.abonati, 4);
  assert.ok(p.caracteristici.some((c) => c.text === 'Până la 3 proprietăți active' && c.inclus));
  assert.ok(p.caracteristici.some((c) => c.text === 'Anunțuri active nelimitate' && c.inclus)); // limita lipsa = nelimitat
  assert.ok(p.caracteristici.some((c) => c.text === 'Chitanță pe email la fiecare plată'), 'planul platit: chitanta');
  const gratuit = new PlanViewModel({ rol: 'chirias', pret_lunar: '0', pret_anual: '0', limite: { max_contactari_luna: '5' } });
  assert.equal(gratuit.esteGratuit, true);
  assert.deepEqual(gratuit.caracteristici.map((c) => c.text), ['Vezi toate anunțurile', '5 contactări de proprietari pe lună'],
    'gratuitul: fara chitanta / reinnoire (nu plateste nimic)');
});