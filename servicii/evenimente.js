// Magistrala de evenimente: comunicare DECUPLATA intre nivelul de servicii si cei care reactioneaza la ce se intampla.
// Un serviciu PUBLICA un eveniment ("anunt.aprobat") fara sa stie cine il asculta; CONSUMATORII (abonati la pornire,
// in infrastructura/consumatori.js) reactioneaza fiecare independent: unul trimite emailul, altul scrie in jurnal.
// Adaugarea unui consumator nou NU schimba serviciul care publica.
//
// Construita pe EventEmitter din Node.js (fara biblioteca noua). EventEmitter tine lista de abonati; publicarea o facem
// noi, pentru ca emit() simplu are doua probleme pentru consumatori asincroni:
//   1. nu asteapta functiile async (n-am sti cand s-au terminat - nici in teste);
//   2. o eroare intr-un abonat le opreste pe celelalte si ajunge la cel care a publicat.
// Aici fiecare consumator ruleaza separat: daca unul esueaza (ex. serverul de email), ceilalti ruleaza oricum,
// iar operatia de business (ex. aprobarea) ramane valabila - eroarea doar se noteaza in consola.
//
// Ordinea (ExecutionPriority din laboratorul 13): fiecare consumator are o prioritate; cei cu numar mai mic
// ruleaza primii, unul dupa altul. Ex. la aprobare: intai se anunta celelalte instante (cache), apoi emailul, apoi jurnalul.
//
// In container e SINGLETON: abonarile se fac o singura data, la pornire, si trebuie sa existe pentru toate cererile.
const { EventEmitter } = require('node:events');

// Un logger care nu scrie nimic (pentru magistralele create direct, ex. in teste).
const TACUT = { error() {} };
const PRIORITATE_IMPLICITA = 10;

class Evenimente {
  #emitter = new EventEmitter();
  #log;

  constructor({ logger } = {}) {
    this.#log = logger ? logger.child({ modul: 'evenimente' }) : TACUT;
  }

  // Aboneaza un consumator la un eveniment. nume = cine e (apare in consola daca esueaza);
  // prioritate = ordinea (mai mic = mai devreme; la egalitate, ordinea abonarii).
  //   evenimente.aboneaza('anunt.aprobat', 'email-proprietar', async (date) => { ... }, { prioritate: 1 });
  aboneaza(eveniment, nume, consumator, { prioritate = PRIORITATE_IMPLICITA } = {}) {
    const abonat = (date) => consumator(date);
    abonat.numeConsumator = nume;
    abonat.prioritate = prioritate;
    this.#emitter.on(eveniment, abonat);
  }

  // Abonatii unui eveniment, in ordinea in care ruleaza (sort e stabil: la aceeasi prioritate, ordinea abonarii).
  #inOrdine(eveniment) {
    return [...this.#emitter.listeners(eveniment)].sort((a, b) => a.prioritate - b.prioritate);
  }

  // Numele consumatorilor abonati la un eveniment, in ordinea executiei (pentru verificare si documentatie).
  consumatori(eveniment) {
    return this.#inOrdine(eveniment).map((f) => f.numeConsumator);
  }

  // Publica evenimentul catre toti consumatorii, in ordinea prioritatii, fiecare izolat de ceilalti. Asteapta sa se
  // termine toti si intoarce ce s-a intamplat cu fiecare: [{ consumator, ok, eroare? }]. NU arunca niciodata erori.
  // date = obiect simplu (id-uri, texte), nu entitati din baza de date: consumatorul isi ia singur ce-i mai trebuie.
  async publica(eveniment, date) {
    const rezultate = [];
    for (const f of this.#inOrdine(eveniment)) {
      const consumator = f.numeConsumator;
      try {
        await f(date);
        rezultate.push({ consumator, ok: true });
      } catch (eroare) {
        this.#log.error(`Consumatorul "${consumator}" a esuat la evenimentul "${eveniment}"`, { eroare: eroare?.message ?? String(eroare) });
        rezultate.push({ consumator, ok: false, eroare });
      }
    }
    return rezultate;
  }
}

// Numele evenimentelor, intr-un singur loc (ca sa nu le scriem gresit in doua locuri diferite).
Evenimente.ANUNT_APROBAT = 'anunt.aprobat';
Evenimente.ANUNT_RESPINS = 'anunt.respins';
Evenimente.PAROLA_SCHIMBATA = 'cont.parola_schimbata'; // { utilizator: { email, prenume }, cum: 'schimbare' | 'resetare', cand }
// Abonamente (utilizator = { id, email, prenume, rol } in toate):
// { utilizator, plan, perioada, suma, referinta, data_inceput, data_sfarsit, motiv: 'schimbare' | 'reinnoire' }
Evenimente.PLATA_ABONAMENT = 'abonament.plata';
// { utilizator, tip: 'reinnoire' | 'expirare', dataReinnoirii, plan, suma?, perioada?, planNou?, motiv? }
Evenimente.REINNOIRE_CURAND = 'abonament.reinnoire_curand';
// { utilizator, planVechi, planNou, motiv: 'oprita' | 'plan_dezactivat', data_inceput }
Evenimente.ABONAMENT_EXPIRAT = 'abonament.expirat';

module.exports = Evenimente;
