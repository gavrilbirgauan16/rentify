// Consumatorul evenimentelor de abonament: trimite emailurile - chitanta dupa plata, reamintirea dinaintea
// reinnoirii si anuntul ca a trecut pe Gratuit. Serviciile (abonament.js, reinnoiri.js) doar publica evenimentele;
// nu stiu nimic de email (decuplare). Un email care nu pleaca nu anuleaza plata sau reinnoirea: magistrala de
// evenimente izoleaza consumatorul si scrie eroarea in log.
const Evenimente = require('../evenimente');
const emailuri = require('../emailuri');
const posta = require('../email'); // posta.trimite (nu destructurat: testele il pot inlocui cu unul fals)

// Trimite emailul facut de "construieste" catre utilizatorul din eveniment (daca are adresa).
async function trimite(utilizator, construieste) {
  if (!utilizator?.email) return;
  const e = construieste(utilizator);
  await posta.trimite({ catre: utilizator.email, subiect: e.subiect, text: e.text, html: e.html });
}

module.exports = {
  nume: 'email-abonament',
  la: {
    [Evenimente.PLATA_ABONAMENT]: (date) => trimite(date.utilizator, (u) => emailuri.chitantaAbonament(u, date)),
    [Evenimente.REINNOIRE_CURAND]: (date) => trimite(date.utilizator, (u) => emailuri.reinnoireCurand(u, date)),
    [Evenimente.ABONAMENT_EXPIRAT]: (date) => trimite(date.utilizator, (u) => emailuri.abonamentExpirat(u, date)),
  },
};
