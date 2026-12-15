// Trimite comenzi DE TEST in coada "comenzi.email" (laboratorul 13): pentru a vedea cum le imparte RabbitMQ
// intre Worker-e, ce se intampla cand nu ruleaza niciun Worker si cum ajunge o comanda gresita in DLQ.
// Comenzile sunt marcate "demonstratie": Worker-ul le proceseaza, dar NU trimite emailuri reale.
//
// Folosire:
//   npm run mesaje:test                - 6 comenzi
//   npm run mesaje:test -- 10          - 10 comenzi
//   npm run mesaje:test -- 3 --gresita - 3 comenzi + una necunoscuta, care ajunge in DLQ
require('dotenv/config');
const crypto = require('node:crypto');
const config = require('../config');
const Mesaje = require('../infrastructura/mesaje');
const { COMENZI, COZI } = require('../servicii/comenzi');

async function main() {
  if (!config.rabbitmqUrl) {
    console.error('Lipseste RABBITMQ_URL din .env (ex. RABBITMQ_URL="amqp://guest:guest@localhost:5672").');
    process.exitCode = 1;
    return;
  }
  const argumente = process.argv.slice(2);
  const numar = Math.max(1, Math.min(100, Number(argumente.find((a) => /^\d+$/.test(a))) || 6));
  const cuGresita = argumente.includes('--gresita');

  const mesaje = new Mesaje({}, config.rabbitmqUrl);
  await mesaje.porneste();
  // conexiunea se face in fundal; asteptam putin sa fie gata (cel mult 5 s)
  for (let i = 0; i < 50 && !mesaje.activ; i++) await new Promise((r) => setTimeout(r, 100));
  if (!mesaje.activ) {
    console.error('RabbitMQ nu raspunde. Este pornit containerul rentify-rabbitmq (Docker Desktop)?');
    await mesaje.inchide();
    process.exitCode = 1;
    return;
  }

  const lot = crypto.randomBytes(2).toString('hex').toUpperCase();
  for (let i = 1; i <= numar; i++) {
    const comanda = {
      tip: COMENZI.TRIMITE_CHITANTA,
      id: `test-${lot}-${i}`,
      demonstratie: true,
      utilizator: { email: `test${i}@example.com`, prenume: `Test ${i}`, rol: 'chirias' },
      plata: { plan: 'Plus', perioada: 'lunar', suma: 20, referinta: `TEST-${lot}-${i}`, data_inceput: '2027-01-01', data_sfarsit: '2027-01-31', motiv: 'schimbare' },
    };
    const ok = await mesaje.trimiteComanda(COZI.EMAIL, comanda);
    console.log(`${ok ? 'trimisa ' : 'NETRIMISA'} ${comanda.id}`);
  }
  if (cuGresita) {
    const ok = await mesaje.trimiteComanda(COZI.EMAIL, { tip: 'ComandaNecunoscuta', id: `test-${lot}-gresita`, demonstratie: true });
    console.log(`${ok ? 'trimisa ' : 'NETRIMISA'} test-${lot}-gresita (ar trebui sa ajunga in ${COZI.EMAIL_ESUATE})`);
  }
  await mesaje.inchide();
}

main().catch((e) => {
  console.error(`Eroare: ${e.message}`);
  process.exitCode = 1;
});
