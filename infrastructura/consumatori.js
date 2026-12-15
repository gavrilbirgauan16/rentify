// Abonarea consumatorilor la evenimente - facuta O SINGURA DATA, la pornirea aplicatiei (din container.js).
// Aici, si doar aici, se vede "cine pe cine asculta". Un consumator nou se adauga in lista de mai jos,
// fara sa se schimbe serviciul care publica evenimentul.
//
// Durate de viata: magistrala de evenimente e Singleton, dar consumatorii pot avea nevoie de obiecte Scoped
// (ex. jurnalul, cu accesorul lui). De aceea fiecare consumator primeste, la fiecare eveniment, propriul scope
// nou - ca un "handler" de mesaje din .NET, care primeste propriul scope.
//
// Ordinea (prioritate, laboratorul 13): mai mic = mai devreme. Fara prioritate, consumatorul ruleaza dupa ceilalti (10).
const CONSUMATORI = [
  require('../servicii/consumatori/anuntaInstantele'), // 0: celelalte instante isi golesc cache-ul (RabbitMQ)
  require('../servicii/consumatori/emailModerare'), // 1
  require('../servicii/consumatori/jurnalModerare'), // 2
  require('../servicii/consumatori/emailSecuritate'),
  require('../servicii/consumatori/emailAbonament'),
];

function aboneazaConsumatorii(container) {
  const evenimente = container.resolve('evenimente');
  for (const { nume, la, prioritate } of CONSUMATORI) {
    for (const [eveniment, consumator] of Object.entries(la)) {
      evenimente.aboneaza(eveniment, nume, (date) => consumator(date, container.createScope()), { prioritate });
    }
  }
}

module.exports = { aboneazaConsumatorii, CONSUMATORI };
