// Iesirea din cont pentru paginile adminului (EJS). Intrarea in cont e in interfata React (/intrare),
// pentru toate rolurile, prin API (POST /api/auth/login); adminul e trimis apoi la panou.
module.exports = function AutentificareController() {
  // POST /iesire - iesirea din cont (POST, nu link: un link s-ar putea apasa fara voie)
  function iesire(req, res) {
    req.session.destroy(() => {
      res.clearCookie('rentify.sid');
      res.redirect('/intrare');
    });
  }

  return { iesire };
};
