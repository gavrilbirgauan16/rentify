// Rentify - serverul aplicatiei (Express), peste baza rentify_cf creata prin Code First. Un singur server serveste:
//   interfata React pentru utilizatori (client/dist), API-ul JSON (/api) si panoul adminului (MVC cu EJS, /admin).
const config = require('./config'); // citeste si verifica .env (se opreste daca lipseste ceva)
const express = require('express');
const session = require('express-session');
const PgSesiuni = require('connect-pg-simple')(session);
const helmet = require('helmet');
const { retineAdresaClientului } = require('./middleware/limitaCereri');
const path = require('path');
const context = require('./src/Repository_CodeFirst/context');
const { container, scopPeCerere } = require('./infrastructura/container'); // Dependency Injection (laboratorul 10)
const { pornestePlanificatorul } = require('./infrastructura/planificator'); // ce face serverul singur (abonamentele)
const { pornesteBrokerul } = require('./infrastructura/broker'); // RabbitMQ (laboratorul 13)
const { incarcaUtilizator } = require('./middleware/autentificare');
const { pregatesteToken, verificaToken } = require('./middleware/csrf');
const autentificareRouter = require('./routes/autentificare');
const adminRouter = require('./routes/admin');
const { interfataReact } = require('./middleware/interfataReact');
const apiRouter = require('./routes/api');
const { verificaConexiunea } = require('./servicii/email');
const { logger } = require('./infrastructura/logger'); // logurile (laboratorul 11)

const app = express();

// Configurare
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', config.trustProxy); // in spatele unui proxy invers (IIS / HTTPS): adresa reala a vizitatorului
// Adresa clientului, retinuta cat conexiunea e sigur deschisa (pentru limitarea cererilor; vezi middleware/limitaCereri.js).
app.use(retineAdresaClientului);

// Headere de securitate pentru browser (anti-clickjacking, Content-Security-Policy etc.)
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      // Pe calculatorul tau (http) nu fortam https, altfel CSS-ul nu s-ar mai incarca de pe telefon.
      upgradeInsecureRequests: config.esteProductie ? [] : null,
    },
  },
  strictTransportSecurity: config.esteProductie,
}));

// Fisiere statice: CSS-ul nostru, Bootstrap (instalat cu npm, merge si fara internet) si imaginile incarcate.
// Primele: o imagine sau un fisier CSS nu au nevoie de sesiune (nu mai citim baza de date pentru ele).
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/bootstrap', express.static(path.join(__dirname, 'node_modules', 'bootstrap', 'dist'), { maxAge: '7d' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Dependency Injection: fiecare cerere primeste propriul "scope" din container (req.container).
// Inaintea sesiunii si a utilizatorului, care vor lua si ei piese din container.
app.use(scopPeCerere);

// Sesiuni: tin minte cine e conectat. Se salveaza in PostgreSQL (tabelul "sesiune"),
// deci raman valabile si dupa repornirea aplicatiei.
app.use(session({
  name: 'rentify.sid',
  store: new PgSesiuni({ conString: config.databaseUrl, tableName: 'sesiune' }),
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,                // JavaScript-ul din pagina nu poate citi cookie-ul
    sameSite: 'lax',               // cookie-ul nu pleaca la formulare trimise de pe alte site-uri
    secure: config.esteProductie,  // pe server: doar prin HTTPS
    maxAge: config.durataSesiuneOre * 60 * 60 * 1000,
  },
}));

// Utilizatorul conectat (sau null), disponibil in toate paginile ca "utilizator" (si in API).
app.use(incarcaUtilizator);

// API-ul (JSON): dupa sesiune, ca React sa poata folosi contul conectat (login prin API).
// Cererile cu cheie API (Postman, alte programe) merg ca inainte, fara cookie-uri. Regula CSRF a API-ului
// e in routes/api.js; inaintea mesajelor flash si a paginilor, ca un apel API sa nu "consume" mesajul unei pagini.
app.use('/api', apiRouter);

app.use(express.urlencoded({ extended: false })); // citeste datele trimise de formulare

// Mesaj "flash": se afiseaza o singura data, pe pagina urmatoare, apoi dispare.
// tipMesaj = culoarea Bootstrap: success (verde, implicit) sau warning (galben).
app.use((req, res, next) => {
  res.locals.mesaj = req.session.mesaj || null;
  res.locals.tipMesaj = req.session.tipMesaj || 'success';
  delete req.session.mesaj;
  delete req.session.tipMesaj;
  next();
});

// Protectie CSRF: token pentru formulare + verificarea lui la fiecare trimitere (POST)
app.use(pregatesteToken);
app.use(verificaToken);

// Rute
app.use(autentificareRouter);    // /iesire (din paginile adminului); /autentificare -> /intrare
app.use('/admin', adminRouter);  // tot ce e de admin (protejat; MVC cu EJS)
app.use(interfataReact());       // orice alta pagina: interfata React (client/dist), cu React Router

// 404 - nicio ruta nu s-a potrivit
app.use((req, res) => {
  res.status(404).render('eroare', { titlu: 'Pagina nu există', mesaj_eroare: 'Adresa accesată nu există.' });
});

// 500 - eroare neprevazuta: detaliile (cu "stack trace") ajung in log, utilizatorul vede un mesaj simplu
const logHttp = logger.child({ modul: 'http' });
app.use((err, req, res, next) => {
  logHttp.error(`${req.method} ${req.originalUrl}: ${err.message}`, { utilizator: res.locals.utilizator?.id, stack: err.stack });
  if (res.headersSent) return next(err);
  res.status(500).render('eroare', { titlu: 'A apărut o eroare', mesaj_eroare: 'Încearcă din nou mai târziu.' });
});

// Serverul porneste doar cand fisierul e rulat direct (npm run dev / npm start).
// Testele de integrare fac require('./app'): primesc aplicatia si o pornesc ele, pe un port liber ales de sistem,
// fara sa ocupe portul 3000 si fara mesajele de pornire.
if (require.main === module) {
  const server = app.listen(config.port, () => {
    logger.info(`Rentify ruleaza la http://localhost:${config.port}`);
    verificaConexiunea(); // afiseaza daca emailurile pot pleca (SMTP din .env)
  });
  // Verificarea abonamentelor (reinnoiri, reamintiri): doar pe serverul pornit, nu in teste.
  const planificator = pornestePlanificatorul({ container, logger });
  // RabbitMQ (laboratorul 13): optional; daca e oprit, aplicatia merge si se conecteaza cand porneste el.
  pornesteBrokerul({ container, logger }).catch((e) => logger.warn(`RabbitMQ: ${e.message}`));

  // La oprire (Ctrl+C sau oprire de catre server) se inchid si conexiunile (RabbitMQ, baza de date).
  const opreste = () => {
    planificator.opreste();
    server.close(async () => {
      await container.resolve('mesaje').inchide();
      await context.$disconnect();
      process.exit(0);
    });
  };
  process.on('SIGINT', opreste);
  process.on('SIGTERM', opreste);
}

module.exports = app;