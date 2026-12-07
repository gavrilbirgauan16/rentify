// Iesirea din cont (din paginile adminului) si adresa veche de conectare.
// Conectarea propriu-zisa e in interfata React (/intrare), pentru toate rolurile.
const express = require('express');
const { actiune } = require('../infrastructura/container'); // DI: controllerele isi primesc serviciile
const AutentificareController = require('../controllers/AutentificareController');

const router = express.Router();

// Adresa veche a paginii de conectare (EJS) duce la cea noua, cu tot cu "unde voia sa ajunga" (?de=...).
router.get('/autentificare', (req, res) => {
  const unde = new URLSearchParams(req.query).toString();
  res.redirect(301, `/intrare${unde ? `?${unde}` : ''}`);
});
router.post('/iesire', actiune(AutentificareController, 'iesire'));

module.exports = router;
