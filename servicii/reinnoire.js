// Ce se intampla la finalul unui abonament: reinnoire automata (ca la Netflix / Spotify).
// Functie PURA: primeste abonamentul, planul lui si ziua de azi si intoarce O decizie. Nu citeste si nu scrie
// nimic in baza de date - asa se poate testa fiecare caz separat (test/reinnoire.test.js). Serviciul
// servicii/reinnoiri.js aplica decizia (plata simulata, abonamentul nou, emailurile prin evenimente).
//
// Reguli:
//  1. Cu cel mult ZILE_REAMINTIRE zile inainte de reinnoire, utilizatorul primeste O singura reamintire:
//     "pe <data> iti reinnoim planul X, Y lei" - sau, daca reinnoirea e oprita, "pe <data> treci pe Gratuit".
//  2. A doua zi dupa ultima zi a abonamentului:
//     - reinnoirea pornita + plan inca activ  -> abonament nou, acelasi plan si aceeasi perioada, pretul de acum;
//     - reinnoirea oprita SAU planul dezactivat de admin -> trece pe planul Gratuit al rolului lui;
//     - planurile gratuite se reinnoiesc mereu, fara plata si fara emailuri.
//  3. Daca exista deja o schimbare programata (downgrade ales de el), ea incepe exact atunci: nu facem nimic.
//  4. Serverul poate fi oprit cateva zile (laptopul inchis): noul abonament incepe tot a doua zi dupa cel vechi,
//     fara goluri. Daca insa a trecut o perioada intreaga, noul abonament incepe azi - nu taxam de mai multe ori
//     pentru lunile in care aplicatia nu a rulat.
const D = require('./date');

const ZILE_REAMINTIRE = 7;

// Pretul unei perioade dintr-un plan (lunar / anual), ca numar.
const pretPerioada = (plan, perioada) => Number(perioada === 'anual' ? plan.pret_anual : plan.pret_lunar);

// Planul e gratuit daca nu costa nimic pe nicio perioada.
const eGratuit = (plan) => Number(plan.pret_lunar) === 0 && Number(plan.pret_anual) === 0;

// Datele noului abonament: incepe in ziua reinnoirii sau azi, daca perioada aceea s-ar fi terminat deja.
function perioadaNoua(dataReinnoirii, perioada, azi) {
  let inceput = dataReinnoirii;
  if (D.sfarsitPerioada(inceput, perioada) < azi) inceput = azi;
  return { data_inceput: inceput, data_sfarsit: D.sfarsitPerioada(inceput, perioada) };
}

// abonament: { perioada, data_sfarsit ('AAAA-LL-ZZ'), reinnoire_automata, reamintire_trimisa }
// plan: planul abonamentului { id, nume, activ, pret_lunar, pret_anual }
// planGratuit: planul gratuit al rolului { id, nume } (sau null daca nu exista)
// areProgramat: exista deja un abonament ales de el care incepe dupa acesta
// Intoarce { actiune: 'nimic' | 'reaminteste' | 'reinnoieste' | 'gratuit', ... }
function decideReinnoirea({ abonament, plan, planGratuit, areProgramat, azi }) {
  if (areProgramat) return { actiune: 'nimic', motiv: 'programat' };

  const dataReinnoirii = D.adunaZile(abonament.data_sfarsit, 1);
  const gratuit = eGratuit(plan);
  // Se reinnoieste acelasi plan? Gratuitul mereu; un plan platit doar daca reinnoirea e pornita si planul inca exista.
  const acelasiPlan = gratuit || (abonament.reinnoire_automata && plan.activ);

  // Inca nu a venit ziua reinnoirii: eventual reamintirea.
  if (azi < dataReinnoirii) {
    const zile = D.zileIntre(azi, dataReinnoirii);
    if (gratuit || abonament.reamintire_trimisa || zile > ZILE_REAMINTIRE) return { actiune: 'nimic', motiv: 'devreme' };
    if (acelasiPlan) {
      return { actiune: 'reaminteste', tip: 'reinnoire', dataReinnoirii, plan: plan.nume, suma: pretPerioada(plan, abonament.perioada), perioada: abonament.perioada };
    }
    return { actiune: 'reaminteste', tip: 'expirare', dataReinnoirii, plan: plan.nume, planNou: planGratuit?.nume ?? null, motiv: plan.activ ? 'oprita' : 'plan_dezactivat' };
  }

  // A venit (sau a trecut) ziua reinnoirii.
  if (acelasiPlan) {
    return {
      actiune: 'reinnoieste',
      abonamentNou: { plan_id: plan.id, perioada: abonament.perioada, pret: pretPerioada(plan, abonament.perioada), ...perioadaNoua(dataReinnoirii, abonament.perioada, azi) },
    };
  }
  if (!planGratuit) return { actiune: 'nimic', motiv: 'fara_plan_gratuit' };
  return {
    actiune: 'gratuit',
    motiv: plan.activ ? 'oprita' : 'plan_dezactivat',
    abonamentNou: { plan_id: planGratuit.id, perioada: 'anual', pret: 0, ...perioadaNoua(dataReinnoirii, 'anual', azi) },
  };
}

module.exports = { decideReinnoirea, ZILE_REAMINTIRE, eGratuit, pretPerioada };
