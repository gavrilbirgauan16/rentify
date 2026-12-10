// Verificarea abonamentelor, ACUM, la cerere (aceeasi pe care serverul o face singur la pornire si la 6 ore):
// reamintiri inainte de reinnoire, reinnoiri cu plata simulata, trecerea pe Gratuit - cu emailurile lor.
// Folosire:  npm run abonamente:verifica
// E sigur sa o rulezi oricand, chiar si cu serverul pornit: nimic nu se plateste sau nu se trimite de doua ori.
require('dotenv/config');
const context = require('../src/Repository_CodeFirst/context');
const { container } = require('../infrastructura/container'); // serviciile si consumatorii (emailurile), ca in aplicatie

async function main() {
  const r = await container.createScope().resolve('reinnoiri').ruleaza();
  console.log(`Abonamente verificate: ${r.verificate} (cele care se termina in urmatoarele 7 zile sau s-au terminat).`);
  console.log(`  reamintiri trimise:  ${r.reamintiri}`);
  console.log(`  reinnoite automat:   ${r.reinnoite}`);
  console.log(`  trecute pe Gratuit:  ${r.gratuit}`);
  if (r.erori) {
    console.log(`  ERORI:               ${r.erori} (detaliile in logs/aplicatie-<data>.log)`);
    process.exitCode = 1;
  }
}

main()
  .catch((e) => { console.error(`Verificarea a esuat: ${e.message}`); process.exitCode = 1; })
  .finally(() => context.$disconnect());
