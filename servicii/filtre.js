// Filtre si paginare comune pentru toate listele din admin.
// Fiecare pagina descrie ce filtre are; aici se citesc din adresa (?q=...&stare=...), se curata
// (orice valoare necunoscuta sau gresita e ignorata, nu da eroare) si se construiesc linkurile.
// Filtrele stau in adresa, deci o lista filtrata se poate salva ca semn de carte sau trimite cuiva.

const LUNGIME_MAXIMA_TEXT = 100;

// Un numar scris romaneste: punctul separa miile, virgula e zecimala ("1.500" = 1500, "1.500,50" = 1500,5, "99,90" = 99,9).
// Merge si scris "englezeste" ("1500.50"): un punct e separator de mii doar daca e urmat de exact 3 cifre.
// Bug gasit la cautare (16 nov): "1.500" era citit 1,5, deci "pret maxim 1.500" nu gasea nimic peste 1,5 lei.
function numarRomanesc(text) {
  const t = String(text).trim().replace(/\s/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  return Number(t.replace(',', '.'));
}

// Citeste o valoare dupa tipul ei. Intoarce '' daca lipseste sau nu e valida.
function citesteValoare(brut, def) {
  const text = String(brut ?? '').trim();
  if (text === '') return '';
  switch (def.tip) {
    case 'text':
      return text.slice(0, LUNGIME_MAXIMA_TEXT);
    case 'enum':
      return def.valori.includes(text) ? text : '';
    case 'id': {
      const n = Number(text);
      return Number.isInteger(n) && n > 0 ? n : '';
    }
    case 'intreg': {
      const n = Number(text);
      return Number.isInteger(n) && n >= (def.min ?? 0) ? n : '';
    }
    case 'numar': {
      const n = numarRomanesc(text);
      return Number.isFinite(n) && n >= 0 ? n : '';
    }
    case 'data':
      return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) ? text : '';
    default:
      return '';
  }
}

// definitie = { q: { tip: 'text' }, stare: { tip: 'enum', valori: [...] }, sort: { tip: 'enum', valori: [...], implicit: 'noi' } }
// Intoarce obiectul cu filtrele curatate (+ pagina).
function citesteFiltre(query, definitie) {
  const filtre = {};
  for (const [nume, def] of Object.entries(definitie)) {
    const valoare = citesteValoare(query[nume], def);
    filtre[nume] = valoare === '' && def.implicit !== undefined ? def.implicit : valoare;
  }
  const pagina = Number(query.pagina);
  filtre.pagina = Number.isInteger(pagina) && pagina > 0 ? pagina : 1;
  return filtre;
}

// true daca utilizatorul a ales cel putin un filtru (sortarea si pagina nu se pun la socoteala).
function areFiltre(filtre, definitie) {
  return Object.entries(definitie).some(([nume, def]) => nume !== 'sort' && filtre[nume] !== '' && filtre[nume] !== def.implicit);
}

// Calculul paginilor: ce bucata din lista se afiseaza.
function paginare(total, paginaCeruta, pePagina) {
  const totalPagini = Math.max(1, Math.ceil(total / pePagina));
  const pagina = Math.min(Math.max(1, paginaCeruta), totalPagini);
  const skip = (pagina - 1) * pePagina;
  return { total, pagina, totalPagini, pePagina, skip, take: pePagina, de: total ? skip + 1 : 0, pana: Math.min(skip + pePagina, total) };
}

// Paginarea unei liste deja aduse in memorie (cand filtrul e calculat, ex. "neplatit").
function paginareLista(lista, paginaCeruta, pePagina) {
  const p = paginare(lista.length, paginaCeruta, pePagina);
  return { ...p, randuri: lista.slice(p.skip, p.skip + p.take) };
}

// Adresa listei cu filtrele curente, schimband doar ce e in "modificari".
// Valorile goale si cele implicite nu apar in adresa (adrese scurte si curate). Orice schimbare de filtru
// te duce la pagina 1, doar linkurile de paginare pastreaza pagina.
function adresa(baza, filtre, definitie, modificari = {}) {
  const valori = { ...filtre, pagina: 1, ...modificari };
  const parametri = new URLSearchParams();
  for (const [nume, def] of Object.entries(definitie)) {
    const v = valori[nume];
    if (v !== '' && v !== undefined && v !== null && v !== def.implicit) parametri.set(nume, v);
  }
  if (valori.pagina > 1) parametri.set('pagina', valori.pagina);
  const text = parametri.toString();
  return text ? `${baza}?${text}` : baza;
}

// Tot ce le trebuie paginilor: filtrele, paginarea si o functie pentru linkuri.
function pentruPagina(baza, filtre, definitie, pag) {
  return {
    filtre,
    pag,
    areFiltre: areFiltre(filtre, definitie),
    link: (modificari) => adresa(baza, filtre, definitie, modificari),
    bazaLista: baza,
  };
}

// Cauta un text in mai multe campuri, fara sa conteze literele mari/mici (pentru Prisma).
const contineText = (campuri, text) => campuri.map((camp) => {
  // camp poate fi 'nume' sau o cale 'proprietate.oras' -> { proprietate: { oras: {...} } }
  const parti = camp.split('.');
  return parti.reduceRight((interior, parte) => ({ [parte]: interior }), { contains: text, mode: 'insensitive' });
});

// Un interval "de la ... pana la ..." (ex. pretul) pentru Prisma: { gte, lte } doar cu capetele completate;
// undefined daca lipsesc amandoua (Prisma ignora atunci conditia).
function interval(minim, maxim) {
  if (minim === '' && maxim === '') return undefined;
  return { ...(minim !== '' && { gte: minim }), ...(maxim !== '' && { lte: maxim }) };
}

module.exports = { citesteFiltre, areFiltre, paginare, paginareLista, adresa, pentruPagina, contineText, numarRomanesc, interval };
