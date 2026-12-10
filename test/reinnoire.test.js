// Reinnoirea automata a abonamentelor (servicii/reinnoire.js): ce se decide pentru un abonament intr-o anumita zi.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decideReinnoirea, ZILE_REAMINTIRE } = require('../servicii/reinnoire');

const PLUS = { id: 5, nume: 'Plus', activ: true, pret_lunar: '20', pret_anual: '200' };
const GRATUIT = { id: 4, nume: 'Gratuit', activ: true, pret_lunar: '0', pret_anual: '0' };

// Plus lunar, ultima zi 15 ianuarie 2027 -> se reinnoieste pe 16 ianuarie.
const plusLunar = (alte = {}) => ({ perioada: 'lunar', data_sfarsit: '2027-01-15', reinnoire_automata: true, reamintire_trimisa: false, ...alte });
const decide = (azi, { abonament = plusLunar(), plan = PLUS, planGratuit = GRATUIT, areProgramat = false } = {}) => (
  decideReinnoirea({ abonament, plan, planGratuit, areProgramat, azi }));

test('departe de final: nimic', () => {
  assert.equal(decide('2027-01-01').actiune, 'nimic');
});

test(`cu ${ZILE_REAMINTIRE} zile inainte: reamintire cu data, planul si suma`, () => {
  assert.equal(decide('2027-01-08').actiune, 'nimic', 'cu 8 zile inainte: inca nu');
  assert.deepEqual(decide('2027-01-09'), {
    actiune: 'reaminteste', tip: 'reinnoire', dataReinnoirii: '2027-01-16', plan: 'Plus', suma: 20, perioada: 'lunar',
  });
});

test('reamintirea pleaca o singura data (a doua verificare din aceeasi zi sau de a doua zi nu mai trimite)', () => {
  assert.equal(decide('2027-01-12', { abonament: plusLunar({ reamintire_trimisa: true }) }).actiune, 'nimic');
});

test('ultima zi a abonamentului: inca nu se reinnoieste (ziua e platita)', () => {
  assert.equal(decide('2027-01-15').actiune, 'reaminteste', 'doar reamintirea, daca n-a plecat');
  assert.equal(decide('2027-01-15', { abonament: plusLunar({ reamintire_trimisa: true }) }).actiune, 'nimic');
});

test('a doua zi dupa final: abonament nou, acelasi plan si perioada, pretul de acum', () => {
  assert.deepEqual(decide('2027-01-16'), {
    actiune: 'reinnoieste',
    abonamentNou: { plan_id: 5, perioada: 'lunar', pret: 20, data_inceput: '2027-01-16', data_sfarsit: '2027-02-15' },
  });
  const anual = decide('2027-01-16', { abonament: plusLunar({ perioada: 'anual' }) });
  assert.equal(anual.abonamentNou.pret, 200);
  assert.equal(anual.abonamentNou.data_sfarsit, '2028-01-15');
  assert.equal(decide('2027-01-16', { plan: { ...PLUS, pret_lunar: '25' } }).abonamentNou.pret, 25, 'adminul a scumpit planul');
});

test('serverul a fost oprit cateva zile: noul abonament incepe tot in ziua reinnoirii (fara goluri)', () => {
  const d = decide('2027-01-20');
  assert.equal(d.actiune, 'reinnoieste');
  assert.equal(d.abonamentNou.data_inceput, '2027-01-16');
});

test('serverul a fost oprit mai mult de o perioada: noul abonament incepe azi (o singura plata, nu mai multe)', () => {
  const d = decide('2027-03-10');
  assert.deepEqual([d.abonamentNou.data_inceput, d.abonamentNou.data_sfarsit], ['2027-03-10', '2027-04-09']);
});

test('reinnoirea oprita: reamintirea spune ca trece pe Gratuit, iar la final chiar trece pe Gratuit (anual, 0 lei)', () => {
  const oprita = plusLunar({ reinnoire_automata: false });
  assert.deepEqual(decide('2027-01-10', { abonament: oprita }), {
    actiune: 'reaminteste', tip: 'expirare', dataReinnoirii: '2027-01-16', plan: 'Plus', planNou: 'Gratuit', motiv: 'oprita',
  });
  assert.deepEqual(decide('2027-01-16', { abonament: oprita }), {
    actiune: 'gratuit', motiv: 'oprita',
    abonamentNou: { plan_id: 4, perioada: 'anual', pret: 0, data_inceput: '2027-01-16', data_sfarsit: '2028-01-15' },
  });
});

test('planul a fost dezactivat de admin: nu se mai poate reinnoi, trece pe Gratuit (chiar cu reinnoirea pornita)', () => {
  const d = decide('2027-01-16', { plan: { ...PLUS, activ: false } });
  assert.equal(d.actiune, 'gratuit');
  assert.equal(d.motiv, 'plan_dezactivat');
  assert.equal(decide('2027-01-10', { plan: { ...PLUS, activ: false } }).tip, 'expirare');
});

test('planul gratuit se reinnoieste mereu, fara reamintire (nu costa nimic)', () => {
  const gratuitAnual = { perioada: 'anual', data_sfarsit: '2027-01-15', reinnoire_automata: false, reamintire_trimisa: false };
  assert.equal(decide('2027-01-10', { abonament: gratuitAnual, plan: GRATUIT }).actiune, 'nimic');
  const d = decide('2027-01-16', { abonament: gratuitAnual, plan: GRATUIT });
  assert.equal(d.actiune, 'reinnoieste');
  assert.equal(d.abonamentNou.pret, 0);
  assert.equal(decide('2027-01-16', { abonament: gratuitAnual, plan: { ...GRATUIT, activ: false } }).actiune, 'reinnoieste',
    'chiar daca adminul l-a dezactivat: altfel utilizatorul ar ramane fara niciun plan');
});

test('o schimbare programata (downgrade ales de el) are prioritate: nici reamintire, nici reinnoire', () => {
  assert.equal(decide('2027-01-10', { areProgramat: true }).actiune, 'nimic');
  assert.equal(decide('2027-01-16', { areProgramat: true }).actiune, 'nimic');
});

test('fara plan gratuit pentru rol: nu inventam unul (nimic, cu motiv)', () => {
  assert.deepEqual(decide('2027-01-16', { abonament: plusLunar({ reinnoire_automata: false }), planGratuit: null }), { actiune: 'nimic', motiv: 'fara_plan_gratuit' });
});

test('reinnoirea dupa 31 ianuarie: februarie mai scurt nu strica perioada', () => {
  const d = decide('2027-02-01', { abonament: plusLunar({ data_sfarsit: '2027-01-31' }) });
  assert.deepEqual([d.abonamentNou.data_inceput, d.abonamentNou.data_sfarsit], ['2027-02-01', '2027-02-28']);
});
