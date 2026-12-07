// Limitarea numarului de cereri (express-rate-limit), cu aceleasi setari in toata aplicatia.
//
// De ce nu direct rateLimit(): limitatorul numara cererile dupa adresa IP (req.ip), pe care Express o citeste din
// conexiune. Daca clientul inchide conexiunea INAINTE ca cererea sa ajunga la limitator (ex. interfata React anuleaza
// o cerere veche cand schimbi pagina, iar serverul inca astepta sesiunea din baza de date), req.ip devine gol si
// biblioteca se oprea cu eroare ("The data argument ... Received undefined").
// Nu sarim peste numarare cand lipseste adresa (un atacator ar anula intentionat cererile ca sa nu fie numarate):
// folosim adresa retinuta LA INCEPUTUL cererii, cand conexiunea era sigur deschisa (vezi retineAdresaClientului).
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// Middleware pus la inceputul aplicatiei (app.js): retine adresa clientului cat conexiunea e deschisa.
function retineAdresaClientului(req, res, next) {
  req.adresaClient = req.ip;
  next();
}

// Cheia dupa care se numara: adresa de acum sau, daca intre timp conexiunea s-a inchis, cea de la inceput.
// ipKeyGenerator: adresele IPv6 se grupeaza pe retea (altfel cineva ar putea schimba adresa la fiecare cerere).
function cheiaClientului(req) {
  return ipKeyGenerator(req.ip ?? req.adresaClient ?? 'necunoscut');
}

// limitaCereri({ windowMs, limit, handler, ... }) - optiunile date le inlocuiesc pe cele implicite.
function limitaCereri(optiuni) {
  return rateLimit({ standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: cheiaClientului, ...optiuni });
}

module.exports = { limitaCereri, retineAdresaClientului, cheiaClientului };
