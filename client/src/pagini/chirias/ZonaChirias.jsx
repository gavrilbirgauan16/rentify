// Zona chiriasului: titlul si filele (Favoritele mele, Contactarile mele, Abonamentul meu).
// Pagina filei curente apare in <Outlet />. Aceeasi asezare ca zona proprietarului.
import { NavLink, Outlet } from 'react-router';
import { useSesiune } from '../../sesiune/sesiune.js';

const FILE = [
  { adresa: '/chirias/favorite', text: 'Favoritele mele' },
  { adresa: '/chirias/contactari', text: 'Contactările mele' },
  { adresa: '/chirias/abonament', text: 'Abonamentul meu' },
];

export default function ZonaChirias() {
  const { utilizator } = useSesiune();
  return (
    <div className="zona">
      <header className="zona-titlu">
        <p className="supratitlu">Zona chiriașului</p>
        <h1>Bună, {utilizator.prenume}</h1>
      </header>
      <nav className="file" aria-label="Secțiunile zonei de chiriaș">
        {FILE.map((f) => <NavLink key={f.adresa} to={f.adresa}>{f.text}</NavLink>)}
      </nav>
      <Outlet />
    </div>
  );
}
