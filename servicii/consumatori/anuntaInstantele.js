// Consumatorul care trimite evenimentele de moderare MAI DEPARTE, catre RabbitMQ (laboratorul 13, exercitiul 3 -
// "Forwarder"). Problema: cache-ul anunturilor e in memoria fiecarui proces. Daca aplicatia ruleaza de doua ori
// (doua instante), instanta care a aprobat anuntul isi goleste cache-ul, dar cealalta ar arata in continuare
// lista veche, pana expira cache-ul (5 minute). Prin exchange-ul fanout, TOATE instantele afla de schimbare
// si isi golesc cache-ul (abonarea e facuta la pornire, in app.js -> infrastructura/broker.js).
//
// Prioritate 0: ruleaza primul, ca celelalte instante sa afle cat mai repede. Fara RabbitMQ nu face nimic:
// instanta aceasta si-a golit deja singura cache-ul (servicii/anunturiAdmin.js).
const Evenimente = require('../evenimente');
const { SCHIMBURI } = require('../../infrastructura/mesaje');

// Evenimentul trimis prin broker: doar ce le trebuie celorlalte instante (id-ul anuntului si ce s-a intamplat).
const trimite = (tip) => ({ anunt }, scop) => scop.resolve('mesaje').publicaEveniment(SCHIMBURI.EVENIMENTE_ANUNTURI, { tip, anuntId: anunt.id });

module.exports = {
  nume: 'anunta-instantele',
  prioritate: 0,
  la: {
    [Evenimente.ANUNT_APROBAT]: trimite('AnuntAprobat'),
    [Evenimente.ANUNT_RESPINS]: trimite('AnuntRespins'),
  },
};
