// Antetul: logo (duce la prima pagina), meniul si butoanele de cont. Responsive prin "container queries"
// (vezi tema.css): cand nu mai e loc, meniul se strange in butonul "Meniu".
// Se ascunde cand derulezi in jos si revine cand derulezi in sus (useAntetInteligent).
import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import Logo from './Logo.jsx';
import { useSesiune } from '../sesiune/sesiune.js';
import { useAntetInteligent } from '../hooks/useAntetInteligent.js';

// Paginile din meniu, dupa cine e conectat: fiecare sectiune a zonei lui e o legatura separata (fara un clic in plus).
// "Contul meu" e salutul din dreapta ("Bună, ..."). "end": activ doar pe adresa exacta.
const ZONE = {
  proprietar: [
    { adresa: '/proprietar/anunturi', text: 'Anunțurile mele' },
    { adresa: '/proprietar/proprietati', text: 'Proprietățile mele' },
    { adresa: '/proprietar/abonament', text: 'Abonamentul meu' },
  ],
  chirias: [
    { adresa: '/chirias/favorite', text: 'Favoritele mele' },
    { adresa: '/chirias/contactari', text: 'Contactările mele' },
    { adresa: '/chirias/abonament', text: 'Abonamentul meu' },
  ],
};
function paginiPentru(utilizator) {
  return [{ adresa: '/cautare', text: 'Caută locuințe' }, ...(ZONE[utilizator?.rol] ?? [])];
}

export default function Antet() {
  const { utilizator, iesi } = useSesiune();
  const navigate = useNavigate();
  const [deschis, setDeschis] = useState(false);
  const inchide = () => setDeschis(false); // dupa un clic in meniu, lista se inchide
  const { ascuns, derulat } = useAntetInteligent();
  // Cu meniul deschis, antetul nu se ascunde (altfel ar fugi lista de sub deget).
  const clase = `antet continut${ascuns && !deschis ? ' ascuns' : ''}${derulat ? ' derulat' : ''}`;

  async function laIesire() {
    inchide();
    await iesi();
    navigate('/');
  }

  const butoaneCont = (clasaLata) => (utilizator ? (
    <>
      {/* salutul duce la "Contul meu" */}
      <Link className="salut" to="/cont" onClick={inchide} title="Contul meu">Bună, <strong>{utilizator.prenume}</strong></Link>
      <button className={`buton buton-moale${clasaLata}`} type="button" onClick={laIesire}>Ieși</button>
    </>
  ) : (
    <>
      <Link className={`buton buton-moale${clasaLata}`} to="/intrare" onClick={inchide}>Intră în cont</Link>
      <Link className={`buton buton-principal${clasaLata}`} to="/inregistrare" onClick={inchide}>Creează cont</Link>
    </>
  ));

  return (
    <header className={clase}>
      <div className="bara">
        <Link className="logo-link" to="/" aria-label="Rentify - prima pagină" onClick={inchide}><Logo /></Link>

        <nav id="meniu-principal" className={`meniu${deschis ? ' deschis' : ''}`} aria-label="Meniu principal">
          {paginiPentru(utilizator).map((p) => (
            // NavLink pune singur aria-current="page" pe pagina curenta (linia aurie din CSS)
            <NavLink key={p.adresa} to={p.adresa} end={p.end} onClick={inchide}>{p.text}</NavLink>
          ))}
          {/* pe ecran foarte ingust, butoanele de cont apar aici, in meniu */}
          <div className="doar-ingust">{butoaneCont(' buton-lat')}</div>
        </nav>

        <div className="actiuni">{butoaneCont('')}</div>

        <button className="buton buton-moale buton-meniu" type="button" aria-expanded={deschis} aria-controls="meniu-principal"
          onClick={() => setDeschis((d) => !d)}>
          {deschis ? '✕ Închide' : '☰ Meniu'}
        </button>
      </div>
    </header>
  );
}
