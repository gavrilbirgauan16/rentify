// Planificatorul: lucrurile pe care serverul le face SINGUR, fara ca cineva sa intre pe site.
// Acum: verificarea abonamentelor (reamintiri, reinnoiri, trecerea pe Gratuit - servicii/reinnoiri.js).
//
// Cand: la ~10 secunde dupa pornirea serverului (daca laptopul a fost inchis, recupereaza imediat ce a pierdut),
// apoi la fiecare 6 ore. De ce nu o data pe zi, la ora fixa? Pentru ca serverul nu ruleaza mereu (laptop):
// verificarile dese + regulile "sigure la repetare" din serviciu fac sa nu conteze cand anume ruleaza.
//
// Fara biblioteca noua: setTimeout / setInterval din Node.js. unref() = aceste ceasuri nu tin singure procesul
// in viata (se opreste odata cu serverul). Fiecare verificare primeste propriul "scope" din container,
// ca o cerere HTTP separata (accesorii Scoped sunt noi la fiecare verificare).
const INTARZIERE_LA_PORNIRE = 10 * 1000;
const INTERVAL = 6 * 60 * 60 * 1000;

function pornestePlanificatorul({ container, logger, intarziere = INTARZIERE_LA_PORNIRE, interval = INTERVAL }) {
  const log = logger.child({ modul: 'planificator' });
  let inCurs = null; // o singura verificare odata: daca una dureaza, urmatoarea nu porneste peste ea

  async function verifica() {
    if (inCurs) return inCurs;
    inCurs = (async () => {
      try {
        return await container.createScope().resolve('reinnoiri').ruleaza();
      } catch (e) {
        log.error(`Verificarea abonamentelor a esuat: ${e.message}`, { stack: e.stack }); // ex. baza de date oprita
        return null;
      } finally {
        inCurs = null;
      }
    })();
    return inCurs;
  }

  const prima = setTimeout(verifica, intarziere);
  const repetata = setInterval(verifica, interval);
  prima.unref();
  repetata.unref();
  log.info(`Verificarea abonamentelor: la ${intarziere / 1000} s dupa pornire, apoi la fiecare ${interval / 3600000} ore`);

  return {
    verifica, // pentru teste (si pentru o verificare la cerere)
    opreste() { clearTimeout(prima); clearInterval(repetata); },
  };
}

module.exports = { pornestePlanificatorul, INTERVAL };
