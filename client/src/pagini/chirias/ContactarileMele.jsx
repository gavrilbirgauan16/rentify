// "Contactarile mele" (GET /api/contactari/luna): cati proprietari a contactat chiriasul luna aceasta (fata de
// limita din plan) si lista anunturilor, cu telefonul proprietarului - doar cat timp anuntul e inca pe site.
// Acelasi anunt, contactat din nou in aceeasi luna, nu consuma inca o contactare.
import { Link } from 'react-router';
import { useApi } from '../../api/useApi.js';
import { dataAfisata, pretAfisat } from '../../utile/formatare.js';

const numeLuna = () => new Date().toLocaleDateString('ro-RO', { month: 'long', year: 'numeric' });

export default function ContactarileMele() {
  const { date, eroare, incarcare, reincarca } = useApi('/contactari/luna');

  if (eroare) return <div className="alerta alerta-eroare" role="alert">{eroare.message} <button className="buton buton-moale" type="button" onClick={reincarca}>Reîncearcă</button></div>;
  if (!date) return <div className="lista-schelet">{[1, 2].map((i) => <div key={i} className="card-schelet rand" />)}</div>;

  const { folosite, maxim, ramase, plan, lista } = date;
  const procent = maxim ? Math.min(100, Math.round((folosite / maxim) * 100)) : 0;
  const epuizat = maxim !== null && ramase === 0;

  return (
    <section aria-busy={incarcare}>
      <div className="bara-zona">
        <div className="limita-plan">
          <span>
            Proprietari contactați în {numeLuna()}: <strong>{folosite}{maxim !== null ? ` din ${maxim}` : ' (fără limită)'}</strong>
            {plan ? ` · plan ${plan}` : ''}
          </span>
          {maxim !== null && (
            <span className={`progres${epuizat ? ' depasit' : ''}`} role="progressbar" aria-label="Contactări folosite"
              aria-valuenow={procent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${procent}%` }} /></span>
          )}
        </div>
        <Link className={`buton ${epuizat ? 'buton-principal' : 'buton-moale'}`} to="/chirias/abonament">
          {epuizat ? 'Mărește limita' : 'Vezi planurile'}
        </Link>
      </div>
      {epuizat && <p className="nota-stare">Ai folosit toate contactările lunii. Anunțurile de mai jos le poți suna în continuare; pentru altele noi, alege un plan mai mare sau așteaptă luna viitoare.</p>}

      {lista.length === 0 ? (
        <div className="gol">
          <p><strong>Nu ai contactat încă niciun proprietar luna aceasta.</strong></p>
          <p>Pe pagina unui anunț apasă „Arată telefonul”: anunțul apare apoi aici, cu numărul proprietarului.</p>
          <Link className="buton buton-principal" to="/cautare">Caută locuințe</Link>
        </div>
      ) : (
        <ul className="lista-contactari">
          {lista.map((c) => (
            <li key={c.anunt.id} className={`card-contactare${c.pe_site ? '' : ' indisponibil'}`}>
              <div className="detalii-contactare">
                <h3>{c.pe_site ? <Link to={`/anunturi/${c.anunt.id}`}>{c.anunt.titlu}</Link> : c.anunt.titlu}</h3>
                <p className="nota">
                  {c.anunt.oras}{c.anunt.zona ? ` · ${c.anunt.zona}` : ''} · {pretAfisat(c.anunt.pret, c.anunt.moneda)}{c.anunt.tip === 'inchiriere' ? ' / lună' : ''}
                  {' · '}contactat pe {dataAfisata(c.contactat_la)}
                </p>
              </div>
              {c.proprietar?.telefon ? (
                <a className="buton buton-principal telefon" href={`tel:${c.proprietar.telefon.replace(/[^\d+]/g, '')}`}>
                  📞 {c.proprietar.prenume}: {c.proprietar.telefon}
                </a>
              ) : (
                <span className="insigna insigna-inactiv">Nu mai e pe site</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
