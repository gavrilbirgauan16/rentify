// Aplicatie consola: afiseaza date din baza rentify_cf, creata prin Code First.
const context = require('../Repository_CodeFirst/context');
// Accesorii ii construieste containerul DI, exact ca in aplicatie (laboratorul 10).
const { container } = require('../../infrastructura/container');
const scop = container.createScope();

const utilizatori = scop.resolve('utilizatorAccessor');
const proprietati = scop.resolve('proprietateAccessor');
const anunturi = scop.resolve('anuntAccessor');

async function main() {
  console.log('=== Toti utilizatorii ===');
  for (const u of await utilizatori.getAll()) {
    console.log(`${u.id}. ${u.prenume} ${u.nume} - ${u.email} - rol: ${u.rol.nume} - oras: ${u.oras ?? '-'} - limba: ${u.limba_preferata}`);
  }

  console.log('\n=== Chiriasii ===');
  for (const u of await utilizatori.getByRol('chirias')) {
    console.log(`- ${u.prenume} ${u.nume}`);
  }

  // Interogarile din accesori de la laboratorul 3, acum pe baza creata prin Code First.
  console.log('\n=== Proprietati libere in Suceava ===');
  for (const p of await proprietati.getLibereInOras('Suceava')) {
    console.log(`- ${p.denumire}, ${p.suprafata_mp ?? '?'} mp`);
  }

  console.log('\n=== Inchirieri intre 1000 si 2500 lei ===');
  for (const a of await anunturi.getInchirieriIntrePreturi(1000, 2500)) {
    console.log(`- ${a.titlu}: ${a.pret} ${a.moneda}`);
  }

  console.log('\n=== Vizionari programate (modelul nou) ===');
  const vizionari = await context.vizionare.findMany({ include: { utilizator: true } });
  console.log(`Numar de vizionari: ${vizionari.length}`);
}

main()
  .catch((eroare) => {
    console.error('Eroare:', eroare.message);
    process.exitCode = 1;
  })
  .finally(() => context.$disconnect());