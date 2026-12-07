// Anunturile prin API (laboratorul 7 + cautarea publica). Mutat aici din AnunturiApiController (laboratorul 10).
// Doua feluri de clienti:
//   - cu cheie API (admin / programe): vad si modifica orice anunt; un anunt pus "activ" prin cheie e considerat aprobat;
//   - fara cheie (chirias / vizitator): doar anunturile publice (active), cu filtre si paginare.
// Serviciul nu stie de HTTP sau de JSON: primeste date simple si intoarce entitati; controllerul le face DTO-uri.
// Dependintele (accesorii, cache-ul, logger-ul) vin prin constructor, de la containerul DI.
//
// CACHE (laboratorul 11): anunturile sunt entitatea principala si cea mai citita (pagina principala, cautarea, pagina
// unui anunt). Citirile vin "din cache sau din baza de date"; ORICE schimbare a unui anunt sau a proprietatii lui
// (aici, la admin, la proprietar) goleste toate cheile "anunturi:" - vezi stergeDupaPrefix(PREFIXE.ANUNTURI).
// Vizualizarile NU vin din cache: se numara si se citesc proaspat la fiecare deschidere.
const AnuntViewModel = require('../models/AnuntViewModel');
const { conditie, SORTARI } = require('./cautareAnunturi');
const { PREFIXE } = require('./cache');
const F = require('./filtre');

const DURATA = 5 * 60; // secunde: oricum se goleste la fiecare schimbare; durata e doar o plasa de siguranta
const A = PREFIXE.ANUNTURI;

// Cheia unei cautari: aceleasi filtre (in orice ordine) = aceeasi cheie.
const cheieFiltre = (f) => JSON.stringify(Object.keys(f).sort().map((k) => [k, f[k]]));

class AnunturiPublice {
  constructor({ anuntAccessor, proprietateAccessor, cache, logger }) {
    this.anunturi = anuntAccessor;
    this.proprietati = proprietateAccessor;
    this.cache = cache; // Singleton
    this.log = logger.child({ modul: 'anunturiPublice' });
  }

  // Toate anunturile (cu cheie), optional doar cele cu o anumita stare. Intoarce { entitati, imagini }.
  toate(stare = null) {
    return this.cache.obtine(`${A}toate:${stare ?? '*'}`, async () => {
      let entitati = await this.anunturi.getAll();
      if (stare) entitati = entitati.filter((a) => a.stare === stare);
      return { entitati, imagini: await this.anunturi.getImagini(entitati.map((a) => a.id)) };
    }, { secunde: DURATA });
  }

  // Cautarea publica. f = filtrele citite din adresa (cautareAnunturi.citesteCautarea). Intoarce { entitati, imagini, pag }.
  cauta(f) {
    return this.cache.obtine(`${A}cautare:${cheieFiltre(f)}`, async () => {
      const where = conditie(f);
      const pag = F.paginare(await this.anunturi.numaraPublice(where), f.pagina, f.pe_pagina);
      const entitati = await this.anunturi.cautaPublice(where, SORTARI[f.sort], pag);
      return { entitati, imagini: await this.anunturi.getImagini(entitati.map((a) => a.id)), pag };
    }, { secunde: DURATA });
  }

  // Orice anunt (cu cheie). null daca nu exista.
  unul(id) {
    return this.cache.obtine(`${A}unul:${id}`, async () => {
      const entitate = await this.anunturi.getById(id);
      return entitate ? { entitate, imagini: await this.anunturi.getImagini([id]) } : null;
    }, { secunde: DURATA });
  }

  // Un anunt public (fara cheie); fiecare deschidere numara o vizualizare. null daca nu e public.
  // Continutul (anuntul, proprietatea, pozele) vine din cache; vizualizarea se numara si se citeste proaspat.
  async unulPublic(id) {
    const cheie = `${A}public:${id}`;
    const continut = await this.cache.obtine(cheie, async () => {
      const entitate = await this.anunturi.getPublicById(id);
      return entitate ? { entitate, imagini: await this.anunturi.getImagini([id]) } : null;
    }, { secunde: DURATA });
    if (!continut) return null;
    const vizualizari = await this.anunturi.inregistreazaVizualizare(id);
    if (vizualizari === null) { // nu mai e public (a doua plasa de siguranta, daca o golire ar fi lipsit)
      this.cache.sterge(cheie);
      return null;
    }
    return { entitate: { ...continut.entitate, vizualizari }, imagini: continut.imagini };
  }

  // Dupa orice schimbare: anunturile din cache nu mai sunt valabile.
  #golesteCache() {
    this.cache.stergeDupaPrefix(PREFIXE.ANUNTURI);
  }

  // Valideaza datele exact ca formularul de pe site. Intoarce { model, erori }.
  // La modificare, anuntul isi poate pastra starea actuala (ex. "in_asteptare"), chiar daca ea nu se alege din formular.
  async #valideaza(date, proprietateActuala = null, stareActuala = null) {
    const model = AnuntViewModel.dinFormular(date);
    const erori = model.valideaza(stareActuala);
    const lista = await this.proprietati.getDisponibile();
    if (proprietateActuala && !lista.some((p) => p.id === proprietateActuala.id)) lista.push(proprietateActuala);
    AnuntViewModel.verificaProprietatea(model, lista, erori);
    return { model, erori };
  }

  // Anunt nou (cu cheie). date = campurile, in forma formularului. Intoarce { erori } | { anunt }.
  async adauga(date) {
    const { model, erori } = await this.#valideaza(date);
    if (Object.keys(erori).length > 0) return { erori };
    const deSalvat = model.catreEntitate();
    const nou = await this.anunturi.addEntity({ ...deSalvat, aprobat_la: deSalvat.stare === 'activ' ? new Date() : null });
    this.#golesteCache();
    this.log.info('Anunt adaugat prin API (cheie)', { anunt: nou.id, stare: deSalvat.stare });
    return { anunt: await this.anunturi.getById(nou.id) };
  }

  // Inlocuieste TOATE campurile (cu cheie); imaginile raman cele existente.
  // Intoarce { negasit } | { erori } | { anunt, imagini }.
  async inlocuieste(id, date) {
    const entitate = await this.anunturi.getById(id);
    if (!entitate) return { negasit: true };
    const { model, erori } = await this.#valideaza(date, entitate.proprietate, entitate.stare);
    if (Object.keys(erori).length > 0) return { erori };
    // Ca la adaugare: trecut in "activ" prin cheie = aprobat (cel deja aprobat isi pastreaza data aprobarii).
    const deSalvat = model.catreEntitate();
    const aprobat_la = deSalvat.stare === 'activ' ? (entitate.aprobat_la ?? new Date()) : entitate.aprobat_la;
    await this.anunturi.updateEntity(id, { ...deSalvat, aprobat_la });
    this.#golesteCache();
    this.log.info('Anunt inlocuit prin API (cheie)', { anunt: id, stare: deSalvat.stare });
    return { anunt: await this.anunturi.getById(id), imagini: await this.anunturi.getImagini([id]) };
  }
}

module.exports = AnunturiPublice;
