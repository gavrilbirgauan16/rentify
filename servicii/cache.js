// Cache in memorie (laboratorul 11): tine minte, pentru o perioada, rezultatul unei citiri din baza de date,
// ca sa nu intrebam baza la fiecare cerere. Echivalentul clasei MemoryCacheService din laborator:
//
//   laborator (C#)              aici
//   Get<T>(key)                 get(cheie)            - valoarea, sau undefined daca lipseste / a expirat
//   Set(key, data, cacheTime)   set(cheie, valoare, { secunde })
//   IsSet(key)                  contine(cheie)
//   Remove(key)                 sterge(cheie)
//   RemoveByPattern(pattern)    stergeDupaPrefix(prefix)   - ex. 'anunturi:' dupa o modificare
//   Clear()                     goleste()
//   if IsSet ... else ... Set   obtine(cheie, incarca)     - "din cache sau din baza de date", intr-un singur pas
//
// De ce e SINGLETON in container (laboratorul 10): un cache care ar trai doar cat o cerere (Scoped) s-ar goli la
// fiecare cerere si n-ar folosi la nimic. Tocmai pentru ca traieste cat aplicatia, NU are voie sa depinda de
// obiecte Scoped (accesori, servicii) - containerul (strict: true) ar refuza. De aceea primeste functia de incarcare
// la fiecare apel, de la serviciul care il foloseste. Depinde doar de logger, care e si el Singleton.
//
// Reguli:
//   - fiecare valoare are o durata, dupa care se citeste din nou din baza de date;
//   - cine MODIFICA datele (add / update / delete) goleste cheile lor (stergeDupaPrefix), ca nimeni sa nu vada date vechi;
//   - doua cereri simultane pentru aceeasi cheie lipsa fac O SINGURA citire (impart aceeasi promisiune);
//   - o citire esuata nu ramane in cache.
// Fata de laborator: in C# obiectele se serializau (BinaryFormatter) ca fiecare sa primeasca o COPIE. Aici pastram
// obiectele asa cum vin; regula e ca nimeni nu modifica un obiect primit din cache (serviciile fac copii: { ...a }).
// Limita (de stiut): cache-ul e in memoria procesului; cu mai multe procese, fiecare are cache-ul lui.
const DURATA_IMPLICITA = 10 * 60; // secunde

// Prefixele cheilor, intr-un singur loc (cine modifica datele goleste tot prefixul).
const PREFIXE = {
  PLANURI: 'planuri:', // oferta de planuri a fiecarui rol
  ANUNTURI: 'anunturi:', // anunturile publice: cautarea, pagina unui anunt, API-ul cu cheie
};

// Un logger care nu scrie nimic (pentru cache-urile create direct, ex. in teste).
const TACUT = { debug() {}, info() {} };

class Cache {
  #intrari = new Map(); // cheie -> { valoare: Promise, expiraLa: ms }
  #statistici = { gasite: 0, citite: 0 };
  #log;

  constructor({ logger } = {}) {
    this.#log = logger ? logger.child({ modul: 'cache' }) : TACUT;
  }

  // Intrarea, daca exista si n-a expirat (cele expirate se scot pe loc).
  #valabila(cheie) {
    const intrare = this.#intrari.get(cheie);
    if (!intrare) return null;
    if (intrare.expiraLa > Date.now()) return intrare;
    this.#intrari.delete(cheie);
    return null;
  }

  contine(cheie) {
    return Boolean(this.#valabila(cheie));
  }

  // Valoarea din cache sau undefined.
  async get(cheie) {
    const intrare = this.#valabila(cheie);
    return intrare ? intrare.valoare : undefined;
  }

  set(cheie, valoare, { secunde = DURATA_IMPLICITA } = {}) {
    if (valoare === undefined) return;
    this.#intrari.set(cheie, { valoare: Promise.resolve(valoare), expiraLa: Date.now() + secunde * 1000 });
  }

  // "Din cache sau din baza de date": valoarea din cache sau, daca lipseste / a expirat, rezultatul lui incarca()
  // (care se pastreaza).   const planuri = await cache.obtine('planuri:proprietar', () => planAccessor.getOferta('proprietar'));
  async obtine(cheie, incarca, { secunde = DURATA_IMPLICITA } = {}) {
    const intrare = this.#valabila(cheie);
    if (intrare) {
      this.#statistici.gasite++;
      this.#log.debug(`din cache: ${cheie}`);
      return intrare.valoare;
    }
    this.#statistici.citite++;
    this.#log.debug(`din baza de date: ${cheie}`);
    const valoare = Promise.resolve().then(incarca);
    this.#intrari.set(cheie, { valoare, expiraLa: Date.now() + secunde * 1000 });
    try {
      return await valoare;
    } catch (eroare) {
      if (this.#intrari.get(cheie)?.valoare === valoare) this.#intrari.delete(cheie);
      throw eroare;
    }
  }

  sterge(cheie) {
    return this.#intrari.delete(cheie);
  }

  // Goleste toate cheile care incep cu prefixul dat (ex. PREFIXE.ANUNTURI). Intoarce cate a sters.
  stergeDupaPrefix(prefix) {
    let sterse = 0;
    for (const cheie of this.#intrari.keys()) {
      if (cheie.startsWith(prefix)) {
        this.#intrari.delete(cheie);
        sterse++;
      }
    }
    if (sterse > 0) this.#log.info(`golit: ${sterse} ${sterse === 1 ? 'intrare' : 'intrari'} "${prefix}*"`);
    return sterse;
  }

  goleste() {
    this.#intrari.clear();
  }

  // Cate citiri au fost servite din cache si cate au mers la baza de date (pentru verificare / demonstratie).
  statistici() {
    return { ...this.#statistici, chei: [...this.#intrari.keys()] };
  }
}

module.exports = Cache;
module.exports.DURATA_IMPLICITA = DURATA_IMPLICITA;
module.exports.PREFIXE = PREFIXE;
