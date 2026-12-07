// Trimiterea emailurilor. Cu SMTP configurat in .env (ex. Gmail) trimite emailuri reale;
// fara SMTP (in dezvoltare) le afiseaza in consola, ca linkurile sa poata fi testate oricum.
const nodemailer = require('nodemailer');
const config = require('../config');
const log = require('../infrastructura/logger').logger.child({ modul: 'email' });

// In log, adresa apare mascata ("g***@student.usv.ro"): ajunge pentru depanare, fara sa expuna datele cuiva.
const mascheaza = (adresa) => String(adresa).replace(/^(.)[^@]*(@.*)$/, '$1***$2');

const transport = config.smtp
  ? nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465, // 465 = conexiune criptata de la inceput
    auth: { user: config.smtp.user, pass: config.smtp.pass },
  })
  : null;

// trimite({ catre, subiect, text, html }). Intoarce true daca a plecat (sau a fost afisat in consola).
// Nu arunca eroare: un email care nu pleaca nu trebuie sa strice pagina; notam problema in consola.
async function trimite({ catre, subiect, text, html }) {
  if (!transport) {
    if (config.esteProductie) {
      log.error('Email NEtrimis: SMTP nu este configurat', { catre: mascheaza(catre), subiect });
      return false;
    }
    console.log(`\n===== EMAIL (doar in consola, SMTP neconfigurat) =====\nCatre: ${catre}\nSubiect: ${subiect}\n\n${text}\n======================================================\n`);
    return true;
  }
  try {
    await transport.sendMail({ from: config.smtp.de, to: catre, subject: subiect, text, html });
    log.info('Email trimis', { catre: mascheaza(catre), subiect });
    return true;
  } catch (eroare) {
    log.error('Emailul nu a putut fi trimis', { catre: mascheaza(catre), subiect, eroare: eroare.message });
    return false;
  }
}

// Verifica la pornire ca setarile SMTP sunt bune (ex. parola de aplicatie gresita). Doar afiseaza rezultatul.
async function verificaConexiunea() {
  if (!transport) {
    log.info('SMTP neconfigurat: emailurile se afiseaza in consola');
    return;
  }
  try {
    await transport.verify();
    log.info(`Conectat la ${config.smtp.host}`, { cont: mascheaza(config.smtp.user) });
  } catch (eroare) {
    log.error(`Nu ma pot conecta la ${config.smtp.host}. Verifica SMTP_USER si SMTP_PASS din .env.`, { eroare: eroare.message });
  }
}

module.exports = { trimite, verificaConexiunea };
