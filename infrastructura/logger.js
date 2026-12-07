// Logurile aplicatiei (laboratorul 11) - echivalentul lui NLog + NLog.config din .NET, cu biblioteca Winston.
//
//   NLog (laborator)                          Winston (aici)
//   <target xsi:type="File" fileName=...>     transports.DailyRotateFile({ filename: 'aplicatie-%DATE%.log' })
//   archiveEvery="Day"                        datePattern: 'YYYY-MM-DD' (un fisier nou in fiecare zi)
//   <logger minlevel="Trace" writeTo=...>     level: 'debug' / 'info' (din .env: LOG_LEVEL)
//   LogManager.GetCurrentClassLogger()        logger.child({ modul: 'anunturiAdmin' })
//   logger.Error(exception, "mesaj")          log.error('mesaj', { eroare })
//
// Niveluri, de la cel mai grav: error > warn > info > debug. Cu LOG_LEVEL=info (implicit) se scriu primele trei;
// cu LOG_LEVEL=debug se vede si fiecare citire din cache / din baza de date.
// Unde: logs/aplicatie-AAAA-LL-ZZ.log (pastrate 14 zile; dosarul logs/ nu ajunge pe GitHub). In fereastra CMD se
// scrie si in consola. In teste (NODE_ENV=test) logger-ul tace: testele n-au voie sa umple discul cu fisiere.
//
// Reguli: NU se scriu niciodata parole, tokenuri sau continutul emailurilor; utilizatorii apar prin id (#12).
const path = require('path');
const winston = require('winston');
require('winston-daily-rotate-file'); // adauga winston.transports.DailyRotateFile

const { combine, timestamp, errors, printf, colorize } = winston.format;

// "2026-12-07 14:03:21 INFO  [anunturiAdmin] Anunt aprobat {"anunt":12,"admin":1}"
const rand = printf(({ timestamp: cand, level, message, modul, stack, ...detalii }) => {
  const extra = Object.keys(detalii).length ? ` ${JSON.stringify(detalii)}` : '';
  return `${cand} ${level.toUpperCase().padEnd(5)} [${modul ?? 'aplicatie'}] ${message}${extra}${stack ? `\n${stack}` : ''}`;
});

function creeazaLogger({
  dosar = path.join(__dirname, '..', 'logs'),
  nivel = process.env.LOG_LEVEL || 'info',
  // Teste: NODE_ENV=test (testele de integrare) sau NODE_TEST_CONTEXT (pus de "node --test" fisierelor de test).
  tacut = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT),
  consola = Boolean(process.stdout.isTTY), // pornit in fundal (npm run server:porneste) nu are consola
} = {}) {
  const transporturi = [];
  // Cand tace, nu cream deloc fisierul (transportul de fisier il creeaza la pornire, chiar gol).
  if (!tacut) {
    transporturi.push(new winston.transports.DailyRotateFile({
      dirname: dosar,
      filename: 'aplicatie-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxFiles: '14d', // fisierele mai vechi de 14 zile se sterg singure
      auditFile: path.join(dosar, '.aplicatie-audit.json'),
    }));
    if (consola) transporturi.push(new winston.transports.Console({ format: combine(colorize({ level: true }), rand) }));
  }
  return winston.createLogger({
    level: nivel,
    silent: tacut,
    format: combine(errors({ stack: true }), timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }), rand),
    // Winston avertizeaza daca un logger nu are niciun transport: cel tacut primeste o consola care nu scrie nimic.
    transports: transporturi.length ? transporturi : [new winston.transports.Console({ silent: true })],
  });
}

// Un singur logger pentru toata aplicatia (in containerul DI: Singleton). Fiecare clasa isi face un "copil" cu
// numele ei (logger.child({ modul })), ca in fisier sa se vada de unde vine fiecare rand.
const logger = creeazaLogger();

module.exports = { logger, creeazaLogger };
