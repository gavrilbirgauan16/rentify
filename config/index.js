// Toate setarile aplicatiei, citite O SINGURA DATA din fisierul .env si verificate la pornire.
// Daca lipseste ceva important, aplicatia se opreste imediat cu un mesaj clar (mai bine decat sa mearga "pe jumatate").
require('dotenv/config');

function obligatoriu(nume) {
  const valoare = process.env[nume];
  if (!valoare) {
    console.error(`Lipseste setarea ${nume} din fisierul .env (vezi .env.example).`);
    process.exit(1);
  }
  return valoare;
}

const sessionSecret = obligatoriu('SESSION_SECRET');
if (sessionSecret.length < 32) {
  console.error('SESSION_SECRET e prea scurt (minim 32 de caractere). Genereaza unul nou, vezi README.md.');
  process.exit(1);
}

// Cheia pentru API (Post / Put). Optionala: daca lipseste, API-ul merge doar pentru citire.
const apiKey = process.env.API_KEY || null;
if (apiKey && apiKey.length < 32) {
  console.error('API_KEY e prea scurt (minim 32 de caractere). Genereaza unul ca la SESSION_SECRET, vezi .env.example.');
  process.exit(1);
}

// Trimiterea emailurilor (SMTP, ex. Gmail). Optionala: fara ea, emailurile se afiseaza doar in consola
// (bun pentru dezvoltare). Daca se completeaza, trebuie completate toate.
// In TESTE (NODE_ENV=test) nu se trimite NICIODATA un email real: testele folosesc adrese inventate
// (ex. ...@test.rentify), iar "dotenv/config" de mai sus completeaza din .env ce lipseste din .env.test -
// inclusiv SMTP-ul real. Fara aceasta regula, fiecare rulare a testelor ar trimite zeci de emailuri adevarate.
const esteTest = process.env.NODE_ENV === 'test';
const smtp = process.env.SMTP_HOST && !esteTest
  ? {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 465,
    user: obligatoriu('SMTP_USER'),
    pass: obligatoriu('SMTP_PASS'),
    de: process.env.EMAIL_FROM || `Rentify <${process.env.SMTP_USER}>`,
  }
  : null;

// RabbitMQ (laboratorul 13), ex. amqp://guest:guest@localhost:5672. Optional: fara el, aplicatia executa comenzile
// pe loc (chitanta pleaca direct). In teste nu se foloseste niciodata brokerul.
const rabbitmqUrl = esteTest ? null : (process.env.RABBITMQ_URL || null);

// Adresa publica a aplicatiei, folosita in linkurile din emailuri (fara "/" la final).
const appUrl = (process.env.APP_URL || `http://localhost:${Number(process.env.PORT) || 3000}`).replace(/\/+$/, '');

// Adresa la care se vede serverul pornit cu npm run server:porneste cand e publicat in spatele lui IIS
// (ex. http://proiect-mvc-demo.com). Lipsa = http://localhost:<PORT>. Vezi deploy/iis/.
const adresaPublica = (process.env.ADRESA_PUBLICA || '').replace(/\/+$/, '') || null;

const esteProductie = process.env.NODE_ENV === 'production';

module.exports = {
  port: Number(process.env.PORT) || 3000,
  esteProductie,
  // Proxy-ul invers din fata aplicatiei (IIS pe calculator, nginx/Caddy pe un server). Express ia adresa reala a
  // vizitatorului din antetul X-Forwarded-For DOAR daca cererea vine de la proxy-ul de incredere; de la oricine
  // altcineva antetul e ignorat, deci nu poate fi falsificat. Pe server: proxy-ul HTTPS (un pas);
  // pe calculator: un proxy de pe acelasi calculator (loopback = 127.0.0.1 / ::1).
  trustProxy: esteProductie ? 1 : 'loopback',
  adresaPublica,
  databaseUrl: obligatoriu('DATABASE_URL'),
  sessionSecret,
  durataSesiuneOre: 8,
  apiKey,
  smtp,
  rabbitmqUrl,
  appUrl,
};