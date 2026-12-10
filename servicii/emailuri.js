// Textele emailurilor trimise de aplicatie (simplu text + varianta HTML). Fiecare intoarce { subiect, text, html }.
const config = require('../config');
const D = require('./date');

// Escapare pentru HTML (numele utilizatorului ajunge in email).
const h = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function sablon({ salut, paragrafe, buton, link, nota }) {
  const text = [salut, '', ...paragrafe, '', `${buton}: ${link}`, '', nota, '', '— Echipa Rentify'].join('\n');
  const html = `<!doctype html><html lang="ro"><body style="margin:0;padding:24px;background:#f4f6f8;font-family:Arial,sans-serif;color:#1d2a33">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:8px;padding:28px">
    <p style="font-size:20px;font-weight:bold;color:#1f4e5f;margin:0 0 16px">Rentify</p>
    <p>${h(salut)}</p>
    ${paragrafe.map((p) => `<p>${h(p)}</p>`).join('')}
    <p style="margin:24px 0"><a href="${h(link)}" style="background:#1f4e5f;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${h(buton)}</a></p>
    <p style="font-size:13px;color:#5b6770">Dacă butonul nu merge, copiază adresa în browser:<br><span style="word-break:break-all">${h(link)}</span></p>
    <p style="font-size:13px;color:#5b6770">${h(nota)}</p>
  </div></body></html>`;
  return { text, html };
}

const confirmareCont = (u, token) => ({
  subiect: 'Confirmă-ți contul Rentify',
  ...sablon({
    salut: `Bună, ${u.prenume}!`,
    paragrafe: ['Mulțumim că ți-ai făcut cont pe Rentify. Mai ai un singur pas: confirmă că această adresă de email este a ta.'],
    buton: 'Confirmă contul',
    link: `${config.appUrl}/confirmare/${token}`,
    nota: 'Linkul este valabil 24 de ore. Dacă nu tu ți-ai făcut cont, ignoră acest email.',
  }),
});

const resetareParola = (u, token) => ({
  subiect: 'Resetarea parolei Rentify',
  ...sablon({
    salut: `Bună, ${u.prenume}!`,
    paragrafe: ['Am primit o cerere de resetare a parolei pentru contul tău. Apasă butonul de mai jos și alege o parolă nouă.'],
    buton: 'Alege o parolă nouă',
    link: `${config.appUrl}/resetare/${token}`,
    nota: 'Linkul este valabil o oră și merge o singură dată. Dacă nu tu ai cerut resetarea, ignoră acest email: parola ta rămâne aceeași.',
  }),
});

const schimbareEmail = (u, token) => ({
  subiect: 'Confirmă noua adresă de email Rentify',
  ...sablon({
    salut: `Bună, ${u.prenume}!`,
    paragrafe: ['Ai cerut să folosești această adresă de email pentru contul tău Rentify. Confirm-o ca să finalizezi schimbarea.'],
    buton: 'Confirmă noua adresă',
    link: `${config.appUrl}/cont/email/confirmare/${token}`,
    nota: 'Linkul este valabil 24 de ore. Până la confirmare, contul folosește în continuare adresa veche.',
  }),
});

// Anunt pe adresa VECHE dupa schimbarea emailului (daca nu a fost el, afla imediat).
const emailSchimbat = (u, emailNou) => {
  const text = [`Bună, ${u.prenume}!`, '', `Adresa de email a contului tău Rentify a fost schimbată în ${emailNou}.`, 'Dacă nu tu ai făcut schimbarea, contactează imediat administratorul.', '', '— Echipa Rentify'].join('\n');
  return { subiect: 'Adresa de email a contului Rentify a fost schimbată', text, html: `<p>${h(text).replace(/\n/g, '<br>')}</p>` };
};

// Cineva a incercat sa-si faca un cont nou cu o adresa deja inregistrata si confirmata.
// Pagina nu spune ca adresa exista (ca sa nu se poata afla cine are cont); il anuntam doar pe proprietarul adresei.
const contExistent = (u) => ({
  subiect: 'Ai deja un cont Rentify',
  ...sablon({
    salut: `Bună, ${u.prenume}!`,
    paragrafe: ['Cineva (probabil tu) a încercat să-și facă un cont nou pe Rentify cu această adresă de email. Ai deja un cont cu ea, așa că nu am creat altul.', 'Dacă nu-ți mai amintești parola, o poți reseta.'],
    buton: 'Am uitat parola',
    link: `${config.appUrl}/parola-uitata`,
    nota: 'Dacă nu tu ai încercat, ignoră acest email: contul tău nu a fost modificat.',
  }),
});

// Moderarea: anuntul proprietarului a fost aprobat / respins de admin.
// u = proprietarul ({ prenume }), titlu = titlul anuntului. Textele trec prin sablon, care face escaparea HTML.
const anuntAprobat = (u, titlu) => ({
  subiect: 'Anunțul tău a fost aprobat',
  ...sablon({
    salut: `Bună, ${u.prenume}!`,
    paragrafe: [`Anunțul „${titlu}” a fost aprobat și apare acum pe Rentify.`],
    buton: 'Vezi anunțurile mele',
    link: `${config.appUrl}/proprietar/anunturi`,
    nota: 'Dacă modifici conținutul anunțului, el va fi verificat din nou înainte să apară.',
  }),
});

const anuntRespins = (u, titlu, motiv) => ({
  subiect: 'Anunțul tău are nevoie de corecturi',
  ...sablon({
    salut: `Bună, ${u.prenume}!`,
    paragrafe: [`Anunțul „${titlu}” nu a fost aprobat.`, `Motivul: ${motiv}`, 'Corectează anunțul și trimite-l din nou; îl verificăm cât mai repede.'],
    buton: 'Corectează anunțul',
    link: `${config.appUrl}/proprietar/anunturi`,
    nota: 'Dacă ai întrebări, răspunde la acest email sau contactează administratorul.',
  }),
});

// Alerta de securitate dupa schimbarea parolei (din cont sau prin linkul de resetare), ca la Google sau la banci:
// daca nu a fost el, afla imediat si isi poate reseta parola. cum = 'schimbare' | 'resetare'; cand = Date.
const parolaSchimbata = (u, cum, cand) => ({
  subiect: 'Parola contului Rentify a fost schimbată',
  ...sablon({
    salut: `Bună, ${u.prenume}!`,
    paragrafe: [
      `Parola contului tău Rentify (${u.email}) a fost schimbată ${cum === 'resetare' ? 'prin linkul de resetare primit pe email' : 'din pagina contului'}, `
        + `pe ${cand.toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest', dateStyle: 'long', timeStyle: 'short' })}.`,
      'Din motive de siguranță, contul a fost deconectat de pe celelalte dispozitive.',
      'Dacă nu tu ai schimbat parola, resetează-o imediat cu butonul de mai jos.',
    ],
    buton: 'Nu am fost eu – resetează parola',
    link: `${config.appUrl}/parola-uitata`,
    nota: 'Dacă tu ai făcut schimbarea, nu trebuie să faci nimic.',
  }),
});

// ===== Abonamente (plata, reamintirea dinaintea reinnoirii, trecerea pe Gratuit) =====
// u = { prenume, rol }; linkul duce la "Abonamentul meu" al rolului lui. Datele vin ca text 'AAAA-LL-ZZ'.
const lei = (suma) => `${Number(suma).toLocaleString('ro-RO', { maximumFractionDigits: 2 })} lei`;
const zi = (text) => D.afiseaza(text);
const paginaAbonament = (u) => `${config.appUrl}/${u.rol}/abonament`;
const PERIOADE = { lunar: 'o lună', anual: 'un an' };

// Chitanta dupa fiecare plata (schimbarea planului sau reinnoirea automata).
const chitantaAbonament = (u, p) => ({
  subiect: `Chitanță Rentify: ${p.plan}, ${lei(p.suma)}`,
  ...sablon({
    salut: `Bună, ${u.prenume}!`,
    paragrafe: [
      p.motiv === 'reinnoire'
        ? `Abonamentul tău „${p.plan}” a fost reînnoit automat pentru încă ${PERIOADE[p.perioada] ?? p.perioada}.`
        : `Îți mulțumim! Plata pentru planul „${p.plan}” a fost înregistrată.`,
      `Suma: ${lei(p.suma)} · Perioada: ${zi(p.data_inceput)} – ${zi(p.data_sfarsit)} · Referința: ${p.referinta}`,
      'Plată simulată (proiect de facultate): nu s-a retras niciun ban de pe vreun card.',
    ],
    buton: 'Vezi abonamentul meu',
    link: paginaAbonament(u),
    nota: 'Păstrează acest email ca dovadă a plății. Reînnoirea automată o poți opri oricând din pagina abonamentului.',
  }),
});

// Reamintirea cu cateva zile inainte: fie "iti reinnoim planul" (cu suma), fie "treci pe Gratuit".
const reinnoireCurand = (u, r) => (r.tip === 'reinnoire'
  ? {
    subiect: `Abonamentul tău „${r.plan}” se reînnoiește pe ${zi(r.dataReinnoirii)}`,
    ...sablon({
      salut: `Bună, ${u.prenume}!`,
      paragrafe: [
        `Pe ${zi(r.dataReinnoirii)} îți reînnoim automat planul „${r.plan}” pentru încă ${PERIOADE[r.perioada] ?? r.perioada}, la prețul de ${lei(r.suma)}.`,
        'Nu trebuie să faci nimic: după plată primești chitanța pe email.',
        'Dacă nu mai vrei planul, oprește reînnoirea automată din pagina abonamentului înainte de această dată; vei trece apoi pe planul Gratuit.',
      ],
      buton: 'Gestionează abonamentul',
      link: paginaAbonament(u),
      nota: 'Primești acest email o singură dată pentru fiecare reînnoire.',
    }),
  }
  : {
    subiect: `Abonamentul tău „${r.plan}” se încheie pe ${zi(D.adunaZile(r.dataReinnoirii, -1))}`,
    ...sablon({
      salut: `Bună, ${u.prenume}!`,
      paragrafe: [
        `Abonamentul tău „${r.plan}” se încheie pe ${zi(D.adunaZile(r.dataReinnoirii, -1))} și nu se va reînnoi`
          + (r.motiv === 'plan_dezactivat' ? ', deoarece planul nu mai este oferit.' : ', deoarece ai oprit reînnoirea automată.'),
        `Din ${zi(r.dataReinnoirii)} vei trece pe planul ${r.planNou ? `„${r.planNou}”` : 'gratuit'}.`,
        r.motiv === 'plan_dezactivat'
          ? 'Dacă vrei în continuare un plan plătit, alege unul dintre planurile disponibile.'
          : 'Dacă vrei să păstrezi planul, pornește din nou reînnoirea automată din pagina abonamentului.',
      ],
      buton: 'Gestionează abonamentul',
      link: paginaAbonament(u),
      nota: 'Primești acest email o singură dată.',
    }),
  });

// Dupa trecerea pe Gratuit (reinnoirea oprita sau planul nu mai e oferit).
const abonamentExpirat = (u, e) => ({
  subiect: `Ai trecut pe planul „${e.planNou}”`,
  ...sablon({
    salut: `Bună, ${u.prenume}!`,
    paragrafe: [
      `Abonamentul tău „${e.planVechi}” s-a încheiat`
        + (e.motiv === 'plan_dezactivat' ? ' (planul nu mai este oferit).' : ' (reînnoirea automată era oprită).'),
      `Din ${zi(e.data_inceput)} folosești planul „${e.planNou}”, fără nicio plată. Contul și datele tale au rămas neschimbate.`,
      'Poți trece oricând pe un plan plătit, din pagina abonamentului.',
    ],
    buton: 'Vezi planurile',
    link: paginaAbonament(u),
    nota: 'Nu s-a retras nicio sumă.',
  }),
});

module.exports = {
  contExistent, confirmareCont, resetareParola, schimbareEmail, emailSchimbat, anuntAprobat, anuntRespins, parolaSchimbata,
  chitantaAbonament, reinnoireCurand, abonamentExpirat,
};
