-- =====================================================================
-- accomp : reclassement des structures après la revue du 4 décembre 2026
-- À coller dans l'éditeur SQL de Supabase, après les scripts 01 à 12.
-- Généré par scripts/gen_13_reclassement.py le 2026-12-04.
--
-- Ce que fait le script (décisions d'Ophélie, 4 décembre 2026) :
--   1. ajoute la colonne « etiquettes » (filtres : français, santé, garde d'enfants) ;
--   2. corrige le type ou la catégorie de 50 fiches ;
--   3. fusionne 9 groupes de doublons : la fiche la plus complète est gardée et complétée
--      par les autres, qui sont RETIRÉES (motif « Doublon de … », rétablissables dans « Fiches retirées ») ;
--   4. pose les 3 premières étiquettes.
-- Les fiches touchées sont marquées « corrigées à la main » : un nouvel import ne défait pas la correction.
-- Les fiches que vous aviez déjà corrigées à la main dans accomp ne sont PAS reclassées (votre correction gagne).
-- Le script peut être relancé : il ne refait rien deux fois.
-- [À VÉRIFIER] « Mairie d'Alairac » (Conseiller numérique) est placée à Montréal : position non modifiée.
-- =====================================================================

begin;

-- 1. Étiquettes
alter table public.structures add column if not exists etiquettes text[] not null default '{}';
alter table public.structures drop constraint if exists structures_etiquettes_check;
alter table public.structures add constraint structures_etiquettes_check
  check (etiquettes <@ array['francais', 'sante', 'garde_enfants']::text[]);
comment on column public.structures.etiquettes is
  'Filtres de la carte, plusieurs possibles : francais = Apprentissage du français, sante = Santé, garde_enfants = Garde d''enfants.';


-- 2. Corrections de type et de catégorie (fiches non corrigées à la main seulement)
update public.structures s set type_besoin = v.type_besoin, categorie = v.categorie, modifiee_main = true, updated_at = now()
from (values
  ('data-inclusion', 'dora--83b269f7-0f06-4e90-950a-d4963c8a1016', 'emploi', 'Atelier et chantier d''insertion (ACI)'),
  ('data-inclusion', 'dora--e1aee88a-ffd0-4ba1-a171-1a8f8c5ac282', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--20930', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--4471', 'emploi', 'Mission locale'),
  ('data-inclusion', 'mediation-numerique--5922', 'emploi', 'Mission locale'),
  ('data-inclusion', 'dora--5f7db29c-0132-4df1-ba6d-f69c9e9b8d7a', 'emploi', 'Atelier et chantier d''insertion (ACI)'),
  ('data-inclusion', 'dora--e031e350-1bf7-476e-8e43-ba0fc5717250', 'droits', 'Centre social'),
  ('data-inclusion', 'dora--5c139b29-386b-4392-890c-9e5f3fe30343', 'droits', 'Garde d''enfants – micro-crèche d''insertion'),
  ('data-inclusion', 'dora--8a1d6358-16ae-48a0-882c-98ff3d5e2f22', 'droits', 'Banque de France (surendettement, droit au compte)'),
  ('data-inclusion', 'dora--0c845f07-64b2-49c3-88c3-ca902a1295a8', 'droits', 'Association familiale'),
  ('data-inclusion', 'dora--06eca6f3-79ec-443d-aaf8-d07e69cb6b1c', 'droits', 'Santé – psychologie'),
  ('data-inclusion', 'dora--192fbcf0-4939-4a26-a24b-ab7b6219ab35', 'droits', 'MSA'),
  ('data-inclusion', 'dora--a210a53f-353b-43a6-a4c7-9274ee0d806b', 'droits', 'MSA'),
  ('data-inclusion', 'mediation-numerique--21055', 'formation', 'Organisme de formation'),
  ('data-inclusion', 'mediation-numerique--229327', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--21058', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--21096', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--37605', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--37600', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--21126', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--229825', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--21080', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--21073', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--10697', 'droits', 'France Services'),
  ('data-inclusion', 'mediation-numerique--2268', 'emploi', 'Mission locale'),
  ('data-inclusion', 'mediation-numerique--2961', 'emploi', 'Mission locale'),
  ('data-inclusion', 'dora--bc39d194-dc21-43a7-91b3-31b3dbee705e', 'emploi', 'Centre social'),
  ('data-inclusion', 'dora--72f2576e-b9d2-4fd5-abff-b9fd7380ab1a', 'emploi', 'Association intermédiaire (AI)'),
  ('data-inclusion', 'dora--338fa6ac-3519-405f-a83c-d193c170aef7', 'emploi', 'Coopérative de territoire'),
  ('data-inclusion', 'dora--2a511cad-ab5d-407e-9a1f-76efd75e11d4', 'formation', 'Organisme de formation'),
  ('data-inclusion', 'dora--743916f4-4edb-4675-804c-d4102b9233b7', 'emploi', 'Atelier et chantier d''insertion (ACI)'),
  ('data-inclusion', 'dora--67f601e7-94ac-4358-9247-bb24886667eb', 'emploi', 'Création d''entreprise (agriculture)'),
  ('data-inclusion', 'dora--7f0b50cf-d9f1-4cab-9344-afbc10cce9ba', 'emploi', 'Association intermédiaire (AI)'),
  ('data-inclusion', 'dora--ab19e298-ddcc-475c-9748-f139d68c684e', 'emploi', 'Éducation populaire'),
  ('data-inclusion', 'dora--7f27ae59-8d28-4a63-ab49-b8a7119ccadc', 'emploi', 'Accompagnement de projets artistiques'),
  ('data-inclusion', 'dora--14179bde-9f66-41db-8262-dd81e5ef1fdf', 'emploi', 'Création d''entreprise (coopérative d''activités et d''emploi)'),
  ('data-inclusion', 'dora--346a3df4-d5ef-4455-a8fd-b56f1fda41d0', 'emploi', 'Insertion par l’activité économique [À VÉRIFIER : ACI, EI ou AI]'),
  ('data-inclusion', 'dora--9ce39d31-12e2-4426-9438-99617216485f', 'droits', 'Handicap – accompagnement (SAVS)'),
  ('data-inclusion', 'dora--2a24762b-bc35-4e15-a31b-96d21e886560', 'emploi', 'Association intermédiaire (AI)'),
  ('data-inclusion', 'dora--dc840d6f-7f55-4184-a184-0ea6d0b6a231', 'emploi', 'Régie de quartier'),
  ('data-inclusion', 'mediation-numerique--21082', 'droits', 'Aide au numérique et aux démarches en ligne'),
  ('data-inclusion', 'mediation-numerique--21046', 'droits', 'Aide au numérique et aux démarches en ligne'),
  ('data-inclusion', 'mediation-numerique--20929', 'droits', 'Aide au numérique et aux démarches en ligne'),
  ('data-inclusion', 'mediation-numerique--21100', 'droits', 'Aide au numérique et aux démarches en ligne'),
  ('data-inclusion', 'mediation-numerique--21099', 'droits', 'Aide au numérique et aux démarches en ligne'),
  ('data-inclusion', 'mediation-numerique--21047', 'droits', 'Aide au numérique et aux démarches en ligne'),
  ('data-inclusion', 'emplois-de-linclusion--a44a5f66-aeb6-4a45-9aea-6b598ee752a3', 'hebergement', 'Centre d''hébergement et de réinsertion sociale (CHRS)'),
  ('data-inclusion', 'dora--2a0bd6b1-0aec-40c8-a51f-9aebb279d957', 'hebergement', 'Foyer de jeunes travailleurs (FJT)'),
  ('data-inclusion', 'dora--1a0afde7-8efb-4749-b862-f73846799f29', 'hebergement', 'Communauté Emmaüs'),
  ('data-inclusion', 'mes-aides--recgWz2I5rAppgDqD', 'mobilite', 'Garage solidaire')
) as v (origine, id_origine, type_besoin, categorie)
where s.origine = v.origine and s.id_origine = v.id_origine
  and not s.modifiee_main and not s.fermee
  and (s.type_besoin is distinct from v.type_besoin or s.categorie is distinct from v.categorie);

-- 3. Fusion des doublons (après les corrections)
-- D01 : on garde « AUDE MENAGE & SERVICES PARTICULIERS » (renommée « Aude Ménage et Services Particuliers ») ; on retire « Aude Ménage et Services Particuliers - Carcassonne »
update public.structures s set
    categorie = coalesce(s.categorie, (select o.categorie from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and o.categorie is not null order by o.date_maj_origine desc nulls last limit 1)),
    adresse = coalesce(s.adresse, (select o.adresse from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and o.adresse is not null order by o.date_maj_origine desc nulls last limit 1)),
    apporte = coalesce(s.apporte, (select o.apporte from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and o.apporte is not null order by o.date_maj_origine desc nulls last limit 1)),
    pour_qui = coalesce(s.pour_qui, (select o.pour_qui from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and o.pour_qui is not null order by o.date_maj_origine desc nulls last limit 1)),
    comment_orienter = coalesce(s.comment_orienter, (select o.comment_orienter from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and o.comment_orienter is not null order by o.date_maj_origine desc nulls last limit 1)),
    site_web = coalesce(s.site_web, (select o.site_web from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and o.site_web is not null order by o.date_maj_origine desc nulls last limit 1)),
    telephone_accueil = coalesce(s.telephone_accueil, (select o.telephone_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and o.telephone_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    email_accueil = coalesce(s.email_accueil, (select o.email_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and o.email_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    horaires = coalesce(s.horaires, (select o.horaires from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and o.horaires is not null order by o.date_maj_origine desc nulls last limit 1)),
    lat = coalesce(s.lat, (select o.lat from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and o.lat is not null order by o.date_maj_origine desc nulls last limit 1)),
    lng = coalesce(s.lng, (select o.lng from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and o.lng is not null order by o.date_maj_origine desc nulls last limit 1)),
    nom = 'Aude Ménage et Services Particuliers', modifiee_main = true, updated_at = now()
  where (s.origine, s.id_origine) = ('data-inclusion', 'dora--79c92463-d5e2-46f9-b44d-ade174f82a3f') and not s.fermee
    and exists (select 1 from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and not o.fermee);
update public.structures set fermee = true, fermee_le = current_date, modifiee_main = true, updated_at = now(),
    fermee_motif = 'Doublon de « Aude Ménage et Services Particuliers » (revue du 4 décembre 2026)'
  where (origine, id_origine) in (('data-inclusion', 'emplois-de-linclusion--2b6bf115-3fda-4964-afee-5af2d58e4541')) and not fermee
    and exists (select 1 from public.structures k where (k.origine, k.id_origine) = ('data-inclusion', 'dora--79c92463-d5e2-46f9-b44d-ade174f82a3f') and not k.fermee);

-- D02 : on garde « AUDE MENAGE SERVICE PROFESSIONNELS » (renommée « Aude Ménage & Services Professionnels ») ; on retire « Aude Ménage & Services Professionnels - Carcassonne »
update public.structures s set
    categorie = coalesce(s.categorie, (select o.categorie from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and o.categorie is not null order by o.date_maj_origine desc nulls last limit 1)),
    adresse = coalesce(s.adresse, (select o.adresse from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and o.adresse is not null order by o.date_maj_origine desc nulls last limit 1)),
    apporte = coalesce(s.apporte, (select o.apporte from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and o.apporte is not null order by o.date_maj_origine desc nulls last limit 1)),
    pour_qui = coalesce(s.pour_qui, (select o.pour_qui from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and o.pour_qui is not null order by o.date_maj_origine desc nulls last limit 1)),
    comment_orienter = coalesce(s.comment_orienter, (select o.comment_orienter from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and o.comment_orienter is not null order by o.date_maj_origine desc nulls last limit 1)),
    site_web = coalesce(s.site_web, (select o.site_web from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and o.site_web is not null order by o.date_maj_origine desc nulls last limit 1)),
    telephone_accueil = coalesce(s.telephone_accueil, (select o.telephone_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and o.telephone_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    email_accueil = coalesce(s.email_accueil, (select o.email_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and o.email_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    horaires = coalesce(s.horaires, (select o.horaires from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and o.horaires is not null order by o.date_maj_origine desc nulls last limit 1)),
    lat = coalesce(s.lat, (select o.lat from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and o.lat is not null order by o.date_maj_origine desc nulls last limit 1)),
    lng = coalesce(s.lng, (select o.lng from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and o.lng is not null order by o.date_maj_origine desc nulls last limit 1)),
    nom = 'Aude Ménage & Services Professionnels', modifiee_main = true, updated_at = now()
  where (s.origine, s.id_origine) = ('data-inclusion', 'dora--0739b3b7-cb26-4a23-97be-9cab3256ac98') and not s.fermee
    and exists (select 1 from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and not o.fermee);
update public.structures set fermee = true, fermee_le = current_date, modifiee_main = true, updated_at = now(),
    fermee_motif = 'Doublon de « Aude Ménage & Services Professionnels » (revue du 4 décembre 2026)'
  where (origine, id_origine) in (('data-inclusion', 'emplois-de-linclusion--b93ac9ac-3638-41db-90ce-2e483bcf62ee')) and not fermee
    and exists (select 1 from public.structures k where (k.origine, k.id_origine) = ('data-inclusion', 'dora--0739b3b7-cb26-4a23-97be-9cab3256ac98') and not k.fermee);

-- D03 : on garde « ERGOS 11 631 » (renommée « Ergos Carcassonne ») ; on retire « ERGOS Carcassonne »
update public.structures s set
    categorie = coalesce(s.categorie, (select o.categorie from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and o.categorie is not null order by o.date_maj_origine desc nulls last limit 1)),
    adresse = coalesce(s.adresse, (select o.adresse from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and o.adresse is not null order by o.date_maj_origine desc nulls last limit 1)),
    apporte = coalesce(s.apporte, (select o.apporte from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and o.apporte is not null order by o.date_maj_origine desc nulls last limit 1)),
    pour_qui = coalesce(s.pour_qui, (select o.pour_qui from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and o.pour_qui is not null order by o.date_maj_origine desc nulls last limit 1)),
    comment_orienter = coalesce(s.comment_orienter, (select o.comment_orienter from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and o.comment_orienter is not null order by o.date_maj_origine desc nulls last limit 1)),
    site_web = coalesce(s.site_web, (select o.site_web from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and o.site_web is not null order by o.date_maj_origine desc nulls last limit 1)),
    telephone_accueil = coalesce(s.telephone_accueil, (select o.telephone_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and o.telephone_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    email_accueil = coalesce(s.email_accueil, (select o.email_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and o.email_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    horaires = coalesce(s.horaires, (select o.horaires from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and o.horaires is not null order by o.date_maj_origine desc nulls last limit 1)),
    lat = coalesce(s.lat, (select o.lat from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and o.lat is not null order by o.date_maj_origine desc nulls last limit 1)),
    lng = coalesce(s.lng, (select o.lng from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and o.lng is not null order by o.date_maj_origine desc nulls last limit 1)),
    nom = 'Ergos Carcassonne', modifiee_main = true, updated_at = now()
  where (s.origine, s.id_origine) = ('data-inclusion', 'dora--abb4314e-53d6-425e-acd2-910bbe5098bc') and not s.fermee
    and exists (select 1 from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and not o.fermee);
update public.structures set fermee = true, fermee_le = current_date, modifiee_main = true, updated_at = now(),
    fermee_motif = 'Doublon de « Ergos Carcassonne » (revue du 4 décembre 2026)'
  where (origine, id_origine) in (('data-inclusion', 'emplois-de-linclusion--4b247b34-778d-4869-b2d7-a930470da4a5')) and not fermee
    and exists (select 1 from public.structures k where (k.origine, k.id_origine) = ('data-inclusion', 'dora--abb4314e-53d6-425e-acd2-910bbe5098bc') and not k.fermee);

-- D04 : on garde « AMICALE LAIQUE DE CARCASSONNE » (renommée « Amicale laïque de Carcassonne ») ; on retire « Amicale Laique Carcassonne »
update public.structures s set
    categorie = coalesce(s.categorie, (select o.categorie from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and o.categorie is not null order by o.date_maj_origine desc nulls last limit 1)),
    adresse = coalesce(s.adresse, (select o.adresse from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and o.adresse is not null order by o.date_maj_origine desc nulls last limit 1)),
    apporte = coalesce(s.apporte, (select o.apporte from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and o.apporte is not null order by o.date_maj_origine desc nulls last limit 1)),
    pour_qui = coalesce(s.pour_qui, (select o.pour_qui from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and o.pour_qui is not null order by o.date_maj_origine desc nulls last limit 1)),
    comment_orienter = coalesce(s.comment_orienter, (select o.comment_orienter from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and o.comment_orienter is not null order by o.date_maj_origine desc nulls last limit 1)),
    site_web = coalesce(s.site_web, (select o.site_web from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and o.site_web is not null order by o.date_maj_origine desc nulls last limit 1)),
    telephone_accueil = coalesce(s.telephone_accueil, (select o.telephone_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and o.telephone_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    email_accueil = coalesce(s.email_accueil, (select o.email_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and o.email_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    horaires = coalesce(s.horaires, (select o.horaires from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and o.horaires is not null order by o.date_maj_origine desc nulls last limit 1)),
    lat = coalesce(s.lat, (select o.lat from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and o.lat is not null order by o.date_maj_origine desc nulls last limit 1)),
    lng = coalesce(s.lng, (select o.lng from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and o.lng is not null order by o.date_maj_origine desc nulls last limit 1)),
    nom = 'Amicale laïque de Carcassonne', modifiee_main = true, updated_at = now()
  where (s.origine, s.id_origine) = ('data-inclusion', 'dora--83b269f7-0f06-4e90-950a-d4963c8a1016') and not s.fermee
    and exists (select 1 from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and not o.fermee);
update public.structures set fermee = true, fermee_le = current_date, modifiee_main = true, updated_at = now(),
    fermee_motif = 'Doublon de « Amicale laïque de Carcassonne » (revue du 4 décembre 2026)'
  where (origine, id_origine) in (('data-inclusion', 'emplois-de-linclusion--504b2be5-734d-405a-8506-83bd36a2c203')) and not fermee
    and exists (select 1 from public.structures k where (k.origine, k.id_origine) = ('data-inclusion', 'dora--83b269f7-0f06-4e90-950a-d4963c8a1016') and not k.fermee);

-- D05 : on garde « PIMMS MEDIATION DU NARBONNAIS » (renommée « France Services – Pimms Médiation du Narbonnais ») ; on retire « France services Pimms Médiation du Narbonnais - Narbonne », « PIMMS MEDIATION DU NARBONNAIS FRANCE SERVICES »
update public.structures s set
    categorie = coalesce(s.categorie, (select o.categorie from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and o.categorie is not null order by o.date_maj_origine desc nulls last limit 1)),
    adresse = coalesce(s.adresse, (select o.adresse from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and o.adresse is not null order by o.date_maj_origine desc nulls last limit 1)),
    apporte = coalesce(s.apporte, (select o.apporte from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and o.apporte is not null order by o.date_maj_origine desc nulls last limit 1)),
    pour_qui = coalesce(s.pour_qui, (select o.pour_qui from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and o.pour_qui is not null order by o.date_maj_origine desc nulls last limit 1)),
    comment_orienter = coalesce(s.comment_orienter, (select o.comment_orienter from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and o.comment_orienter is not null order by o.date_maj_origine desc nulls last limit 1)),
    site_web = coalesce(s.site_web, (select o.site_web from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and o.site_web is not null order by o.date_maj_origine desc nulls last limit 1)),
    telephone_accueil = coalesce(s.telephone_accueil, (select o.telephone_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and o.telephone_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    email_accueil = coalesce(s.email_accueil, (select o.email_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and o.email_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    horaires = coalesce(s.horaires, (select o.horaires from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and o.horaires is not null order by o.date_maj_origine desc nulls last limit 1)),
    lat = coalesce(s.lat, (select o.lat from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and o.lat is not null order by o.date_maj_origine desc nulls last limit 1)),
    lng = coalesce(s.lng, (select o.lng from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and o.lng is not null order by o.date_maj_origine desc nulls last limit 1)),
    nom = 'France Services – Pimms Médiation du Narbonnais', modifiee_main = true, updated_at = now()
  where (s.origine, s.id_origine) = ('data-inclusion', 'dora--e1aee88a-ffd0-4ba1-a171-1a8f8c5ac282') and not s.fermee
    and exists (select 1 from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and not o.fermee);
update public.structures set fermee = true, fermee_le = current_date, modifiee_main = true, updated_at = now(),
    fermee_motif = 'Doublon de « France Services – Pimms Médiation du Narbonnais » (revue du 4 décembre 2026)'
  where (origine, id_origine) in (('data-inclusion', 'mediation-numerique--2634'), ('data-inclusion', 'mediation-numerique--230149')) and not fermee
    and exists (select 1 from public.structures k where (k.origine, k.id_origine) = ('data-inclusion', 'dora--e1aee88a-ffd0-4ba1-a171-1a8f8c5ac282') and not k.fermee);

-- D06 : on garde « France Services POM'S de Soulatgé * » (renommée « France Services POM'S de Soulatgé ») ; on retire « POMS Soulatgé »
update public.structures s set
    categorie = coalesce(s.categorie, (select o.categorie from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and o.categorie is not null order by o.date_maj_origine desc nulls last limit 1)),
    adresse = coalesce(s.adresse, (select o.adresse from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and o.adresse is not null order by o.date_maj_origine desc nulls last limit 1)),
    apporte = coalesce(s.apporte, (select o.apporte from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and o.apporte is not null order by o.date_maj_origine desc nulls last limit 1)),
    pour_qui = coalesce(s.pour_qui, (select o.pour_qui from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and o.pour_qui is not null order by o.date_maj_origine desc nulls last limit 1)),
    comment_orienter = coalesce(s.comment_orienter, (select o.comment_orienter from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and o.comment_orienter is not null order by o.date_maj_origine desc nulls last limit 1)),
    site_web = coalesce(s.site_web, (select o.site_web from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and o.site_web is not null order by o.date_maj_origine desc nulls last limit 1)),
    telephone_accueil = coalesce(s.telephone_accueil, (select o.telephone_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and o.telephone_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    email_accueil = coalesce(s.email_accueil, (select o.email_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and o.email_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    horaires = coalesce(s.horaires, (select o.horaires from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and o.horaires is not null order by o.date_maj_origine desc nulls last limit 1)),
    lat = coalesce(s.lat, (select o.lat from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and o.lat is not null order by o.date_maj_origine desc nulls last limit 1)),
    lng = coalesce(s.lng, (select o.lng from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and o.lng is not null order by o.date_maj_origine desc nulls last limit 1)),
    nom = 'France Services POM''S de Soulatgé', modifiee_main = true, updated_at = now()
  where (s.origine, s.id_origine) = ('data-inclusion', 'mediation-numerique--20930') and not s.fermee
    and exists (select 1 from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and not o.fermee);
update public.structures set fermee = true, fermee_le = current_date, modifiee_main = true, updated_at = now(),
    fermee_motif = 'Doublon de « France Services POM''S de Soulatgé » (revue du 4 décembre 2026)'
  where (origine, id_origine) in (('data-inclusion', 'mediation-numerique--21052')) and not fermee
    and exists (select 1 from public.structures k where (k.origine, k.id_origine) = ('data-inclusion', 'mediation-numerique--20930') and not k.fermee);

-- D07 : on garde « MLOA Limoux » (renommée « Mission locale Ouest Audois – Limoux ») ; on retire « Mission Locale Ouest Audois / MLOA - Limoux »
update public.structures s set
    categorie = coalesce(s.categorie, (select o.categorie from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and o.categorie is not null order by o.date_maj_origine desc nulls last limit 1)),
    adresse = coalesce(s.adresse, (select o.adresse from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and o.adresse is not null order by o.date_maj_origine desc nulls last limit 1)),
    apporte = coalesce(s.apporte, (select o.apporte from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and o.apporte is not null order by o.date_maj_origine desc nulls last limit 1)),
    pour_qui = coalesce(s.pour_qui, (select o.pour_qui from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and o.pour_qui is not null order by o.date_maj_origine desc nulls last limit 1)),
    comment_orienter = coalesce(s.comment_orienter, (select o.comment_orienter from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and o.comment_orienter is not null order by o.date_maj_origine desc nulls last limit 1)),
    site_web = coalesce(s.site_web, (select o.site_web from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and o.site_web is not null order by o.date_maj_origine desc nulls last limit 1)),
    telephone_accueil = coalesce(s.telephone_accueil, (select o.telephone_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and o.telephone_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    email_accueil = coalesce(s.email_accueil, (select o.email_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and o.email_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    horaires = coalesce(s.horaires, (select o.horaires from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and o.horaires is not null order by o.date_maj_origine desc nulls last limit 1)),
    lat = coalesce(s.lat, (select o.lat from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and o.lat is not null order by o.date_maj_origine desc nulls last limit 1)),
    lng = coalesce(s.lng, (select o.lng from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and o.lng is not null order by o.date_maj_origine desc nulls last limit 1)),
    nom = 'Mission locale Ouest Audois – Limoux', modifiee_main = true, updated_at = now()
  where (s.origine, s.id_origine) = ('data-inclusion', 'mediation-numerique--4471') and not s.fermee
    and exists (select 1 from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and not o.fermee);
update public.structures set fermee = true, fermee_le = current_date, modifiee_main = true, updated_at = now(),
    fermee_motif = 'Doublon de « Mission locale Ouest Audois – Limoux » (revue du 4 décembre 2026)'
  where (origine, id_origine) in (('data-inclusion', 'mediation-numerique--37601')) and not fermee
    and exists (select 1 from public.structures k where (k.origine, k.id_origine) = ('data-inclusion', 'mediation-numerique--4471') and not k.fermee);

-- D08 : on garde « MLOA Lézignan-Corbières » (renommée « Mission locale Ouest Audois – Lézignan-Corbières ») ; on retire « Mission Locale Ouest Audois Lézignan-Corbières », « Mission locale ouest audois / MLOA - MJC - Lézignan-Corbières* »
update public.structures s set
    categorie = coalesce(s.categorie, (select o.categorie from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and o.categorie is not null order by o.date_maj_origine desc nulls last limit 1)),
    adresse = coalesce(s.adresse, (select o.adresse from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and o.adresse is not null order by o.date_maj_origine desc nulls last limit 1)),
    apporte = coalesce(s.apporte, (select o.apporte from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and o.apporte is not null order by o.date_maj_origine desc nulls last limit 1)),
    pour_qui = coalesce(s.pour_qui, (select o.pour_qui from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and o.pour_qui is not null order by o.date_maj_origine desc nulls last limit 1)),
    comment_orienter = coalesce(s.comment_orienter, (select o.comment_orienter from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and o.comment_orienter is not null order by o.date_maj_origine desc nulls last limit 1)),
    site_web = coalesce(s.site_web, (select o.site_web from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and o.site_web is not null order by o.date_maj_origine desc nulls last limit 1)),
    telephone_accueil = coalesce(s.telephone_accueil, (select o.telephone_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and o.telephone_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    email_accueil = coalesce(s.email_accueil, (select o.email_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and o.email_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    horaires = coalesce(s.horaires, (select o.horaires from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and o.horaires is not null order by o.date_maj_origine desc nulls last limit 1)),
    lat = coalesce(s.lat, (select o.lat from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and o.lat is not null order by o.date_maj_origine desc nulls last limit 1)),
    lng = coalesce(s.lng, (select o.lng from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and o.lng is not null order by o.date_maj_origine desc nulls last limit 1)),
    nom = 'Mission locale Ouest Audois – Lézignan-Corbières', modifiee_main = true, updated_at = now()
  where (s.origine, s.id_origine) = ('data-inclusion', 'mediation-numerique--5922') and not s.fermee
    and exists (select 1 from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and not o.fermee);
update public.structures set fermee = true, fermee_le = current_date, modifiee_main = true, updated_at = now(),
    fermee_motif = 'Doublon de « Mission locale Ouest Audois – Lézignan-Corbières » (revue du 4 décembre 2026)'
  where (origine, id_origine) in (('data-inclusion', 'mediation-numerique--4473'), ('data-inclusion', 'mediation-numerique--21105')) and not fermee
    and exists (select 1 from public.structures k where (k.origine, k.id_origine) = ('data-inclusion', 'mediation-numerique--5922') and not k.fermee);

-- D09 : on garde « ASF/CSF » (renommée « ASF/CSF – Association syndicale des familles ») ; on retire « Association Syndicale des Familles »
update public.structures s set
    categorie = coalesce(s.categorie, (select o.categorie from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and o.categorie is not null order by o.date_maj_origine desc nulls last limit 1)),
    adresse = coalesce(s.adresse, (select o.adresse from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and o.adresse is not null order by o.date_maj_origine desc nulls last limit 1)),
    apporte = coalesce(s.apporte, (select o.apporte from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and o.apporte is not null order by o.date_maj_origine desc nulls last limit 1)),
    pour_qui = coalesce(s.pour_qui, (select o.pour_qui from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and o.pour_qui is not null order by o.date_maj_origine desc nulls last limit 1)),
    comment_orienter = coalesce(s.comment_orienter, (select o.comment_orienter from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and o.comment_orienter is not null order by o.date_maj_origine desc nulls last limit 1)),
    site_web = coalesce(s.site_web, (select o.site_web from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and o.site_web is not null order by o.date_maj_origine desc nulls last limit 1)),
    telephone_accueil = coalesce(s.telephone_accueil, (select o.telephone_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and o.telephone_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    email_accueil = coalesce(s.email_accueil, (select o.email_accueil from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and o.email_accueil is not null order by o.date_maj_origine desc nulls last limit 1)),
    horaires = coalesce(s.horaires, (select o.horaires from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and o.horaires is not null order by o.date_maj_origine desc nulls last limit 1)),
    lat = coalesce(s.lat, (select o.lat from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and o.lat is not null order by o.date_maj_origine desc nulls last limit 1)),
    lng = coalesce(s.lng, (select o.lng from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and o.lng is not null order by o.date_maj_origine desc nulls last limit 1)),
    nom = 'ASF/CSF – Association syndicale des familles', modifiee_main = true, updated_at = now()
  where (s.origine, s.id_origine) = ('data-inclusion', 'dora--5f7db29c-0132-4df1-ba6d-f69c9e9b8d7a') and not s.fermee
    and exists (select 1 from public.structures o where (o.origine, o.id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and not o.fermee);
update public.structures set fermee = true, fermee_le = current_date, modifiee_main = true, updated_at = now(),
    fermee_motif = 'Doublon de « ASF/CSF – Association syndicale des familles » (revue du 4 décembre 2026)'
  where (origine, id_origine) in (('data-inclusion', 'mediation-numerique--21102')) and not fermee
    and exists (select 1 from public.structures k where (k.origine, k.id_origine) = ('data-inclusion', 'dora--5f7db29c-0132-4df1-ba6d-f69c9e9b8d7a') and not k.fermee);

-- 4. Premières étiquettes
update public.structures set etiquettes = (select array(select distinct x from unnest(etiquettes || array['garde_enfants']::text[]) x order by x)), updated_at = now()
  where (origine, id_origine) = ('data-inclusion', 'dora--5c139b29-386b-4392-890c-9e5f3fe30343') and not (etiquettes @> array['garde_enfants']::text[]); -- ASSOCIATION DEPARTEMENTALE POUR LE DEVELOPPEMENT DE L'INSERTION ADDI
update public.structures set etiquettes = (select array(select distinct x from unnest(etiquettes || array['sante']::text[]) x order by x)), updated_at = now()
  where (origine, id_origine) = ('data-inclusion', 'dora--06eca6f3-79ec-443d-aaf8-d07e69cb6b1c') and not (etiquettes @> array['sante']::text[]); -- Le Psycholab
update public.structures set etiquettes = (select array(select distinct x from unnest(etiquettes || array['francais']::text[]) x order by x)), updated_at = now()
  where (origine, id_origine) = ('data-inclusion', 'dora--c302952b-c08b-4ad1-98b8-b75aa71fe254') and not (etiquettes @> array['francais']::text[]); -- FAOL CREPA (LIGUE DE L'ENSEIGNEMENT DE L'AUDE - FAOL — LEA - FAOL)

commit;

-- 5. Contrôle (attendu, sur une base sans autre correction à la main) :
--    fiches en service des imports 04/05/07 : 389 ; retirées comme doublons : 11 ;
--    par type : droits 231, emploi 88, formation 23, hebergement 25, logement 17, mobilite 5 ;
--    sans catégorie : 0 ; avec une étiquette : 3.
select
  (select count(*) from public.structures where origine in ('annuaire', 'data-inclusion', 'finess', 'recherche') and not fermee) as en_service,
  (select count(*) from public.structures where fermee and fermee_motif like 'Doublon de %') as doublons_retires,
  (select count(*) from public.structures where origine in ('annuaire', 'data-inclusion', 'finess', 'recherche') and not fermee and categorie is null) as sans_categorie,
  (select count(*) from public.structures where etiquettes <> '{}') as avec_etiquette;
