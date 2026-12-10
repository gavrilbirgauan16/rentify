// Datele demo ale aplicatiei (folosite de prisma/seed.js). Doar date, fara logica.
// Emailurile sunt pe domeniul rezervat example.com: nu apartin nimanui, deci nu ajunge niciun email la o persoana reala.
// Telefoanele sunt fictive. Parola NU e aici: se da la rulare (npm run date-demo -- <parola>).

// Planurile si limitele lor. O cheie lipsa = nelimitat (asa citeste aplicatia limitele).
// Preturile se folosesc DOAR cand planul nu exista inca; daca exista, pretul ramane cel setat de admin.
const PLANURI = {
  proprietar: [
    { nume: 'Gratuit', pret_lunar: 0, pret_anual: 0, descriere: 'Pentru început: o proprietate și un anunț activ.', limite: { max_proprietati: 1, max_anunturi_active: 1 } },
    { nume: 'Basic', pret_lunar: 250, pret_anual: 2500, descriere: 'Pentru proprietarii cu câteva locuințe.', limite: { max_proprietati: 3, max_anunturi_active: 3 } },
    { nume: 'Standard', pret_lunar: 450, pret_anual: 4500, descriere: 'Pentru un portofoliu mai mare.', limite: { max_proprietati: 10, max_anunturi_active: 10 } },
    { nume: 'Premium', pret_lunar: 600, pret_anual: 6000, descriere: 'Fără limite de proprietăți și anunțuri.', limite: {} },
  ],
  chirias: [
    { nume: 'Gratuit', pret_lunar: 0, pret_anual: 0, descriere: 'Până la 5 contactări pe lună.', limite: { max_contactari_luna: 5 } },
    { nume: 'Plus', pret_lunar: 20, pret_anual: 200, descriere: 'Contactări nelimitate.', limite: {} },
  ],
};

// Cheile de limita administrate de seed (celelalte chei, daca exista, nu sunt atinse).
const CHEI_LIMITE = {
  proprietar: ['max_proprietati', 'max_anunturi_active'],
  chirias: ['max_contactari_luna'],
};

// Contul de administrator demo: creat DOAR daca in baza nu exista niciun administrator.
const ADMIN = { email: 'admin@example.com', nume: 'Admin', prenume: 'Rentify', telefon: '0700000100' };

// Proprietarii demo, cu planul, proprietatile si anunturile lor.
// zile = peste cate zile e libera locuinta (disponibil_de_la = azi + zile).
const PROPRIETARI = [
  {
    email: 'andrei.ionescu@example.com', nume: 'Ionescu', prenume: 'Andrei', telefon: '0740111222', oras: 'Suceava',
    plan: 'Premium',
    proprietati: [
      {
        denumire: 'Apartament 2 camere – Centru Suceava', tip: 'apartament', judet: 'Suceava', oras: 'Suceava', zona: 'Centru',
        adresa: 'Str. Ștefan cel Mare 24', etaj: 3, nr_camere: 2, suprafata_mp: 54, an_constructie: 1985, max_locatari: 3, are_balcon: true,
        anunturi: [{
          tip: 'inchiriere', titlu: 'Apartament 2 camere, renovat, ultracentral', pret: 2200, garantie: 2200, zile: 5, promovat: true, vizualizari: 148,
          descriere: 'Apartament renovat complet în 2024, mobilat și utilat (mașină de spălat, cuptor, centrală proprie). '
            + 'La 2 minute de Parcul Central și de stația de autobuz. Ideal pentru un cuplu sau o familie mică.',
        }],
      },
      {
        denumire: 'Garsonieră Copou', tip: 'garsoniera', judet: 'Iași', oras: 'Iași', zona: 'Copou',
        adresa: 'Bd. Carol I 41', etaj: 1, nr_camere: 1, suprafata_mp: 32, an_constructie: 1978, max_locatari: 2, are_balcon: false,
        anunturi: [{
          tip: 'inchiriere', titlu: 'Garsonieră lângă Universitate, potrivită pentru studenți', pret: 1500, garantie: 1500, zile: 0, vizualizari: 96,
          descriere: 'Garsonieră luminoasă, la 5 minute de Universitatea „Alexandru Ioan Cuza”. Internet inclus în chirie, '
            + 'centrală proprie, mobilier nou. Se acceptă studenți.',
        }],
      },
      {
        denumire: 'Apartament 3 camere Mărăști', tip: 'apartament', judet: 'Cluj', oras: 'Cluj-Napoca', zona: 'Mărăști',
        adresa: 'Str. Aurel Vlaicu 12', etaj: 6, nr_camere: 3, suprafata_mp: 72, an_constructie: 2012, max_locatari: 4, are_balcon: true,
        anunturi: [{
          tip: 'inchiriere', titlu: 'Apartament 3 camere, bloc nou, cu loc de parcare', pret: 3400, garantie: 3400, zile: 14, vizualizari: 211,
          descriere: 'Apartament spațios într-un bloc din 2012, cu lift și loc de parcare subteran inclus. '
            + 'Două balcoane, bucătărie separată, aproape de Iulius Mall și de mijloacele de transport.',
        }],
      },
      {
        denumire: 'Apartament 2 camere Tineretului', tip: 'apartament', judet: 'București', oras: 'București', zona: 'Tineretului',
        adresa: 'Calea Văcărești 210', etaj: 4, nr_camere: 2, suprafata_mp: 58, an_constructie: 1982, max_locatari: 3, are_balcon: true,
        anunturi: [{
          tip: 'inchiriere', titlu: 'Apartament 2 camere lângă Parcul Tineretului, metrou la 3 minute', pret: 3800, garantie: 3800, zile: 7, promovat: true, vizualizari: 305,
          descriere: 'Apartament decomandat, renovat, la 3 minute de metroul Tineretului. Aer condiționat în ambele camere, '
            + 'mașină de spălat vase, boxă la subsol. Contract minim 12 luni.',
        }],
      },
      {
        denumire: 'Apartament 4 camere pentru studenți – Timișoara', tip: 'apartament', judet: 'Timiș', oras: 'Timișoara', zona: 'Complex Studențesc',
        adresa: 'Str. Aleea Studenților 8', etaj: 2, nr_camere: 4, suprafata_mp: 86, an_constructie: 1990, max_locatari: 4, are_balcon: true,
        anunturi: [{
          tip: 'inchiriere', titlu: 'Camere de închiriat în apartament pentru studenți', pret: 3200, pret_o_persoana: 800, locuri_libere: 2, garantie: 800, zile: 0, vizualizari: 177,
          descriere: 'Mai sunt 2 locuri libere într-un apartament cu 4 camere, fiecare student are camera lui. '
            + 'Bucătăria și baia sunt comune. Utilitățile se împart în mod egal. Aproape de Universitatea Politehnica.',
        }],
      },
      {
        denumire: 'Casă cu grădină Sibiu', tip: 'casa', judet: 'Sibiu', oras: 'Sibiu', zona: 'Turnișor',
        adresa: 'Str. Bungardului 17', etaj: null, nr_camere: 4, suprafata_mp: 140, an_constructie: 2008, max_locatari: 5, are_balcon: false,
        anunturi: [{
          tip: 'vanzare', titlu: 'Casă cu 4 camere și grădină de 400 mp, de vânzare', pret: 690000, zile: 30, vizualizari: 89,
          descriere: 'Casă construită în 2008, cu încălzire în pardoseală, garaj și grădină amenajată. '
            + 'Zonă liniștită, aproape de școală și de supermarket. Actele sunt la zi.',
        }],
      },
    ],
  },
  {
    email: 'elena.dumitru@example.com', nume: 'Dumitru', prenume: 'Elena', telefon: '0751333444', oras: 'Iași',
    plan: 'Standard',
    proprietati: [
      {
        denumire: 'Casă Bucium', tip: 'casa', judet: 'Iași', oras: 'Iași', zona: 'Bucium',
        adresa: 'Șos. Bucium 88', etaj: null, nr_camere: 3, suprafata_mp: 110, an_constructie: 2015, max_locatari: 4, are_balcon: false,
        anunturi: [{
          tip: 'inchiriere', titlu: 'Casă 3 camere cu curte, potrivită pentru familie', pret: 3000, garantie: 3000, zile: 10, vizualizari: 64,
          descriere: 'Casă nouă, cu curte împrejmuită și loc de parcare pentru 2 mașini. Încălzire pe gaz, '
            + 'bucătărie complet utilată. Se acceptă animale de companie.',
        }],
      },
      {
        denumire: 'Garsonieră Burdujeni', tip: 'garsoniera', judet: 'Suceava', oras: 'Suceava', zona: 'Burdujeni',
        adresa: 'Str. Gheorghe Doja 5', etaj: 2, nr_camere: 1, suprafata_mp: 28, an_constructie: 1980, max_locatari: 1, are_balcon: true,
        anunturi: [{
          tip: 'inchiriere', titlu: 'Garsonieră mobilată, aproape de gară', pret: 1100, garantie: 1100, zile: 3, vizualizari: 41,
          descriere: 'Garsonieră mobilată, cu balcon închis și centrală proprie. La 5 minute de gara Suceava Burdujeni. '
            + 'Potrivită pentru o persoană.',
        }],
      },
      {
        denumire: 'Apartament 2 camere Tătărași', tip: 'apartament', judet: 'Iași', oras: 'Iași', zona: 'Tătărași',
        adresa: 'Str. Vasile Lupu 70', etaj: 5, nr_camere: 2, suprafata_mp: 50, an_constructie: 1975, max_locatari: 2, are_balcon: true,
        anunturi: [{
          // In asteptare: apare in panoul adminului la „De rezolvat”, ca sa se poata arata moderarea.
          tip: 'inchiriere', titlu: 'Apartament 2 camere, semidecomandat, Tătărași', pret: 1700, garantie: 1700, zile: 20, stare: 'in_asteptare',
          descriere: 'Apartament semidecomandat, cu termopane și ușă metalică. Aproape de piață și de stația de tramvai.',
        }],
      },
      {
        denumire: 'Cameră în apartament – Brașov', tip: 'camera', judet: 'Brașov', oras: 'Brașov', zona: 'Racadău',
        adresa: 'Str. Mihai Eminescu 3', etaj: 1, nr_camere: 1, suprafata_mp: 14, an_constructie: 1988, max_locatari: 1, are_balcon: false,
        anunturi: [{
          // Respins: arata cum vede proprietarul motivul respingerii.
          tip: 'inchiriere', titlu: 'Cameră', pret: 700, zile: 0, stare: 'respins',
          motiv_respingere: 'Titlul și descrierea sunt prea scurte. Spune ce include chiria și unde se află camera.',
          descriere: 'Cameră.',
        }],
      },
    ],
  },
  {
    email: 'mihai.popa@example.com', nume: 'Popa', prenume: 'Mihai', telefon: '0762555666', oras: 'Brașov',
    plan: 'Gratuit',
    proprietati: [
      {
        denumire: 'Garsonieră Tractorul', tip: 'garsoniera', judet: 'Brașov', oras: 'Brașov', zona: 'Tractorul',
        adresa: 'Str. Lungă 150', etaj: 3, nr_camere: 1, suprafata_mp: 35, an_constructie: 2019, max_locatari: 2, are_balcon: true,
        anunturi: [{
          tip: 'inchiriere', titlu: 'Garsonieră nouă în Coresi, cu vedere spre Tâmpa', pret: 1800, garantie: 1800, zile: 2, vizualizari: 120,
          descriere: 'Garsonieră într-un bloc nou din ansamblul Coresi, cu centrală proprie și aer condiționat. '
            + 'Aproape de Coresi Shopping Resort. Loc de parcare contra cost.',
        }],
      },
    ],
  },
];

// Chiriasii demo. favorite / contactari = titlurile anunturilor demo (se cauta dupa titlu).
const CHIRIASI = [
  {
    email: 'ioana.marin@example.com', nume: 'Marin', prenume: 'Ioana', telefon: '0723777888', oras: 'Iași',
    plan: 'Plus',
    favorite: ['Garsonieră lângă Universitate, potrivită pentru studenți', 'Casă 3 camere cu curte, potrivită pentru familie'],
    contactari: ['Garsonieră lângă Universitate, potrivită pentru studenți'],
  },
  {
    email: 'radu.stoica@example.com', nume: 'Stoica', prenume: 'Radu', telefon: '0734999000', oras: 'Cluj-Napoca',
    plan: 'Gratuit',
    favorite: ['Apartament 3 camere, bloc nou, cu loc de parcare'],
    contactari: ['Apartament 3 camere, bloc nou, cu loc de parcare'],
  },
];

// Anunturile de test facute in timpul dezvoltarii: se STERG LOGIC (sters_la), nu fizic – raman in baza
// si se pot restaura din admin (filtrul „Doar cele șterse”).
const ANUNTURI_DE_TEST = {
  // titluri care se termina asa (cele create din colectia Postman)
  sufixe: ['din Postman'],
  // titluri exacte
  titluri: ['daddad', 'daddadaaaa', '1234', '1231111hh', 'fsgsdfdgsgfs'],
};

module.exports = { PLANURI, CHEI_LIMITE, ADMIN, PROPRIETARI, CHIRIASI, ANUNTURI_DE_TEST };
