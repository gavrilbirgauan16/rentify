// "Favoritele mele" (GET /api/favorite): anunturile salvate de chirias, cele mai noi primele.
// Un anunt care intre timp a iesit de pe site (retras, sters, proprietate inactiva) ramane in lista, marcat,
// ca chiriasul sa stie ce s-a intamplat cu el - si il poate scoate (DELETE /api/favorite/:id).
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/client.js';
import { useApi } from '../../api/useApi.js';
import CardAnunt from '../../componente/CardAnunt.jsx';
import { dataAfisata } from '../../utile/formatare.js';

export default function FavoriteleMele() {
  const { date, eroare, incarcare, reincarca } = useApi('/favorite');
  const [ocupat, setOcupat] = useState(null);
  const [mesaj, setMesaj] = useState(null);

  async function scoate(a) {
    setOcupat(a.id);
    setMesaj(null);
    try {
      await api.delete(`/favorite/${a.id}`);
      setMesaj({ tip: 'succes', text: `„${a.titlu}” a fost scos din favorite.` });
      reincarca();
    } catch (e) {
      setMesaj({ tip: 'eroare', text: e.message });
    } finally {
      setOcupat(null);
    }
  }

  if (eroare) return <div className="alerta alerta-eroare" role="alert">{eroare.message} <button className="buton buton-moale" type="button" onClick={reincarca}>Reîncearcă</button></div>;
  if (!date) return <div className="grila-anunturi">{[1, 2, 3].map((i) => <div key={i} className="card-schelet" />)}</div>;

  const indisponibile = date.filter((a) => !a.disponibil).length;

  return (
    <section aria-busy={incarcare}>
      {mesaj && <div className={`alerta alerta-${mesaj.tip}`} role={mesaj.tip === 'eroare' ? 'alert' : 'status'}>{mesaj.text}</div>}
      {date.length === 0 ? (
        <div className="gol">
          <p><strong>Nu ai încă anunțuri la favorite.</strong></p>
          <p>Pe pagina unui anunț apasă „♡ Salvează la favorite”, ca să-l găsești ușor aici.</p>
          <Link className="buton buton-principal" to="/cautare">Caută locuințe</Link>
        </div>
      ) : (
        <>
          <p className="nota">
            {date.length === 1 ? '1 anunț salvat' : `${date.length} anunțuri salvate`}
            {indisponibile > 0 && ` · ${indisponibile === 1 ? 'unul nu mai e' : `${indisponibile} nu mai sunt`} pe site`}
          </p>
          <ul className="grila-anunturi lista-favorite">
            {date.map((a) => (
              <li key={a.id} className={`favorit${a.disponibil ? '' : ' indisponibil'}`}>
                <CardAnunt anunt={a} />
                <div className="bara-favorit">
                  <span className="nota">
                    {a.disponibil ? `Salvat pe ${dataAfisata(a.adaugat_la)}` : 'Nu mai e pe site'}
                  </span>
                  <button className="buton buton-moale" type="button" disabled={ocupat === a.id} onClick={() => scoate(a)}
                    aria-label={`Scoate „${a.titlu}” din favorite`}>
                    {ocupat === a.id ? 'Se scoate…' : 'Scoate'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
