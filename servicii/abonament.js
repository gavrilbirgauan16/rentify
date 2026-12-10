// Regulile pentru "Abonamentul meu" (proprietar SAU chirias), scrise O SINGURA DATA si folosite de pagini si de API.
// Fiecare rol isi alege DOAR planurile rolului lui; difera doar limitele afisate:
//   proprietar - proprietati active si anunturi publicate;   chirias - contactari de proprietari luna aceasta.
// Metodele primesc utilizatorul conectat: u = { id, rol } (din sesiune, niciodata din cerere).
// Regula de aur la bani: din cerere se citesc DOAR planul si perioada. Pretul, creditul si datele se calculeaza
// MEREU pe server, din baza de date (si la previzualizare, si din nou la plata) - servicii/schimbarePlan.js.
// Dependintele (accesorii, verificarile de plan) vin prin constructor, de la containerul DI.
const crypto = require('crypto');
const AbonamentViewModel = require('../models/AbonamentViewModel');
const PlanViewModel = require('../models/PlanViewModel');
const { calculeazaSchimbarea } = require('./schimbarePlan');
const D = require('./date');
const { PREFIXE } = require('./cache');
const Evenimente = require('./evenimente');
const { eGratuit, pretPerioada } = require('./reinnoire');

const lei = AbonamentViewModel.lei;
const ROLURI = ['proprietar', 'chirias']; // rolurile care au abonament

class Abonament {
  constructor({ abonamentAccessor, planAccessor, utilizatorAccessor, verificariPlan, cache, evenimente, logger }) {
    this.log = logger.child({ modul: 'abonament' });
    this.abonamente = abonamentAccessor;
    this.planuri = planAccessor;
    this.verificariPlan = verificariPlan;
    this.utilizatori = utilizatorAccessor;
    this.evenimente = evenimente; // chitanta pe email: serviciul doar publica plata, consumatorul trimite emailul
    this.cache = cache; // Singleton: aceeasi oferta de planuri pentru toate cererile (pana o schimba adminul)
  }

  // Oferta de planuri a unui rol, din cache (se citeste din baza de date cel mult o data la 10 minute;
  // adminul goleste "planuri:" cand schimba un plan).
  oferta(rol) {
    return this.cache.obtine(`${PREFIXE.PLANURI}${rol}`, () => this.planuri.getOferta(rol));
  }

  // Cat a folosit din plan, dupa rol: { proprietati, anunturi } sau { contactari }.
  async limite(u) {
    if (u.rol === 'chirias') return { contactari: await this.verificariPlan.situatieContactari(u.id) };
    const [proprietati, anunturi] = await Promise.all([
      this.verificariPlan.situatieProprietati(u.id),
      this.verificariPlan.situatieAnunturi(u.id),
    ]);
    return { proprietati, anunturi };
  }

  // Situatia completa: abonamentul curent, schimbarea programata, limitele folosite, planurile si istoricul.
  async situatie(u) {
    const azi = D.azi();
    const [curente, programate, istoric, toatePlanurile, limite] = await Promise.all([
      this.abonamente.getCurente([u.id], azi),
      this.abonamente.getProgramate(u.id, azi),
      this.abonamente.getByUtilizator(u.id),
      this.oferta(u.rol),
      this.limite(u),
    ]);
    const curent = curente[0] ? AbonamentViewModel.dinEntitate(curente[0]) : null;
    return {
      curent,
      programat: programate[0] ? AbonamentViewModel.dinEntitate(programate[0]) : null,
      // Planurile pe care le poate alege: doar cele active; planul lui apare chiar daca intre timp a fost dezactivat.
      planuri: toatePlanurile.filter((p) => p.activ || (curent && p.id === curent.plan_id)).map(PlanViewModel.dinEntitate),
      limite,
      istoric: istoric.map(AbonamentViewModel.dinEntitate),
      reinnoire: this.#reinnoire(curente[0], programate[0]),
    };
  }

  // Ce se intampla la finalul abonamentului curent (pentru comutatorul "Reinnoire automata" din pagina):
  // { gratuit, activa, data (ziua reinnoirii), suma, plan_disponibil }. Null daca nu are abonament in curs sau daca
  // are o schimbare programata (atunci pagina arata schimbarea, nu reinnoirea).
  #reinnoire(a, programat) {
    if (!a || programat) return null;
    const plan = a.plan_abonament;
    const data = D.adunaZile(D.dinDate(a.data_sfarsit), 1);
    if (eGratuit(plan)) return { gratuit: true, activa: true, data, suma: 0, plan_disponibil: true };
    return { gratuit: false, activa: a.reinnoire_automata && plan.activ, data, suma: pretPerioada(plan, a.perioada), plan_disponibil: plan.activ };
  }

  // Porneste / opreste reinnoirea automata a abonamentului curent. Intoarce { eroare } sau { reinnoire }.
  // Oprita = la final trece pe planul Gratuit (servicii/reinnoire.js); o poate porni din nou oricand pana atunci.
  async seteazaReinnoirea(u, activa) {
    if (typeof activa !== 'boolean') return { eroare: 'Trimite „activa”: true sau false.' };
    const azi = D.azi();
    const [curente, programate] = await Promise.all([this.abonamente.getCurente([u.id], azi), this.abonamente.getProgramate(u.id, azi)]);
    const a = curente[0];
    if (!a) return { eroare: 'Nu ai un abonament în curs.' };
    if (programate.length > 0) return { eroare: 'Ai deja o schimbare de plan programată. Renunță la ea dacă vrei să păstrezi planul actual.' };
    if (eGratuit(a.plan_abonament)) return { eroare: 'Planul gratuit se reînnoiește mereu, fără nicio plată.' };
    if (activa && !a.plan_abonament.activ) return { eroare: 'Planul tău nu mai este oferit, deci nu se poate reînnoi. Alege alt plan.' };

    await this.abonamente.seteazaReinnoirea(a.id, activa);
    this.log.info(activa ? 'Reinnoire automata pornita' : 'Reinnoire automata oprita', { utilizator: u.id, abonament: a.id });
    return { reinnoire: this.#reinnoire({ ...a, reinnoire_automata: activa }, null) };
  }

  // Verifica planul si perioada alese si calculeaza schimbarea (nu schimba nimic).
  // Intoarce { eroare } sau { plan, curent, calcul, perioada, curentId, azi }.
  async pregatesteSchimbarea(u, planIdBrut, perioadaBruta) {
    const planId = Number(planIdBrut);
    const perioada = String(perioadaBruta || '');
    const plan = Number.isInteger(planId) && planId > 0 ? await this.planuri.getById(planId) : null;
    // Doar planuri active, ale rolului lui (un proprietar nu poate alege un plan de chirias, oricare ar fi id-ul, si invers).
    if (!ROLURI.includes(u.rol) || !plan || !plan.activ || plan.rol.nume !== u.rol) return { eroare: 'Planul ales nu este disponibil.' };

    const azi = D.azi();
    const curente = await this.abonamente.getCurente([u.id], azi);
    const curent = curente[0] ? AbonamentViewModel.dinEntitate(curente[0]) : null;
    const calcul = calculeazaSchimbarea({
      curent: curent && {
        plan_id: curent.plan_id,
        plan_pret_lunar: curente[0].plan_abonament.pret_lunar,
        perioada: curent.perioada,
        pret: curent.pret,
        platit: curent.totalPlatit,
        credit_aplicat: curent.credit_aplicat,
        data_inceput: curent.data_inceput,
        data_sfarsit: curent.data_sfarsit,
      },
      planNou: plan,
      perioada,
      azi,
    });
    if (calcul.eroare) return { eroare: calcul.eroare };
    return { plan: PlanViewModel.dinEntitate(plan), curent, calcul, perioada, curentId: curente[0]?.id ?? null, azi };
  }

  // Executa schimbarea, cu plata SIMULATA (fara date de card). Totul se recalculeaza aici.
  // Intoarce { eroare } | { conflict: true } (abonamentul s-a schimbat intre timp) | { nou, plan, calcul, plata, mesaj }.
  async executaSchimbarea(u, planIdBrut, perioadaBruta) {
    const s = await this.pregatesteSchimbarea(u, planIdBrut, perioadaBruta);
    if (s.eroare) return { eroare: s.eroare };
    const { plan, calcul, perioada } = s;
    const abonamentNou = {
      plan_id: plan.id,
      perioada,
      pret: calcul.dePlata, // ce se plateste cash, dupa credit
      credit_aplicat: calcul.credit, // creditul adus; valoarea abonamentului = pret + credit_aplicat
      data_inceput: D.catreDate(calcul.data_inceput),
      data_sfarsit: D.catreDate(calcul.data_sfarsit),
      reinnoire_automata: true,
      stare: 'activ',
    };
    // Referinta arata ca plata e simulata si ce credit s-a scazut.
    const referinta = `SIMULAT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
      + (calcul.credit > 0 ? ` · credit ${lei(calcul.credit)}` : '');
    const plata = calcul.dePlata > 0 ? { suma: calcul.dePlata, metoda: 'card', referinta } : null;

    const nou = await this.abonamente.schimbaPlanul({
      utilizatorId: u.id, curentId: s.curentId, tip: calcul.tip, azi: s.azi, abonamentNou, plata,
    });
    if (!nou) return { conflict: true };

    const platit = plata ? ` Ai plătit ${lei(plata.suma)} (plată simulată).` : '';
    const mesaj = calcul.tip === 'downgrade'
      ? `Planul „${plan.nume}” începe pe ${D.afiseaza(calcul.data_inceput)}, după ce se termină planul actual.${platit}`
      : `Ai trecut pe planul „${plan.nume}”, începând de azi.${platit}`;
    this.log.info('Plan schimbat', {
      utilizator: u.id, rol: u.rol, plan: plan.id, perioada, tip: calcul.tip, platit: plata ? plata.suma : 0, credit: calcul.credit,
    });
    if (plata) await this.#publicaPlata(u, { plan: plan.nume, perioada, suma: plata.suma, referinta, data_inceput: calcul.data_inceput, data_sfarsit: calcul.data_sfarsit });
    return { nou, plan, calcul, plata, mesaj };
  }

  // Chitanta: evenimentul de plata (consumatorul lui trimite emailul). Daca emailul nu pleaca, plata ramane
  // valabila - magistrala de evenimente doar noteaza eroarea in log.
  async #publicaPlata(u, plata) {
    const om = await this.utilizatori.getPentruSesiune(u.id);
    if (!om) return;
    await this.evenimente.publica(Evenimente.PLATA_ABONAMENT, {
      utilizator: { id: om.id, email: om.email, prenume: om.prenume, rol: om.rol.nume }, ...plata, motiv: 'schimbare',
    });
  }

  // Renunta la schimbarea programata (inca neinceputa); platile ei se marcheaza rambursate. Intoarce cate s-au anulat.
  async anuleazaProgramate(u) {
    const anulate = await this.abonamente.anuleazaProgramate(u.id, D.azi());
    if (anulate > 0) this.log.info('Schimbare de plan programata anulata (cu rambursare)', { utilizator: u.id, anulate });
    return anulate;
  }
}

module.exports = Abonament;
module.exports.ROLURI = ROLURI;
