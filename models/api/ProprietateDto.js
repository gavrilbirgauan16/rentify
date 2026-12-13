// DTO-ul pentru proprietati: ce PRIMESTE si ce TRIMITE API-ul "Proprietatile mele".

// ---- INTRARE ----
// JSON -> campurile formularului: in JSON balconul vine true / false, formularul trimite "on".
// proprietar_id NU se citeste niciodata din cerere (il pune serviciul, din sesiune).
const dinJson = (b) => ({ ...b, are_balcon: b.are_balcon === true ? 'on' : '', proprietar_id: undefined });

// ---- IESIRE ----
// Ce vede proprietarul despre o proprietate a lui.
const catreDto = (p) => ({
  id: p.id,
  denumire: p.denumire,
  tip: p.tip,
  judet: p.judet,
  oras: p.oras,
  zona: p.zona ?? null,
  nr_camere: p.nr_camere,
  suprafata_mp: p.suprafata_mp === null || p.suprafata_mp === undefined ? null : Number(p.suprafata_mp),
  max_locatari: p.max_locatari,
  are_balcon: p.are_balcon,
  stare: p.stare,
  ...(p._count ? { anunturi_active: p._count.anunt } : {}),
});

module.exports = { catreDto, dinJson };
