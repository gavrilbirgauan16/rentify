// DTO-urile pentru limitele din plan: cat a folosit utilizatorul si cat ii permite abonamentul.
// Primesc rezultatul din servicii/verificariPlan.js. "maxim: null" inseamna nelimitat.

// Limita simpla (pagina "Abonamentul meu").
const catreLimita = (l) => ({ folosite: l.folosit, maxim: l.maxim, poate_adauga: l.poateAdauga });

// Limita impreuna cu numele planului ("Proprietatile mele", "Anunturile mele").
const catreLimitaCuPlan = (l) => ({ plan: l.plan, ...catreLimita(l) });

// Contactarile chiriasului din luna curenta: si cate i-au mai ramas (null = nelimitat).
const catreContactari = (s) => ({
  plan: s.plan, folosite: s.folosit, maxim: s.maxim, ramase: s.maxim === null ? null : Math.max(0, s.maxim - s.folosit),
});

module.exports = { catreLimita, catreLimitaCuPlan, catreContactari };
