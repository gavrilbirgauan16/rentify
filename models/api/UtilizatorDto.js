// DTO-urile pentru utilizator: ce TRIMITE API-ul despre cont. Parola (nici macar amprenta ei) nu apare niciodata.

// Ce afla interfata despre utilizatorul conectat (fara parola, fara date in plus).
const catreDtoSesiune = (u) => ({
  id: u.id,
  prenume: u.prenume,
  nume: u.nume,
  email: u.email,
  rol: u.rol?.nume ?? u.rol,
  schimba_parola: Boolean(u.schimba_parola ?? u.schimbaParola), // parola temporara: interfata il trimite intai la schimbarea ei
});

// Ce vede utilizatorul despre contul lui (pagina "Contul meu").
const catreDtoProfil = (p) => ({
  id: p.id,
  email: p.email,
  prenume: p.prenume,
  nume: p.nume,
  telefon: p.telefon ?? null,
  oras: p.oras ?? null,
  rol: p.rol?.nume ?? null,
  email_verificat: p.email_verificat,
  creat_la: p.creat_la ? p.creat_la.toISOString() : null,
});

module.exports = { catreDtoSesiune, catreDtoProfil };
