-- AlterTable
ALTER TABLE "abonament" ADD COLUMN     "reamintire_trimisa_la" TIMESTAMP(6);

-- ===== Scris de mana =====

-- Reinnoirea automata a abonamentelor: cu cateva zile inainte de final, utilizatorul primeste un email de
-- reamintire. Coloana tine minte CAND a plecat reamintirea, ca emailul sa plece o singura data pe abonament
-- (serverul verifica de mai multe ori pe zi, iar o verificare repetata nu trebuie sa trimita din nou).
COMMENT ON COLUMN "abonament"."reamintire_trimisa_la" IS 'Cand s-a trimis emailul de reamintire dinaintea reinnoirii (NULL = inca nu)';

-- Oferta cinstita: beneficiile planului de chirias care NU exista in aplicatie (contracte si plati de chirie -
-- etapa urmatoare) se scot din planuri. Raman doar limitele si beneficiile implementate.
DELETE FROM "limita_plan"
WHERE "cheie" IN ('chirie_impartita', 'dovezi_utilitati', 'amanare_plata', 'raport_pdf', 'sesizari');
