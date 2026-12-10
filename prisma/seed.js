// Date demo pentru prezentare: planurile cu limitele lor, conturi demo (proprietari, chiriasi), proprietati si
// anunturi realiste, favorite si contactari. Anunturile de test din dezvoltare sunt sterse LOGIC.
//
// Folosire (CMD):  npm run date-demo -- ParolaDemo123
//   Parola se da la rulare si se salveaza DOAR ca amprenta scrypt (nu ajunge in Git sau in fisiere).
//
// Scriptul e IDEMPOTENT: se poate rula de oricate ori. Creeaza doar ce lipseste si nu dubleaza nimic;
// la fiecare rulare, parola conturilor demo devine cea data acum. Totul ruleaza intr-o singura tranzactie:
// daca ceva nu merge, nu se salveaza nimic (baza ramane ca inainte).
//
// De ce Prisma direct si nu accesorii: ca migrarile, seed-ul e o unealta de pregatire a bazei, nu face
// parte din aplicatie (accesorii raman singurii care vorbesc cu baza in timpul rularii aplicatiei).
const context = require('../src/Repository_CodeFirst/context');
const D = require('../servicii/date');
const { hashParola, verificaReguliParola } = require('../servicii/parole');
const { abonamentGratuit } = require('../models/AbonamentViewModel');
const DATE = require('./date-demo');

// Starile pe care un anunt sters nu le poate avea (CHECK anunt_sters_check din baza).
const STARI_NEPERMISE_LA_STERS = ['activ', 'in_asteptare'];

async function asiguraRoluri(tx) {
  const roluri = {};
  for (const nume of ['admin', 'proprietar', 'chirias']) {
    roluri[nume] = await tx.rol.upsert({ where: { nume }, update: {}, create: { nume } });
  }
  return roluri;
}

// Planurile: create daca lipsesc (cu preturile din date-demo.js); daca exista, preturile raman neatinse.
// Limitele administrate de seed se aduc la valorile din date-demo.js; o cheie lipsa = nelimitat (randul se sterge).
async function asiguraPlanuri(tx, roluri) {
  const planuri = {};
  for (const [rol, lista] of Object.entries(DATE.PLANURI)) {
    planuri[rol] = {};
    for (const p of lista) {
      const plan = await tx.plan_abonament.upsert({
        where: { rol_id_nume: { rol_id: roluri[rol].id, nume: p.nume } },
        update: {},
        create: { rol_id: roluri[rol].id, nume: p.nume, descriere: p.descriere, pret_lunar: p.pret_lunar, pret_anual: p.pret_anual },
      });
      for (const cheie of DATE.CHEI_LIMITE[rol]) {
        const valoare = p.limite[cheie];
        if (valoare === undefined) {
          await tx.limita_plan.deleteMany({ where: { plan_id: plan.id, cheie } });
        } else {
          await tx.limita_plan.upsert({
            where: { plan_id_cheie: { plan_id: plan.id, cheie } },
            update: { valoare },
            create: { plan_id: plan.id, cheie, valoare },
          });
        }
      }
      planuri[rol][p.nume] = plan;
    }
  }
  return planuri;
}

// Contul demo: creat daca lipseste; la fiecare rulare primeste parola data acum si e adus in starea „gata de folosit”.
function asiguraUtilizator(tx, u, rolId, parolaHash) {
  const comun = { parola_hash: parolaHash, stare: 'activ', email_verificat: true, schimba_parola: false };
  return tx.utilizator.upsert({
    where: { email: u.email },
    update: comun,
    create: { ...comun, email: u.email, nume: u.nume, prenume: u.prenume, telefon: u.telefon, oras: u.oras ?? null, rol_id: rolId },
  });
}

// Abonamentul: doar daca utilizatorul nu are deja unul activ (nu ii schimbam planul ales intre timp).
// Planurile platite: anual, platit azi (plata simulata, ca in aplicatie), cu reinnoire automata.
async function asiguraAbonament(tx, utilizator, plan, azi) {
  const existent = await tx.abonament.findFirst({
    where: { utilizator_id: utilizator.id, stare: 'activ', data_sfarsit: { gte: D.catreDate(azi) } },
  });
  if (existent) return false;
  const pret = Number(plan.pret_anual);
  if (pret === 0) {
    await tx.abonament.create({ data: { ...abonamentGratuit(plan.id, azi), utilizator_id: utilizator.id } });
    return true;
  }
  const abonament = await tx.abonament.create({
    data: {
      utilizator_id: utilizator.id, plan_id: plan.id, perioada: 'anual', pret, stare: 'activ', reinnoire_automata: true,
      data_inceput: D.catreDate(azi), data_sfarsit: D.catreDate(D.sfarsitPerioada(azi, 'anual')),
    },
  });
  await tx.plata_abonament.create({
    data: { abonament_id: abonament.id, suma: pret, data_platii: new Date(), metoda: 'card', referinta: `DEMO-${abonament.id}` },
  });
  return true;
}

// Proprietatea si anunturile ei: create doar daca lipsesc (cautare dupa proprietar + denumire, apoi proprietate + titlu).
// Anunturile existente NU se modifica: daca au fost aprobate / respinse / editate in timpul prezentarii, raman asa.
async function asiguraProprietate(tx, proprietarId, p, azi, numar) {
  const { anunturi, ...date } = p;
  let proprietate = await tx.proprietate.findFirst({ where: { proprietar_id: proprietarId, denumire: date.denumire } });
  if (!proprietate) {
    proprietate = await tx.proprietate.create({ data: { ...date, proprietar_id: proprietarId, stare: 'liber' } });
    numar.proprietati++;
  }
  for (const a of anunturi) {
    const existent = await tx.anunt.findFirst({ where: { proprietate_id: proprietate.id, titlu: a.titlu } });
    if (existent) continue;
    const { zile, stare = 'activ', ...rest } = a;
    await tx.anunt.create({
      data: {
        ...rest,
        proprietate_id: proprietate.id,
        stare,
        aprobat_la: stare === 'activ' ? new Date() : null,
        disponibil_de_la: D.catreDate(D.adunaZile(azi, zile ?? 0)),
      },
    });
    numar.anunturi++;
  }
}

// Favoritele si contactarile chiriasului (dupa titlul anuntului demo, doar anunturi nesterse).
async function asiguraActivitateChirias(tx, chirias, c, numar) {
  const anunt = (titlu) => tx.anunt.findFirst({ where: { titlu, sters_la: null } });
  for (const titlu of c.favorite) {
    const a = await anunt(titlu);
    if (!a) continue;
    const r = await tx.favorit.createMany({ data: [{ utilizator_id: chirias.id, anunt_id: a.id }], skipDuplicates: true });
    numar.favorite += r.count;
  }
  for (const titlu of c.contactari) {
    const a = await anunt(titlu);
    if (!a) continue;
    const exista = await tx.contactare.findFirst({ where: { anunt_id: a.id, chirias_id: chirias.id } });
    if (exista) continue;
    await tx.contactare.create({ data: { anunt_id: a.id, chirias_id: chirias.id } });
    numar.contactari++;
  }
}

// Anunturile de test: sters_la = acum. Cele active / in asteptare devin intai „inactiv” (cerut de CHECK).
async function stergeAnunturileDeTest(tx) {
  const deTest = {
    sters_la: null,
    OR: [
      ...DATE.ANUNTURI_DE_TEST.sufixe.map((s) => ({ titlu: { endsWith: s } })),
      { titlu: { in: DATE.ANUNTURI_DE_TEST.titluri } },
    ],
  };
  const acum = new Date();
  const a = await tx.anunt.updateMany({
    where: { ...deTest, stare: { in: STARI_NEPERMISE_LA_STERS } },
    data: { stare: 'inactiv', sters_la: acum },
  });
  const b = await tx.anunt.updateMany({ where: deTest, data: { sters_la: acum } });
  return a.count + b.count;
}

function numeleBazei() {
  try {
    return new URL(process.env.DATABASE_URL).pathname.slice(1) || '(necunoscută)';
  } catch {
    return '(necunoscută)';
  }
}

async function main() {
  const parola = process.argv[2];
  const eroare = verificaReguliParola(parola);
  if (eroare) {
    console.log('Folosire: npm run date-demo -- <parola pentru conturile demo>');
    console.log(eroare);
    process.exitCode = 1;
    return;
  }

  console.log(`Pregătesc datele demo în baza "${numeleBazei()}"...`);
  const parolaHash = await hashParola(parola);
  const azi = D.azi();
  const numar = { conturi: 0, abonamente: 0, proprietati: 0, anunturi: 0, favorite: 0, contactari: 0, sterse: 0 };

  await context.$transaction(async (tx) => {
    const roluri = await asiguraRoluri(tx);
    const planuri = await asiguraPlanuri(tx, roluri);

    const admini = await tx.utilizator.count({ where: { rol_id: roluri.admin.id } });
    if (admini === 0) {
      await asiguraUtilizator(tx, DATE.ADMIN, roluri.admin.id, parolaHash);
      numar.conturi++;
    }

    for (const p of DATE.PROPRIETARI) {
      const u = await asiguraUtilizator(tx, p, roluri.proprietar.id, parolaHash);
      numar.conturi++;
      if (await asiguraAbonament(tx, u, planuri.proprietar[p.plan], azi)) numar.abonamente++;
      for (const proprietate of p.proprietati) await asiguraProprietate(tx, u.id, proprietate, azi, numar);
    }

    for (const c of DATE.CHIRIASI) {
      const u = await asiguraUtilizator(tx, c, roluri.chirias.id, parolaHash);
      numar.conturi++;
      if (await asiguraAbonament(tx, u, planuri.chirias[c.plan], azi)) numar.abonamente++;
      await asiguraActivitateChirias(tx, u, c, numar);
    }

    numar.sterse = await stergeAnunturileDeTest(tx);
  }, { timeout: 60000 });

  console.log('Gata. Planurile și limitele sunt la zi.');
  console.log(`  conturi demo (parola dată acum): ${numar.conturi}`);
  console.log(`  noi: ${numar.abonamente} abonamente, ${numar.proprietati} proprietăți, ${numar.anunturi} anunțuri, `
    + `${numar.favorite} favorite, ${numar.contactari} contactări`);
  console.log(`  anunțuri de test șterse logic: ${numar.sterse}`);
  console.log('Repornește serverul (planurile și anunțurile publice sunt ținute în cache).');
}

main()
  .catch((e) => {
    console.error('Eroare (nu s-a salvat nimic):', e.message);
    process.exitCode = 1;
  })
  .finally(() => context.$disconnect());
