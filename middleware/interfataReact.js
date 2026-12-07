// Interfata React servita de ACELASI server Express (un singur server, un singur port):
//   /api/...    - API-ul (JSON)              /admin/... - panoul adminului (EJS, MVC)
//   /uploads/.. - pozele anunturilor         orice alta pagina - interfata React (client/dist, construita cu Vite)
//
// Interfata trebuie construita intai: npm run build --prefix client (fisierele ajung in client/dist).
// In timpul lucrului se poate folosi in continuare Vite (npm run dev in client/, portul 5173), cu reincarcare la salvare.
const fs = require('fs');
const path = require('path');
const express = require('express');

const DIST = path.join(__dirname, '..', 'client', 'dist');
const INDEX = path.join(DIST, 'index.html');

// Adresele paginilor EJS de utilizator care au fost inlocuite de React (linkuri vechi, salvate in browser).
const ADRESE_VECHI = {
  '/cont/parola': '/cont',
  '/cont/email': '/cont',
  '/inregistrare/trimis': '/inregistrare',
  '/confirmare/retrimite': '/intrare',
  '/proprietar/anunturi/create': '/proprietar/anunturi/nou',
  '/proprietar/proprietati/create': '/proprietar/proprietati/nou',
};

// Adresele care NU sunt pagini React (le trateaza alte rute; daca ajung aici, raspunsul e 404 obisnuit).
const NU_E_REACT = /^\/(api|admin|uploads|vendor|iesire)(\/|$)/;

// Exista interfata construita? (verificat la fiecare cerere: dupa un build nou nu trebuie repornit serverul)
const eConstruita = () => fs.existsSync(INDEX);

function interfataReact() {
  const router = express.Router();

  router.get(Object.keys(ADRESE_VECHI), (req, res) => res.redirect(301, ADRESE_VECHI[req.path]));
  // /proprietar/anunturi/12/edit (EJS) -> /proprietar/anunturi/12 (React)
  router.get(/^\/proprietar\/(anunturi|proprietati)\/(\d+)\/edit$/, (req, res) => res.redirect(301, req.path.replace(/\/edit$/, '')));

  // Fisierele construite. Cele din assets/ au amprenta continutului in nume (index-a1b2c3.js): se pot tine
  // in cache un an, pentru ca la o versiune noua se schimba si numele. index.html NU se tine in cache.
  // Un fisier lipsa din assets/ (ex. dupa un build nou, o pagina veche cere fisierul de dinainte) -> 404 simplu,
  // NU index.html (browserul ar primi HTML in loc de JavaScript) si nici eroare de server.
  router.use('/assets', express.static(path.join(DIST, 'assets'), { immutable: true, maxAge: '1y' }), (req, res) => res.sendStatus(404));
  router.use(express.static(DIST, { index: false }));

  // Orice alta pagina (GET, cerere de browser): index.html, iar React Router alege pagina dupa adresa.
  router.use((req, res, next) => {
    if (req.method !== 'GET' || NU_E_REACT.test(req.path) || !req.accepts('html')) return next();
    if (!eConstruita()) {
      return res.status(503).render('eroare', {
        titlu: 'Interfața nu este construită',
        mesaj_eroare: 'Rulează „npm run build --prefix client” (sau folosește Vite: „npm run dev” în client/, portul 5173).',
      });
    }
    res.set('Cache-Control', 'no-cache'); // la fiecare deschidere, browserul intreaba daca a aparut o versiune noua
    res.sendFile(INDEX);
  });
  return router;
}

module.exports = { interfataReact, ADRESE_VECHI };
