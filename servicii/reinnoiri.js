// Verificarea zilnica a abonamentelor: aplica deciziile din servicii/reinnoire.js (reamintire, reinnoire cu plata
// simulata, trecere pe Gratuit). Serverul o porneste singur, de cateva ori pe zi (infrastructura/planificator.js).
//
// Serviciul NU trimite emailuri: doar publica evenimente (PLATA_ABONAMENT, REINNOIRE_CURAND, ABONAMENT_EXPIRAT),
// iar consumatorii lor (ex. emailul) reactioneaza separat - aceeasi decuplare ca la moderarea anunturilor.
//
// Sigur la repetare (idempotent): verificarea poate rula de oricate ori pe zi, chiar de doua ori deodata -
//  - reamintirea se noteaza in baza INAINTE de email, conditionat ("doar daca nu era notata"), deci pleaca o data;
//  - reinnoirea verifica in tranzactie ca abonamentul e tot ultimul, deci nu se plateste de doua ori.
// O eroare la un abonament nu le opreste pe celelalte: se scrie in log si se trece la urmatorul.
const crypto = require('crypto');
const { decideReinnoirea, ZILE_REAMINTIRE } = require('./reinnoire');
const Evenimente = require('./evenimente');
const D = require('./date');

class Reinnoiri {
  constructor({ abonamentAccessor, planAccessor, evenimente, logger }) {
    this.abonamente = abonamentAccessor;
    this.planuri = planAccessor;
    this.evenimente = evenimente;
    this.log = logger.child({ modul: 'reinnoiri' });
  }

  // Verifica toate abonamentele care se termina in urmatoarele ZILE_REAMINTIRE zile (sau s-au terminat deja).
  // Intoarce ce s-a facut: { verificate, reamintiri, reinnoite, gratuit, erori }.
  async ruleaza(azi = D.azi()) {
    const rezultat = { verificate: 0, reamintiri: 0, reinnoite: 0, gratuit: 0, erori: 0 };
    const candidati = await this.abonamente.getDeVerificat(D.adunaZile(azi, ZILE_REAMINTIRE));
    const gratuite = new Map(); // planul gratuit al fiecarui rol, citit o singura data pe verificare

    for (const a of candidati) {
      rezultat.verificate++;
      try {
        const rol = a.utilizator.rol.nume;
        if (!gratuite.has(rol)) gratuite.set(rol, await this.planuri.getGratuit(rol));
        const decizie = decideReinnoirea({
          abonament: {
            perioada: a.perioada,
            data_sfarsit: D.dinDate(a.data_sfarsit),
            reinnoire_automata: a.reinnoire_automata,
            reamintire_trimisa: a.reamintire_trimisa_la !== null,
          },
          plan: a.plan_abonament,
          planGratuit: gratuite.get(rol),
          areProgramat: false, // getDeVerificat aduce doar ultimul abonament: un plan programat ar fi chiar el
          azi,
        });
        const facut = await this.#aplica(a, decizie, gratuite.get(rol));
        if (facut) rezultat[facut]++;
      } catch (e) {
        rezultat.erori++;
        this.log.error(`Abonamentul ${a.id} nu a putut fi verificat: ${e.message}`, { abonament: a.id, stack: e.stack });
      }
    }
    if (rezultat.reamintiri + rezultat.reinnoite + rezultat.gratuit + rezultat.erori > 0) {
      this.log.info('Verificarea abonamentelor', rezultat);
    }
    return rezultat;
  }

  // Aplica decizia pentru un abonament. Intoarce numele contorului de crescut (sau null daca nu s-a facut nimic).
  async #aplica(a, decizie, planGratuit) {
    // rolul: emailul trimite la pagina potrivita (/chirias/abonament sau /proprietar/abonament)
    const utilizator = { id: a.utilizator.id, email: a.utilizator.email, prenume: a.utilizator.prenume, rol: a.utilizator.rol.nume };

    if (decizie.actiune === 'reaminteste') {
      if (!(await this.abonamente.marcheazaReamintirea(a.id))) return null; // a trimis-o deja alta verificare
      const detalii = { ...decizie };
      delete detalii.actiune;
      await this.evenimente.publica(Evenimente.REINNOIRE_CURAND, { utilizator, ...detalii });
      this.log.info('Reamintire inainte de reinnoire', { abonament: a.id, utilizator: utilizator.id, tip: decizie.tip, data: decizie.dataReinnoirii });
      return 'reamintiri';
    }

    if (decizie.actiune === 'reinnoieste') {
      const n = decizie.abonamentNou;
      const referinta = `SIMULAT-REINNOIRE-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const plata = n.pret > 0 ? { suma: n.pret, metoda: 'card', referinta } : null; // gratuitul: fara plata
      const nou = await this.abonamente.reinnoieste({ curentId: a.id, utilizatorId: utilizator.id, abonamentNou: this.#catreBaza(n), plata });
      if (!nou) return null; // l-a reinnoit deja alta verificare
      this.log.info('Abonament reinnoit', { abonament: a.id, nou: nou.id, utilizator: utilizator.id, plan: n.plan_id, platit: n.pret });
      if (plata) {
        await this.evenimente.publica(Evenimente.PLATA_ABONAMENT, {
          utilizator, plan: a.plan_abonament.nume, perioada: n.perioada, suma: n.pret, referinta,
          data_inceput: n.data_inceput, data_sfarsit: n.data_sfarsit, motiv: 'reinnoire',
        });
      }
      return 'reinnoite';
    }

    if (decizie.actiune === 'gratuit') {
      const n = decizie.abonamentNou;
      const nou = await this.abonamente.reinnoieste({ curentId: a.id, utilizatorId: utilizator.id, abonamentNou: this.#catreBaza(n), plata: null });
      if (!nou) return null;
      this.log.info('Abonament expirat: trecut pe Gratuit', { abonament: a.id, nou: nou.id, utilizator: utilizator.id, motiv: decizie.motiv });
      await this.evenimente.publica(Evenimente.ABONAMENT_EXPIRAT, {
        utilizator, planVechi: a.plan_abonament.nume, planNou: planGratuit.nume, motiv: decizie.motiv, data_inceput: n.data_inceput,
      });
      return 'gratuit';
    }
    return null;
  }

  // Abonamentul nou, cu datele ca Date (asa le cere Prisma pentru coloanele @db.Date).
  #catreBaza(n) {
    return { plan_id: n.plan_id, perioada: n.perioada, pret: n.pret, data_inceput: D.catreDate(n.data_inceput), data_sfarsit: D.catreDate(n.data_sfarsit) };
  }
}

module.exports = Reinnoiri;
