// Regulile chiriasului: contactarea proprietarului (dezvaluirea telefonului, cu limita din plan) si favoritele.
// Mutate aici din ChiriasApiController (laboratorul 10: logica sta in nivelul de servicii, nu in controller).
// Chiriasul e MEREU cel conectat (id-ul vine din sesiune, niciodata din cerere).
// Dependintele (accesorii, verificarile de plan) vin prin constructor, de la containerul DI.
const { decide } = require('./contactari');
const { estePublic } = require('./moderare');
const D = require('./date');

class Chirias {
  constructor({ anuntAccessor, contactareAccessor, favoritAccessor, verificariPlan, logger }) {
    this.log = logger.child({ modul: 'chirias' });
    this.anunturi = anuntAccessor;
    this.contactari = contactareAccessor;
    this.favorite = favoritAccessor;
    this.verificariPlan = verificariPlan;
  }

  // Cate contactari a folosit luna aceasta si cate are in plan: { plan, folosit, maxim, ... }.
  situatieContactari(chiriasId) {
    return this.verificariPlan.situatieContactari(chiriasId);
  }

  // "Contactarile mele": cat a folosit din plan luna aceasta + anunturile contactate (cele mai noi primele).
  // Telefonul proprietarului ramane vizibil doar cat timp anuntul e inca pe site (activ, nesters, proprietate activa):
  // daca proprietarul l-a retras sau sters, nu mai vrea sa fie sunat pentru el.
  async contactariLuna(chiriasId) {
    const [situatie, randuri] = await Promise.all([
      this.verificariPlan.situatieContactari(chiriasId),
      this.contactari.getDeLa(chiriasId, D.inceputLuna(D.azi())),
    ]);
    const lista = randuri.map(({ creat_la, anunt: a }) => {
      const public_ = estePublic(a);
      return {
        contactat_la: creat_la,
        anunt: { id: a.id, titlu: a.titlu, pret: a.pret, moneda: a.moneda, tip: a.tip, oras: a.proprietate.oras, zona: a.proprietate.zona },
        pe_site: public_,
        proprietar: public_ ? { prenume: a.proprietate.utilizator.prenume, telefon: a.proprietate.utilizator.telefon } : null,
      };
    });
    return { situatie, lista };
  }

  // Dezvaluie telefonul proprietarului unui anunt public.
  // Prima cerere a lunii pentru un anunt consuma o contactare; acelasi anunt din nou, luna asta, nu mai consuma.
  // Intoarce { negasit } | { refuzat, situatie } | { proprietar: { telefon, prenume }, situatie, consumat, ramase }.
  async contacteaza(chiriasId, anuntId) {
    const proprietar = anuntId && (await this.anunturi.getTelefonProprietar(anuntId)); // null daca anuntul nu e public
    if (!proprietar) return { negasit: true };

    const [situatie, dejaContactat] = await Promise.all([
      this.verificariPlan.situatieContactari(chiriasId),
      this.contactari.aContactat(chiriasId, anuntId, D.inceputLuna(D.azi())),
    ]);
    const decizie = decide({ dejaContactat, folosite: situatie.folosit, maxim: situatie.maxim });
    if (!decizie.permis) {
      this.log.info('Contactare refuzata: limita lunii atinsa', { chirias: chiriasId, anunt: anuntId, maxim: situatie.maxim });
      return { refuzat: true, situatie };
    }
    if (decizie.consuma) {
      await this.contactari.adauga(chiriasId, anuntId);
      this.log.info('Telefon dezvaluit (contactare consumata)', { chirias: chiriasId, anunt: anuntId, ramase: decizie.ramase });
    }
    return { proprietar, situatie, consumat: decizie.consuma, ramase: decizie.ramase };
  }

  // Favoritele chiriasului (cu "disponibil": anuntul mai e pe site sau nu), cu imaginile anunturilor (o singura interogare pentru toate imaginile).
  async listaFavorite(chiriasId) {
    const randuri = await this.favorite.getAleUtilizatorului(chiriasId);
    const imagini = await this.anunturi.getImagini(randuri.map((f) => f.anunt_id));
    return { randuri: randuri.map((f) => ({ ...f, disponibil: estePublic(f.anunt) })), imagini };
  }

  // Adauga la favorite doar un anunt public. Intoarce { negasit } | { nou: true / false (era deja) }.
  async adaugaFavorit(chiriasId, anuntId) {
    if (!anuntId || !(await this.anunturi.getPublicById(anuntId))) return { negasit: true };
    return { nou: await this.favorite.adauga(chiriasId, anuntId) };
  }

  // Scoate din favorite (doar din ale LUI). true = sters, false = nu era favorit.
  stergeFavorit(chiriasId, anuntId) {
    return anuntId ? this.favorite.sterge(chiriasId, anuntId) : false;
  }
}

module.exports = Chirias;
