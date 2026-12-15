// Containerul de Dependency Injection (laboratorul 10) - echivalentul clasei ContainerConfigurer cu Autofac din .NET.
// Aici, si DOAR aici, se spune cum se construieste fiecare piesa a aplicatiei si cat traieste ea.
// Celelalte clase nu-si mai creeaza singure dependintele (fara "new XAccessor()"): le primesc prin constructor.
//
// Biblioteca: Awilix (echivalentul lui Autofac in Node.js). Cele 3 durate de viata:
//   SINGLETON - un singur obiect pentru toata aplicatia (ex. conexiunea la baza de date)
//   SCOPED    - un obiect pe fiecare cerere HTTP (toti cei care lucreaza la aceeasi cerere il impart)
//   TRANSIENT - un obiect nou de fiecare data cand e cerut
const { createContainer, asClass, asValue, InjectionMode } = require('awilix');

const context = require('../src/Repository_CodeFirst/context');
const { logger } = require('./logger');
const AbonamentAccessor = require('../src/NivelAccesDate/AbonamentAccessor');
const AnuntAccessor = require('../src/NivelAccesDate/AnuntAccessor');
const ContactareAccessor = require('../src/NivelAccesDate/ContactareAccessor');
const FavoritAccessor = require('../src/NivelAccesDate/FavoritAccessor');
const JurnalAccessor = require('../src/NivelAccesDate/JurnalAccessor');
const PanouAccessor = require('../src/NivelAccesDate/PanouAccessor');
const PlanAccessor = require('../src/NivelAccesDate/PlanAccessor');
const ProprietateAccessor = require('../src/NivelAccesDate/ProprietateAccessor');
const TokenAccessor = require('../src/NivelAccesDate/TokenAccessor');
const UtilizatorAccessor = require('../src/NivelAccesDate/UtilizatorAccessor');
// Nivelul de servicii (BusinessLayer): logica aplicatiei, intre controllere si accesul la date.
const VerificariPlan = require('../servicii/verificariPlan');
const ProprietatiProprietar = require('../servicii/proprietatiProprietar');
const AnunturiProprietar = require('../servicii/anunturiProprietar');
const Abonament = require('../servicii/abonament');
const Reinnoiri = require('../servicii/reinnoiri');
const Chirias = require('../servicii/chirias');
const Tokenuri = require('../servicii/tokenuri');
const Autentificare = require('../servicii/autentificare');
const Cont = require('../servicii/cont');
const Conturi = require('../servicii/conturi');
const Jurnal = require('../servicii/jurnal');
const PanouAdmin = require('../servicii/panouAdmin');
const CautareAdmin = require('../servicii/cautareAdmin');
const Cache = require('../servicii/cache');
const Evenimente = require('../servicii/evenimente');
const Mesaje = require('./mesaje');
const ExpeditorComenzi = require('../servicii/comenzi');
const { aboneazaConsumatorii } = require('./consumatori');
const ProprietatiAdmin = require('../servicii/proprietatiAdmin');
const PlanuriAdmin = require('../servicii/planuriAdmin');
const AnunturiAdmin = require('../servicii/anunturiAdmin');
const AnunturiPublice = require('../servicii/anunturiPublice');
const UtilizatoriAdmin = require('../servicii/utilizatoriAdmin');
const AbonamenteAdmin = require('../servicii/abonamenteAdmin');

function creeazaContainer() {
  const container = createContainer({
    // PROXY: constructorul primeste un obiect din care isi ia, dupa nume, ce ii trebuie:
    //   constructor({ context, anuntAccessor }) { ... }
    injectionMode: InjectionMode.PROXY,
    // strict: containerul refuza greselile de durata de viata (ex. un Singleton care ar tine minte un obiect
    // Scoped - adica datele unei singure cereri - pentru totdeauna).
    strict: true,
  });

  container.register({
    // Nivelul de acces la date (DbContext): UN SINGUR obiect pentru toata aplicatia (Singleton).
    // PrismaClient tine un "pool" de conexiuni la PostgreSQL: daca am crea unul nou la fiecare cerere,
    // baza de date ar ramane repede fara conexiuni libere.
    context: asValue(context),
    // Logurile (laboratorul 11, Winston): un singur logger pentru toata aplicatia - Singleton.
    logger: asValue(logger),
    // Cache-ul (planurile etc.): tot Singleton - trebuie sa supravietuiasca intre cereri, altfel n-ar folosi la nimic.
    cache: asClass(Cache).singleton(),
    // Magistrala de evenimente: Singleton - abonarile consumatorilor se fac o data, la pornire, pentru toate cererile.
    evenimente: asClass(Evenimente).singleton(),
    // RabbitMQ (laboratorul 13): o singura conexiune pentru toata aplicatia (ca IConnection.SingleInstance()),
    // si expeditorul de comenzi care o foloseste (CommandSender) - tot Singleton.
    mesaje: asClass(Mesaje).singleton(),
    comenzi: asClass(ExpeditorComenzi).singleton(),

    // Accesorii (NivelAccesDate): cate unul pe cerere (Scoped). Nu tin date intre cereri.
    abonamentAccessor: asClass(AbonamentAccessor).scoped(),
    anuntAccessor: asClass(AnuntAccessor).scoped(),
    contactareAccessor: asClass(ContactareAccessor).scoped(),
    favoritAccessor: asClass(FavoritAccessor).scoped(),
    jurnalAccessor: asClass(JurnalAccessor).scoped(),
    panouAccessor: asClass(PanouAccessor).scoped(),
    planAccessor: asClass(PlanAccessor).scoped(),
    proprietateAccessor: asClass(ProprietateAccessor).scoped(),
    tokenAccessor: asClass(TokenAccessor).scoped(),
    utilizatorAccessor: asClass(UtilizatorAccessor).scoped(),

    // Serviciile: tot Scoped. Isi primesc accesorii (si alte servicii) prin constructor, dupa nume.
    verificariPlan: asClass(VerificariPlan).scoped(),
    proprietatiProprietar: asClass(ProprietatiProprietar).scoped(),
    anunturiProprietar: asClass(AnunturiProprietar).scoped(),
    abonament: asClass(Abonament).scoped(), // proprietar si chirias
    reinnoiri: asClass(Reinnoiri).scoped(), // reinnoirea automata (pornita de planificator, un scope pe verificare)
    chirias: asClass(Chirias).scoped(),
    tokenuri: asClass(Tokenuri).scoped(),
    autentificare: asClass(Autentificare).scoped(),
    cont: asClass(Cont).scoped(),
    conturi: asClass(Conturi).scoped(),
    jurnal: asClass(Jurnal).scoped(),
    panouAdmin: asClass(PanouAdmin).scoped(),
    cautareAdmin: asClass(CautareAdmin).scoped(),
    proprietatiAdmin: asClass(ProprietatiAdmin).scoped(),
    planuriAdmin: asClass(PlanuriAdmin).scoped(),
    anunturiAdmin: asClass(AnunturiAdmin).scoped(),
    anunturiPublice: asClass(AnunturiPublice).scoped(),
    utilizatoriAdmin: asClass(UtilizatoriAdmin).scoped(),
    abonamenteAdmin: asClass(AbonamenteAdmin).scoped(),
  });

  // Consumatorii evenimentelor (emailul, jurnalul) se aboneaza o singura data, cand se creeaza containerul.
  aboneazaConsumatorii(container);
  return container;
}

// Un singur container pentru toata aplicatia.
const container = creeazaContainer();

// Middleware: fiecare cerere HTTP primeste propriul "scope" (req.container). Obiectele Scoped traiesc cat cererea;
// la urmatoarea cerere se creeaza altele.
function scopPeCerere(req, res, next) {
  req.container = container.createScope();
  next();
}

// Leaga o ruta de actiunea unui controller. La fiecare cerere, containerul cererii (req.container) "construieste"
// controllerul - apeleaza fabrica lui cu dependintele cerute, dupa nume - si ruleaza actiunea.
// (Echivalentul lui RegisterApiControllers din Autofac: controllerele primesc dependintele, nu le creeaza.)
//   router.get('/anunturi', actiune(AnunturiController, 'index'))
function actiune(fabricaController, metoda) {
  return (req, res, next) => req.container.build(fabricaController)[metoda](req, res, next);
}

module.exports = { container, scopPeCerere, actiune };
