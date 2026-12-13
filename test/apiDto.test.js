// Teste pentru DTO-urile API-ului (ce ajunge in JSON) si pentru citirea continutului unei cereri.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const PlanViewModel = require('../models/PlanViewModel');
const { catreDtoPlan } = require('../models/api/AbonamentDto');
const { catreLimita, catreLimitaCuPlan, catreContactari } = require('../models/api/LimitaDto');
const { catreDto: catreDtoProprietate, dinJson } = require('../models/api/ProprietateDto');
const { catreDtoSesiune, catreDtoProfil } = require('../models/api/UtilizatorDto');
const { corp } = require('../utils/http');

const plan = (rol, limite) => catreDtoPlan(new PlanViewModel({ id: 1, rol, nume: 'Test', pret_lunar: '30', pret_anual: '300', limite }));

test('planul: limitele sunt cele ale rolului, ca numere; null = nelimitat', () => {
  assert.deepEqual(plan('proprietar', { max_proprietati: '3' }).limite, { max_proprietati: 3, max_anunturi_active: null });
  assert.deepEqual(plan('chirias', { max_contactari_luna: '5' }).limite, { max_contactari_luna: 5 });
  assert.deepEqual(plan('chirias', { max_contactari_luna: '0' }).limite, { max_contactari_luna: 0 }); // 0 = niciuna, nu "nelimitat"
  assert.deepEqual(plan('chirias', {}).limite, { max_contactari_luna: null });
});

test('limita din plan: cu si fara numele planului', () => {
  const l = { plan: 'Basic', folosit: 1, maxim: 3, poateAdauga: true };
  assert.deepEqual(catreLimita(l), { folosite: 1, maxim: 3, poate_adauga: true });
  assert.deepEqual(catreLimitaCuPlan(l), { plan: 'Basic', folosite: 1, maxim: 3, poate_adauga: true });
});

test('contactarile ramase: niciodata negative, null la nelimitat', () => {
  assert.equal(catreContactari({ plan: 'Gratuit', folosit: 2, maxim: 5 }).ramase, 3);
  assert.equal(catreContactari({ plan: 'Gratuit', folosit: 7, maxim: 5 }).ramase, 0);
  assert.equal(catreContactari({ plan: 'Plus', folosit: 7, maxim: null }).ramase, null);
});

test('proprietatea din JSON: proprietar_id din cerere e ignorat', () => {
  const p = dinJson({ denumire: 'Casa', are_balcon: true, proprietar_id: 99 });
  assert.equal(p.proprietar_id, undefined);
  assert.equal(p.are_balcon, 'on');
  assert.equal(dinJson({ are_balcon: 'true' }).are_balcon, '');
});

test('proprietatea catre JSON: suprafata e numar, id-ul proprietarului nu apare', () => {
  const dto = catreDtoProprietate({ id: 1, denumire: 'Casa', suprafata_mp: '80.5', proprietar_id: 7, _count: { anunt: 2 } });
  assert.equal(dto.suprafata_mp, 80.5);
  assert.equal(dto.anunturi_active, 2);
  assert.ok(!('proprietar_id' in dto));
});

test('utilizatorul: parola nu ajunge niciodata in raspuns', () => {
  const u = { id: 1, email: 'a@example.com', prenume: 'Ana', nume: 'Pop', parola: 'amprenta', rol: { nume: 'chirias' } };
  for (const dto of [catreDtoSesiune(u), catreDtoProfil(u)]) {
    assert.ok(!JSON.stringify(dto).includes('amprenta'));
    assert.equal(dto.rol, 'chirias');
  }
});

test('continutul cererii: doar un obiect JSON; altfel {}', () => {
  assert.deepEqual(corp({ body: { a: 1 } }), { a: 1 });
  for (const body of [undefined, null, 'text', 5, [1, 2]]) assert.deepEqual(corp({ body }), {});
});
