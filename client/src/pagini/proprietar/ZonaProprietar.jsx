// Zona proprietarului: titlul comun; sectiunea curenta (Anunturile / Proprietatile / Abonamentul meu) apare in <Outlet />.
// Legaturile spre sectiuni sunt in meniul de sus (Antet.jsx), nu ca file in pagina.
import { Outlet } from 'react-router';
import { useSesiune } from '../../sesiune/sesiune.js';


export default function ZonaProprietar() {
  const { utilizator } = useSesiune();
  return (
    <div className="zona">
      <header className="zona-titlu">
        <p className="supratitlu">Zona proprietarului</p>
        <h1>Bună, {utilizator.prenume}</h1>
      </header>
      <Outlet />
    </div>
  );
}
