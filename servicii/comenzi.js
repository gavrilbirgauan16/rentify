// Comenzile (laboratorul 13): ce i se cere unui alt program sa faca. Spre deosebire de un eveniment ("s-a platit"),
// o comanda are numele la imperativ ("TrimiteChitanta") si o executa UN SINGUR destinatar: Worker-ul
// (scripts/worker-email.js). Fisierul e folosit si de aplicatie, si de Worker - ca proiectul comun
// (Class Library) din laborator: amandoi stiu aceleasi comenzi si le executa la fel.
//
// De ce comanda prin coada pentru chitanta: trimiterea unui email poate dura cateva secunde (sau poate esua);
// utilizatorul care a platit nu trebuie sa astepte dupa ea. Aplicatia pune comanda in coada si raspunde imediat.
const Mesaje = require('../infrastructura/mesaje');
const emailuri = require('./emailuri');
const posta = require('./email'); // posta.trimite (nu destructurat: testele il pot inlocui cu unul fals)

const COMENZI = {
  TRIMITE_CHITANTA: 'TrimiteChitanta',
};

// Comanda contine tot ce ii trebuie Worker-ului (nu mai citeste baza de date): destinatarul si datele platii.
// id = referinta platii: acelasi id daca aceeasi comanda ar ajunge de doua ori (se vede in RabbitMQ ca messageId).
function trimiteChitanta(plata) {
  const { utilizator, ...detalii } = plata;
  return {
    tip: COMENZI.TRIMITE_CHITANTA,
    id: `chitanta-${plata.referinta}`,
    utilizator: { email: utilizator.email, prenume: utilizator.prenume, rol: utilizator.rol },
    plata: detalii,
  };
}

// Executa o comanda (o face Worker-ul; sau aplicatia, cand RabbitMQ nu e disponibil).
// Intoarce true daca s-a facut. O comanda pe care n-o cunoastem e o eroare (ajunge in DLQ, nu se pierde).
async function executa(comanda) {
  if (comanda?.tip === COMENZI.TRIMITE_CHITANTA) {
    const e = emailuri.chitantaAbonament(comanda.utilizator, comanda.plata);
    return posta.trimite({ catre: comanda.utilizator.email, subiect: e.subiect, text: e.text, html: e.html });
  }
  throw new Error(`Comanda necunoscuta: ${comanda?.tip}`);
}

// Trimiterea comenzilor (CommandSender din laborator). SINGLETON in container, ca si conexiunea pe care o foloseste.
// Prin coada, daca RabbitMQ e disponibil; altfel o executa pe loc - aplicatia merge si fara broker (varianta aleasa).
class ExpeditorComenzi {
  constructor({ mesaje, logger }) {
    this.mesaje = mesaje;
    this.log = logger.child({ modul: 'comenzi' });
  }

  // Intoarce 'coada' (a ajuns in RabbitMQ) sau 'direct' (executata aici, fara broker).
  async trimite(coada, comanda) {
    if (await this.mesaje.trimiteComanda(coada, comanda)) {
      this.log.info(`Comanda ${comanda.tip} pusa in coada "${coada}"`, { id: comanda.id });
      return 'coada';
    }
    this.log.info(`RabbitMQ indisponibil: comanda ${comanda.tip} executata direct`, { id: comanda.id });
    await executa(comanda);
    return 'direct';
  }
}

module.exports = ExpeditorComenzi;
module.exports.COMENZI = COMENZI;
module.exports.COZI = Mesaje.COZI;
module.exports.trimiteChitanta = trimiteChitanta;
module.exports.executa = executa;
