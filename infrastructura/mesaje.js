// Legatura cu RabbitMQ (laboratorul 13): brokerul de mesaje dintre aplicatie si alte programe.
// Doua feluri de mesaje, cu reguli diferite:
//   COMANDA   = "fa asta" (imperativ: TrimiteChitanta). Merge intr-o COADA; o proceseaza UN SINGUR Worker
//               (scripts/worker-email.js). Coada e durabila, mesajul persistent: nu se pierde la repornirea brokerului.
//   EVENIMENT = "s-a intamplat asta" (trecut: anunt aprobat). Merge printr-un EXCHANGE de tip fanout; il primeste
//               FIECARE instanta a aplicatiei, in coada ei temporara (asa isi goleste fiecare cache-ul).
//
// RabbitMQ e OPTIONAL: fara RABBITMQ_URL in .env, sau cu brokerul oprit, aplicatia merge ca inainte
// (cine trimite o comanda o executa pe loc - vezi servicii/comenzi.js). Daca brokerul porneste mai tarziu
// sau cade si revine, conexiunea se reface singura (optiunea "recovery" din amqplib).
//
// In container e SINGLETON: o singura conexiune pentru toata aplicatia (ca IConnection din laborator).
const crypto = require('node:crypto');
const amqp = require('amqplib');
const config = require('../config');

// Numele cozilor si ale exchange-urilor, intr-un singur loc (le folosesc si aplicatia, si Worker-ul).
const COZI = {
  EMAIL: 'comenzi.email', // comenzile de email, procesate de Worker
  EMAIL_ESUATE: 'comenzi.email.esuate', // DLQ (dead letter queue): comenzile care n-au putut fi procesate
};
const SCHIMBURI = {
  EMAIL_ESUATE: 'comenzi.email.dlx', // DLX: aici le trimite RabbitMQ pe cele respinse, iar el le pune in DLQ
  EVENIMENTE_ANUNTURI: 'evenimente.anunturi', // fanout: evenimentele anunturilor, catre toate instantele
};
const TERMEN_CONFIRMARE_MS = 5000; // cat asteptam ca brokerul sa confirme ca a primit mesajul

// Coada comenzilor de email, cu DLQ-ul ei. Declarata LA FEL de aplicatie si de Worker (oricare porneste primul):
// daca ar diferi argumentele, RabbitMQ ar refuza a doua declarare (PRECONDITION_FAILED).
async function declaraCoadaEmail(canal) {
  await canal.assertExchange(SCHIMBURI.EMAIL_ESUATE, 'fanout', { durable: true });
  await canal.assertQueue(COZI.EMAIL_ESUATE, { durable: true });
  await canal.bindQueue(COZI.EMAIL_ESUATE, SCHIMBURI.EMAIL_ESUATE, '');
  await canal.assertQueue(COZI.EMAIL, { durable: true, arguments: { 'x-dead-letter-exchange': SCHIMBURI.EMAIL_ESUATE } });
}

// Asteapta o promisiune cel mult "ms" milisecunde.
function cuTermen(promisiune, ms) {
  let ceas;
  const termen = new Promise((_, nu) => { ceas = setTimeout(() => nu(new Error(`fara confirmare in ${ms} ms`)), ms); });
  return Promise.race([promisiune, termen]).finally(() => clearTimeout(ceas));
}

// Un logger care nu scrie nimic (pentru obiectele create direct, ex. in teste).
const TACUT = { info() {}, warn() {}, error() {}, debug() {} };

class Mesaje {
  #url;
  #log;
  #conexiune = null; // conexiunea cu refacere automata
  #model = null; // conexiunea "de acum" (se schimba la fiecare reconectare)
  #canal = null; // canalul pe care publicam (cu confirmari); null = brokerul nu e disponibil acum
  #abonari = []; // { schimb, nume, functie }: se refac la fiecare reconectare
  #avertizat = false;
  // Fiecare proces al aplicatiei are un id: se vede in evenimente si in numele conexiunii din RabbitMQ.
  instanta = `${process.pid}-${crypto.randomBytes(3).toString('hex')}`;

  // Containerul trimite doar primul argument (dependintele); adresa o dau direct doar testele si Worker-ul.
  constructor({ logger } = {}, url = config.rabbitmqUrl) {
    this.#url = url;
    this.#log = logger ? logger.child({ modul: 'mesaje' }) : TACUT;
  }

  get configurat() { return Boolean(this.#url); }

  // true = putem trimite acum mesaje prin broker.
  get activ() { return Boolean(this.#canal); }

  // Porneste conexiunea (o singura data, la pornirea serverului). Nu asteapta brokerul: daca e oprit,
  // aplicatia merge mai departe, iar conexiunea se face cand brokerul devine disponibil.
  async porneste() {
    if (!this.#url || this.#conexiune) return;
    this.#conexiune = await amqp.connect(this.#url, {
      clientProperties: { connection_name: `rentify ${this.instanta}` },
      recovery: {
        waitForConnect: false,
        initialDelay: 1000,
        maxDelay: 30000,
        setup: (model) => this.#pregateste(model),
      },
    });
    const c = this.#conexiune;
    c.on('connect', () => {
      this.#avertizat = false;
      this.#log.info(`Conectat la RabbitMQ (instanta ${this.instanta})`);
    });
    c.on('disconnect', (e) => {
      this.#canal = null;
      this.#model = null;
      this.#log.warn(`Legatura cu RabbitMQ s-a pierdut: ${e?.message ?? 'inchisa'}. Comenzile se executa direct pana revine.`);
    });
    c.on('connect-failed', (e) => {
      if (this.#avertizat) return; // o singura data, nu la fiecare incercare
      this.#avertizat = true;
      this.#log.warn(`RabbitMQ nu raspunde (${e.message}). Aplicatia merge fara el; reincerc in fundal.`);
    });
    c.on('error', (e) => this.#log.debug(`RabbitMQ: ${e.message}`));
  }

  // Dupa fiecare (re)conectare: canalul de publicare, cozile si abonarile.
  async #pregateste(model) {
    const canal = await model.createConfirmChannel(); // confirmari: stim sigur ca brokerul a primit mesajul
    canal.on('error', (e) => this.#log.warn(`Canalul RabbitMQ: ${e.message}`));
    canal.on('close', () => { if (this.#canal === canal) this.#canal = null; });
    await declaraCoadaEmail(canal);
    await canal.assertExchange(SCHIMBURI.EVENIMENTE_ANUNTURI, 'fanout', { durable: true });
    this.#model = model;
    for (const abonare of this.#abonari) await this.#leaga(model, abonare);
    this.#canal = canal;
  }

  // Se aboneaza la evenimentele unui exchange fanout. Fiecare instanta primeste propria coada temporara
  // (exclusiva, nume dat de broker, stearsa cand instanta se opreste), deci TOATE instantele primesc evenimentul.
  // autoAck (noAck: true): mesajul e considerat livrat cand pleaca de la broker - "cel mult o data".
  async aboneaza(schimb, nume, functie) {
    const abonare = { schimb, nume, functie };
    this.#abonari.push(abonare);
    if (this.#model) await this.#leaga(this.#model, abonare);
  }

  async #leaga(model, { schimb, nume, functie }) {
    const ch = await model.createChannel();
    ch.on('error', (e) => this.#log.warn(`Abonarea "${nume}": ${e.message}`));
    await ch.assertExchange(schimb, 'fanout', { durable: true });
    const { queue } = await ch.assertQueue('', { exclusive: true });
    await ch.bindQueue(queue, schimb, '');
    await ch.consume(queue, (msg) => {
      if (!msg) return;
      Promise.resolve()
        .then(() => functie(JSON.parse(msg.content.toString('utf8'))))
        .catch((e) => this.#log.error(`Abonarea "${nume}" a esuat`, { eroare: e.message }));
    }, { noAck: true });
    this.#log.info(`Abonat la "${schimb}" (coada ${queue}): ${nume}`);
  }

  // Pune o comanda in coada (durabila; mesaj persistent). Intoarce true doar daca brokerul a CONFIRMAT ca l-a primit.
  async trimiteComanda(coada, comanda) {
    return this.#publica('', coada, comanda, { persistent: true, messageId: comanda.id, type: comanda.tip });
  }

  // Publica un eveniment catre toate instantele (exchange fanout). Intoarce true daca a plecat.
  async publicaEveniment(schimb, eveniment) {
    return this.#publica(schimb, '', { ...eveniment, instanta: this.instanta }, { type: eveniment.tip });
  }

  async #publica(schimb, cheie, continut, optiuni) {
    const canal = this.#canal;
    if (!canal) return false;
    const corp = Buffer.from(JSON.stringify(continut), 'utf8');
    const proprietati = {
      contentType: 'application/json', appId: 'rentify', timestamp: Math.floor(Date.now() / 1000),
      messageId: crypto.randomUUID(), ...optiuni,
    };
    try {
      await cuTermen(new Promise((ok, nu) => {
        canal.publish(schimb, cheie, corp, proprietati, (eroare) => (eroare ? nu(eroare) : ok()));
      }), TERMEN_CONFIRMARE_MS);
      return true;
    } catch (e) {
      this.#log.warn(`Mesajul nu a ajuns la RabbitMQ (${schimb || cheie}): ${e.message}`);
      return false;
    }
  }

  async inchide() {
    const c = this.#conexiune;
    this.#conexiune = null;
    this.#canal = null;
    this.#model = null;
    if (c) await c.close().catch(() => {});
  }
}

module.exports = Mesaje;
module.exports.COZI = COZI;
module.exports.SCHIMBURI = SCHIMBURI;
module.exports.declaraCoadaEmail = declaraCoadaEmail;
