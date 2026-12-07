// Zona chiriasului: titlul comun; sectiunea curenta (Favoritele / Contactarile / Abonamentul meu) apare in <Outlet />.
// Legaturile spre sectiuni sunt in meniul de sus (Antet.jsx), ca la proprietar.
import { Outlet } from 'react-router';
import { useSesiune } from '../../sesiune/sesiune.js';

export default function ZonaChirias() {
  const { utilizator } = useSesiune();
  return (
    <div className="zona">
      <header className="zona-titlu">
        <p className="supratitlu">Zona chiriașului</p>
        <h1>Bună, {utilizator.prenume}</h1>
      </header>
      <Outlet />
    </div>
  );
}
