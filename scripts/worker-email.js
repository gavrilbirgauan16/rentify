// Worker-ul de email (laboratorul 13): un program SEPARAT de server, care ia comenzile din coada "comenzi.email"
// (RabbitMQ) si le executa - acum, trimiterea chitantei dupa plata unui abonament.
//
// Folosire (intr-o fereastra CMD separata, cu RabbitMQ pornit):
//   npm run worker                      - porneste un Worker
//   npm run worker -- --intarziere 2000 - fiecare comanda dureaza 2 s (pentru a vedea cum se impart mesajele)
// Se pot porni mai multe Worker-e deodata (competing consumers): RabbitMQ le imparte comenzile.
//
// Reguli (ca in laborator):
//   - prefetch 1: un Worker nu primeste o comanda noua pana nu o termina pe cea curenta;
//   - ack MANUAL, doar dupa ce emailul a plecat. Daca Worker-ul se opreste inainte, RabbitMQ da comanda altuia
//     (sau aceluiasi, la repornire) - "cel putin o data";
//   - o comanda care nu poate fi executata (necunoscuta, stricata, emailul nu pleaca) e respinsa fara repunere:
//     RabbitMQ o muta in DLQ ("comenzi.email.esuate"), unde se poate vedea si relua din interfata de administrare.
const amqp = require('amqplib');
const config = require('../config');
const { COZI, declaraCoadaEmail } = require('../infrastructura/mesaje');
const { COMENZI, executa } = require('../servicii/comenzi');

const argumente = process.argv.slice(2);
const poz = argumente.indexOf('--intarziere');
const INTARZIERE_MS = poz >= 0 ? Number(argumente[poz + 1]) || 0 : 0;
const ID = `worker-${process.pid}`;

const ora = () => new Date().toLocaleTimeString('ro-RO');
const scrie = (text) => console.log(`[${ora()}] ${ID}: ${text}`);
const asteapta = (ms) => new Promise((r) => setTimeout(r, ms));
const mascheaza = (adresa) => String(adresa).replace(/^(.)[^@]*(@.*)$/, '$1***$2');

async function main() {
  if (!config.rabbitmqUrl) {
    console.error('Lipseste RABBITMQ_URL din .env (ex. RABBITMQ_URL="amqp://guest:guest@localhost:5672").');
    process.exitCode = 1;
    return;
  }
  const conexiune = await amqp.connect(config.rabbitmqUrl, { clientProperties: { connection_name: `rentify ${ID}` } });
  conexiune.on('error', (e) => scrie(`eroare de conexiune: ${e.message}`));
  conexiune.on('close', () => { scrie('legatura cu RabbitMQ s-a inchis'); process.exit(process.exitCode ?? 1); });
  const canal = await conexiune.createChannel();
  canal.on('error', (e) => scrie(`eroare de canal: ${e.message}`));
  await declaraCoadaEmail(canal);
  await canal.prefetch(1);

  scrie(`pornit. Astept comenzi din "${COZI.EMAIL}"${INTARZIERE_MS ? `, ${INTARZIERE_MS} ms fiecare` : ''}. Ctrl+C pentru oprire.`);

  await canal.consume(COZI.EMAIL, async (msg) => {
    if (!msg) return; // consumator anulat de broker (ex. coada stearsa)
    let comanda;
    try {
      comanda = JSON.parse(msg.content.toString('utf8'));
    } catch {
      scrie('mesaj care nu e JSON valid -> DLQ');
      canal.nack(msg, false, false);
      return;
    }
    const repetat = msg.fields.redelivered ? ' (LIVRATA DIN NOU: alt Worker n-a terminat-o)' : '';
    scrie(`procesez ${comanda.tip} ${comanda.id ?? ''} pentru ${comanda.utilizator?.email ? mascheaza(comanda.utilizator.email) : '-'}${repetat}`);
    try {
      if (INTARZIERE_MS) await asteapta(INTARZIERE_MS);
      if (!Object.values(COMENZI).includes(comanda.tip)) throw new Error(`comanda necunoscuta: ${comanda.tip}`);
      const ok = comanda.demonstratie
        ? true // comenzile de test (npm run mesaje:test) nu trimit emailuri reale
        : await executa(comanda);
      if (!ok) throw new Error('emailul nu a putut fi trimis');
      canal.ack(msg);
      scrie(`gata: ${comanda.id ?? comanda.tip}${comanda.demonstratie ? ' (demonstratie, fara email)' : ''}`);
    } catch (e) {
      canal.nack(msg, false, false); // fara repunere in coada -> DLQ
      scrie(`ESUAT (${e.message}) -> mutata in ${COZI.EMAIL_ESUATE}`);
    }
  }, { noAck: false });

  const opreste = async () => {
    scrie('ma opresc...');
    conexiune.removeAllListeners('close');
    await conexiune.close().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', opreste);
  process.on('SIGTERM', opreste);
}

main().catch((e) => {
  console.error(`Worker-ul nu a pornit: ${e.message}. Este pornit RabbitMQ (Docker Desktop -> rentify-rabbitmq)?`);
  process.exitCode = 1;
});
