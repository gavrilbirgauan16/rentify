// Pornirea legaturii cu RabbitMQ pe serverul aplicatiei (laboratorul 13) - echivalentul lui
// CompanyEventsSubscriber.StartAsync(...) din Application_Start: dupa construirea containerului, fiecare instanta
// a aplicatiei se aboneaza la evenimentele anunturilor si, cand primeste unul, isi goleste cache-ul anunturilor.
// Doar pe serverul pornit (app.js), nu in teste si nu in scripturi.
const { PREFIXE } = require('../servicii/cache');
const { SCHIMBURI } = require('./mesaje');

async function pornesteBrokerul({ container, logger }) {
  const mesaje = container.resolve('mesaje');
  if (!mesaje.configurat) {
    logger.info('RabbitMQ neconfigurat (RABBITMQ_URL lipseste): comenzile se executa direct');
    return mesaje;
  }
  const cache = container.resolve('cache');
  await mesaje.aboneaza(SCHIMBURI.EVENIMENTE_ANUNTURI, 'cache-anunturi', (ev) => {
    const sterse = cache.stergeDupaPrefix(PREFIXE.ANUNTURI);
    logger.child({ modul: 'mesaje' }).info(`Eveniment ${ev.tip} (anunt ${ev.anuntId}, de la ${ev.instanta}): cache golit, ${sterse} intrari`);
  });
  await mesaje.porneste();
  return mesaje;
}

module.exports = { pornesteBrokerul };
