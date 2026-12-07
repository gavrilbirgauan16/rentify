// Rutele pentru contul utilizatorului conectat (/cont/...), pentru orice rol: profil, parola, email.
const express = require('express');
const { actiune } = require('../infrastructura/container'); // DI: controllerele isi primesc serviciile
const { limitaCereri } = require('../middleware/limitaCereri'); // express-rate-limit, cu setarile comune
const { cereAutentificare } = require('../middleware/autentificare');
const ContController = require('../controllers/ContController');

const router = express.Router();
router.use(cereAutentificare);

// Ca la login: cel mult 10 incercari in 15 minute (nu se poate ghici parola curenta de aici). Comuna pentru parola si email.
const limitaParola = limitaCereri({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  handler: (req, res) => {
    const erori = { parola_curenta: 'Prea multe încercări. Încearcă din nou peste 15 minute.' };
    if (req.path === '/email') return res.status(429).render('cont/email', { email: String(req.body.email || ''), erori, sectiune: 'cont' });
    res.status(429).render('cont/parola', { erori, obligatoriu: res.locals.utilizator.schimbaParola, sectiune: 'cont' });
  },
});

router.get('/', actiune(ContController, 'profilGet'));
router.post('/', actiune(ContController, 'profilPost'));
router.get('/parola', actiune(ContController, 'parolaGet'));
router.post('/parola', limitaParola, actiune(ContController, 'parolaPost'));
router.get('/email', actiune(ContController, 'emailGet'));
router.post('/email', limitaParola, actiune(ContController, 'emailPost'));

module.exports = router;
