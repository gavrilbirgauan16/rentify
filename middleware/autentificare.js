// Middleware-uri pentru autentificare si roluri.

// La fiecare cerere: daca in sesiune e un utilizator, il incarcam din baza de date
// (asa vedem imediat daca intre timp a fost blocat) si il punem la dispozitia paginilor.
// Serviciul il luam din containerul CERERII (req.container, pus de infrastructura/container.js): un middleware
// nu e construit de container ca un controller, asa ca isi cere singur dependinta din scope-ul cererii.
async function incarcaUtilizator(req, res, next) {
  res.locals.utilizator = null;
  const id = req.session.utilizatorId;
  if (!id) return next();

  const u = await req.container.cradle.autentificare.utilizatorPentruSesiune(id);
  if (!u || u.stare === 'blocat') {
    delete req.session.utilizatorId; // contul nu mai exista sau a fost blocat: il deconectam
    return next();
  }
  // nume = numele complet pentru afisare; prenume / numeFamilie separat (ex. pentru API: "Ana Maria" + "Popescu").
  res.locals.utilizator = {
    id: u.id, nume: `${u.prenume} ${u.nume}`, prenume: u.prenume, numeFamilie: u.nume,
    email: u.email, rol: u.rol.nume, schimbaParola: u.schimba_parola,
  };
  next();
}

// Pagina (adminului) cere un utilizator conectat; altfel trimitem la intrarea in cont din interfata React,
// cu adresa la care voia sa ajunga (?de=/admin/...), ca dupa conectare sa revina acolo.
function cereAutentificare(req, res, next) {
  if (res.locals.utilizator) return next();
  const de = req.method === 'GET' ? `?de=${encodeURIComponent(req.originalUrl)}` : '';
  res.redirect(`/intrare${de}`);
}

// Pagina cere unul dintre rolurile date, ex. cereRol('admin').
function cereRol(...roluri) {
  return (req, res, next) => {
    if (roluri.includes(res.locals.utilizator.rol)) return next();
    res.status(403).render('eroare', { titlu: 'Nu ai acces', mesaj_eroare: 'Contul tău nu are drept să vadă această pagină.' });
  };
}

// Cine s-a conectat cu o parola temporara (data de admin la resetare) trebuie sa-si aleaga una noua inainte de
// orice altceva: paginile adminului il trimit la "Contul meu" (React), care ii arata doar formularul de parola.
// (Interfata React face singura asta, iar API-ul refuza restul - vezi cereAutentificareApi.)
function cereParolaNoua(req, res, next) {
  if (!res.locals.utilizator?.schimbaParola) return next();
  res.redirect('/cont');
}

// ===== Variantele pentru API: raspund cu JSON (401 / 403), nu cu redirect, ca interfata React sa stie ce sa faca =====

// Cerere API care are nevoie doar de un cont conectat, chiar si cu parola temporara de la admin.
// Folosita DOAR la schimbarea parolei: altfel cine are parola temporara ar ramane blocat pentru totdeauna.
function cereConectatApi(req, res, next) {
  if (!res.locals.utilizator) return res.status(401).json({ eroare: 'Trebuie să fii conectat.' });
  next();
}

// Cerere API care are nevoie de un cont conectat (si de o parola aleasa de el, nu una temporara de la admin).
function cereAutentificareApi(req, res, next) {
  const u = res.locals.utilizator;
  if (!u) return res.status(401).json({ eroare: 'Trebuie să fii conectat.' });
  if (u.schimbaParola) return res.status(403).json({ eroare: 'Ai primit o parolă temporară. Alege-ți întâi o parolă nouă.', schimba_parola: true });
  next();
}

// Cerere API pentru anumite roluri, ex. cereRolApi('chirias'). Se pune DUPA cereAutentificareApi.
function cereRolApi(...roluri) {
  return (req, res, next) => {
    if (roluri.includes(res.locals.utilizator.rol)) return next();
    res.status(403).json({ eroare: 'Contul tău nu are acces la această acțiune.' });
  };
}

module.exports = { incarcaUtilizator, cereAutentificare, cereRol, cereParolaNoua, cereConectatApi, cereAutentificareApi, cereRolApi };