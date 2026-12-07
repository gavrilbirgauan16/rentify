// Serverul Rentify "in fundal": pornit fara fereastra, oprit, verificat, cu jurnalul intr-un fisier,
// si pornirea automata la logarea in Windows (Task Scheduler / Planificator de activitati).
//
// Folosire (in CMD, din folderul proiectului):
//   npm run server:porneste   - porneste serverul in fundal (fara fereastra) si verifica ca raspunde
//   npm run server:opreste    - il opreste
//   npm run server:stare      - ruleaza? pe ce adresa?
//   npm run server:jurnal     - ultimele randuri scrise de server (erori, emailuri, pornire)
//   npm run server:automat    - porneste singur la fiecare logare in Windows (Task Scheduler)
//   npm run server:manual     - opreste pornirea automata
//
// Un singur server, pe http://localhost:<PORT> (implicit 3000): interfata React (client/dist), API-ul si adminul.
// Interfata trebuie construita inainte (si dupa fiecare schimbare in client/): npm run build --prefix client
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');

const RADACINA = path.join(__dirname, '..');
process.chdir(RADACINA); // .env si fisierele relative se citesc din folderul proiectului, oricine porneste scriptul
const config = require('../config'); // verifica .env (se opreste cu mesaj clar daca lipseste ceva)

const PORT = config.port;
const ADRESA = `http://localhost:${PORT}`;
const DOSAR_JURNAL = path.join(RADACINA, 'logs');
const JURNAL = path.join(DOSAR_JURNAL, 'server.log');
const FISIER_PID = path.join(DOSAR_JURNAL, 'server.pid');
const MARIME_MAXIMA = 5 * 1024 * 1024; // 5 MB: jurnalul vechi devine server.log.1
const NUME_ACTIVITATE = 'Rentify - serverul aplicatiei'; // numele din Task Scheduler

// Raspunde serverul? (o cerere mica la API, care nu atinge baza de date)
function raspunde() {
  return new Promise((gata) => {
    const cerere = http.get(`${ADRESA}/api/auth/csrf`, { timeout: 2000 }, (r) => { r.resume(); gata(r.statusCode === 200); });
    cerere.on('error', () => gata(false));
    cerere.on('timeout', () => { cerere.destroy(); gata(false); });
  });
}

// Procesul pornit de noi (id-ul lui e in logs/server.pid) mai traieste?
function pidSalvat() {
  try {
    const pid = Number(fs.readFileSync(FISIER_PID, 'utf8'));
    process.kill(pid, 0); // semnalul 0 nu opreste nimic: doar verifica daca procesul exista
    return pid;
  } catch {
    return null;
  }
}

const asteapta = (ms) => new Promise((r) => setTimeout(r, ms));

async function porneste() {
  if (await raspunde()) {
    const pid = pidSalvat();
    console.log(pid
      ? `Serverul ruleaza deja, la ${ADRESA} (proces ${pid}).`
      : `Portul ${PORT} e deja folosit (probabil "npm start" sau "npm run dev" intr-o fereastra). Inchide-l intai.`);
    return;
  }
  if (!fs.existsSync(path.join(RADACINA, 'client', 'dist', 'index.html'))) {
    console.log('Atentie: interfata React nu e construita. Ruleaza intai: npm run build --prefix client');
  }
  fs.mkdirSync(DOSAR_JURNAL, { recursive: true });
  if (fs.existsSync(JURNAL) && fs.statSync(JURNAL).size > MARIME_MAXIMA) fs.renameSync(JURNAL, `${JURNAL}.1`);
  const iesire = fs.openSync(JURNAL, 'a');
  fs.writeSync(iesire, `\n===== Pornit la ${new Date().toLocaleString('ro-RO')} =====\n`);

  const copil = spawn(process.execPath, ['app.js'], {
    cwd: RADACINA,
    detached: true,       // traieste mai departe si dupa ce scriptul acesta se termina
    windowsHide: true,    // fara fereastra
    stdio: ['ignore', iesire, iesire], // tot ce scrie serverul ajunge in logs/server.log
    // Linkurile din emailuri trebuie sa duca la ACEST server (interfata e servita tot de el), nu la Vite (5173).
    // Fara NODE_ENV=production: pe http://localhost, cookie-ul de sesiune "doar HTTPS" n-ar mai merge.
    env: { ...process.env, APP_URL: ADRESA },
  });
  fs.writeFileSync(FISIER_PID, String(copil.pid));
  copil.unref();

  for (let i = 0; i < 30; i++) { // cel mult ~15 secunde
    await asteapta(500);
    if (await raspunde()) {
      console.log(`Serverul a pornit: ${ADRESA}  (jurnalul: logs/server.log)`);
      return;
    }
    if (!pidSalvat()) break; // procesul s-a oprit singur (ex. baza de date oprita)
  }
  console.log('Serverul nu raspunde. Uita-te in jurnal: npm run server:jurnal');
  process.exitCode = 1;
}

async function opreste() {
  const pid = pidSalvat();
  if (!pid) {
    console.log(await raspunde()
      ? `Pe portul ${PORT} ruleaza un server pornit altfel (ex. "npm start" intr-o fereastra): opreste-l de acolo (Ctrl+C).`
      : 'Serverul nu ruleaza.');
    return;
  }
  // Pe Windows, opreste procesul imediat (conexiunile la baza de date se inchid odata cu el).
  process.kill(pid);
  fs.rmSync(FISIER_PID, { force: true });
  for (let i = 0; i < 10 && (await raspunde()); i++) await asteapta(300);
  console.log('Serverul a fost oprit.');
}

async function stare() {
  const pid = pidSalvat();
  const merge = await raspunde();
  if (merge && pid) console.log(`Ruleaza in fundal: ${ADRESA} (proces ${pid}).`);
  else if (merge) console.log(`Pe ${ADRESA} raspunde un server pornit altfel (ex. "npm start" intr-o fereastra).`);
  else console.log('Serverul nu ruleaza. Porneste-l cu: npm run server:porneste');
  console.log(`Pornire automata la logare: ${activitateExista() ? 'DA' : 'nu'}`);
}

function jurnal() {
  if (!fs.existsSync(JURNAL)) return console.log('Jurnalul e gol (serverul n-a fost pornit in fundal inca).');
  const randuri = fs.readFileSync(JURNAL, 'utf8').trimEnd().split(/\r?\n/);
  console.log(randuri.slice(-40).join('\n'));
  console.log(`\n(ultimele ${Math.min(40, randuri.length)} randuri din logs/server.log)`);
}

// ----- Pornirea automata: o activitate in Task Scheduler, la logarea utilizatorului curent -----
const schtasks = (argumente) => execFileSync('schtasks', argumente, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function activitateExista() {
  try {
    schtasks(['/Query', '/TN', NUME_ACTIVITATE]);
    return true;
  } catch {
    return false;
  }
}

function activeaza() {
  // Ce ruleaza Windows la logare: node.exe (acelasi cu care rulezi acum) + acest script + "porneste".
  const comanda = `"${process.execPath}" "${__filename}" porneste`;
  try {
    schtasks(['/Create', '/F', '/TN', NUME_ACTIVITATE, '/SC', 'ONLOGON', '/RL', 'LIMITED', '/TR', comanda]);
    console.log(`Gata: serverul porneste singur la fiecare logare in Windows ("${NUME_ACTIVITATE}" in Task Scheduler).`);
    console.log(`Il poti porni si acum: npm run server:porneste`);
  } catch (e) {
    const mesaj = String(e.stderr || e.message).trim();
    console.log(`Windows a refuzat crearea activitatii: ${mesaj}`);
    if (/acces|access/i.test(mesaj)) {
      console.log('Deschide CMD "ca administrator" (clic dreapta pe Command Prompt -> Run as administrator) si ruleaza din nou comanda.');
    }
    process.exitCode = 1;
  }
}

function dezactiveaza() {
  if (!activitateExista()) return console.log('Pornirea automata nu era activata.');
  try {
    schtasks(['/Delete', '/F', '/TN', NUME_ACTIVITATE]);
    console.log('Pornirea automata a fost oprita. (Serverul pornit acum ramane pornit: npm run server:opreste)');
  } catch (e) {
    console.log(`Windows a refuzat stergerea activitatii: ${String(e.stderr || e.message).trim()}`);
    process.exitCode = 1;
  }
}

const COMENZI = { porneste, opreste, stare, jurnal, activeaza, dezactiveaza };
const comanda = process.argv[2];
if (!COMENZI[comanda]) {
  console.log(`Folosire: node scripts/server.js <${Object.keys(COMENZI).join(' | ')}>`);
  process.exitCode = 1;
} else {
  Promise.resolve(COMENZI[comanda]()).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
