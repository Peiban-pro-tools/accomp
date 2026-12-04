-- =====================================================================
-- accomp : fiches modifiables depuis le site, suppression « douce »,
-- dispositifs sans accueil physique (point dans la mer)
-- À coller dans l'éditeur SQL de Supabase, après les scripts 01 à 06.
-- Écrit le 2026-12-04. Peut être relancé sans créer de doublons.
-- Ensuite : relancer 04_structures_import.sql (courriels data·inclusion, option B).
-- =====================================================================

begin;

-- 1. Colonnes
alter table public.structures
  add column if not exists modifiee_main         boolean not null default false,
  add column if not exists fermee                boolean not null default false,
  add column if not exists fermee_le             date,
  add column if not exists fermee_motif          text,
  add column if not exists sans_accueil_physique boolean not null default false;

comment on column public.structures.modifiee_main is
  'Vrai dès qu''une fiche importée est corrigée depuis le site : les imports ne l''écrasent plus.';
comment on column public.structures.fermee is
  'Suppression douce : la fiche « n''existe plus » ; masquée de la carte, ignorée par les imports, rétablissable.';
comment on column public.structures.sans_accueil_physique is
  'Dispositif sans lieu d''accueil (aide, plateforme, numéro national) : affiché dans le point « Sans accueil physique » en mer.';

alter table public.structures drop constraint if exists structures_fermee_motif_check;
alter table public.structures add constraint structures_fermee_motif_check
  check (fermee_motif is null or char_length(fermee_motif) <= 300);

-- Origine « sirene » prévue pour les agences d'intérim et les auto-écoles (étape suivante)
alter table public.structures drop constraint if exists structures_origine_check;
alter table public.structures add constraint structures_origine_check
  check (origine in ('manuel', 'annuaire', 'data-inclusion', 'finess', 'recherche', 'sirene'));

create index if not exists structures_fermee_idx on public.structures (fermee);

-- 2. Sources
insert into public.sources (titre, url, editeur, date_consultation)
  select 'Règlement des aides financières individuelles (RAFI) 2026 du Département de l''Aude – annexe 2 : règlement du FSL',
         'https://www.aude.fr/sites/default/files/media/downloads/RAFI%202026.pdf', 'Département de l''Aude', date '2026-12-04'
  where not exists (select 1 from public.sources where titre = 'Règlement des aides financières individuelles (RAFI) 2026 du Département de l''Aude – annexe 2 : règlement du FSL');
insert into public.sources (titre, url, editeur, date_consultation)
  select 'Garantie Visale : caution pour le locataire (service-public.gouv.fr)',
         'https://www.service-public.gouv.fr/particuliers/vosdroits/F32320', 'DILA', date '2026-12-04'
  where not exists (select 1 from public.sources where titre = 'Garantie Visale : caution pour le locataire (service-public.gouv.fr)');
insert into public.sources (titre, url, editeur, date_consultation)
  select 'L''accès au logement des réfugiés – Délégation interministérielle à l''hébergement et à l''accès au logement (Dihal)',
         'https://www.info.gouv.fr/organisation/delegation-interministerielle-a-l-hebergement-et-a-l-acces-au-logement/lacces-au-logement-des-refugies', 'Dihal', date '2026-12-04'
  where not exists (select 1 from public.sources where titre = 'L''accès au logement des réfugiés – Délégation interministérielle à l''hébergement et à l''accès au logement (Dihal)');

-- 3. Dispositifs sans accueil physique
insert into public.structures (nom, type_besoin, categorie, apporte, pour_qui, comment_orienter, site_web,
  origine, id_origine, lien_origine, date_verification, sans_accueil_physique, source_id)
select v.nom, v.type_besoin, v.categorie, v.apporte, v.pour_qui, v.comment_orienter, v.site_web,
  'recherche', v.id_origine, v.lien_origine, date '2026-12-04', true, s.id
from (values
  ('Fonds de solidarité pour le logement (FSL) de l''Aude', 'logement', 'Aide financière du Département',
   'Aide financière pour payer les dépenses liées au logement : entrer dans un logement ou s''y maintenir. Formes et montants des aides : voir le règlement du Département [À VÉRIFIER].',
   'Ménages de l''Aude qui ont du mal à payer les frais de leur logement. Les critères sont fixés par le Département (règlement du FSL, annexe 2 du RAFI 2026).',
   'La demande passe par un travailleur social, qui la fait pour la personne (service-public.fr). Lire le règlement de l''Aude avant de monter le dossier.',
   null, 'recherche--fsl-aude', 'https://www.aude.fr/sites/default/files/media/downloads/RAFI%202026.pdf',
   'Règlement des aides financières individuelles (RAFI) 2026 du Département de l''Aude – annexe 2 : règlement du FSL'),
  ('Garantie Visale (Action Logement)', 'logement', 'Caution locative gratuite',
   'Caution gratuite : Action Logement se porte garant auprès du propriétaire en cas de loyers impayés.',
   'Conditions selon l''âge et la situation : notamment les jeunes de moins de 30 ans, certains salariés et les travailleurs saisonniers. Vérifier la situation de la personne sur service-public.fr [À VÉRIFIER au cas par cas].',
   'Demande en ligne sur visale.fr, avant la signature du bail : le propriétaire doit signer le contrat de cautionnement avant le bail.',
   'https://www.visale.fr', 'recherche--visale', 'https://www.service-public.gouv.fr/particuliers/vosdroits/F32320',
   'Garantie Visale : caution pour le locataire (service-public.gouv.fr)'),
  ('Plateforme nationale pour le logement des réfugiés (Dihal)', 'logement', 'Dispositif national de mobilité géographique',
   'Propose aux réfugiés prêts à déménager un logement dans un territoire où l''accès au logement est plus facile, avec un accompagnement social.',
   'Bénéficiaires de la protection internationale qui acceptent une mobilité géographique.',
   'Pas de demande directe par la personne : le profil est transmis par la structure qui l''héberge ou l''accompagne. Rôle d''AGIR 11 dans ce circuit : [À VÉRIFIER auprès du chef de service].',
   null, 'recherche--pnlr', 'https://www.info.gouv.fr/organisation/delegation-interministerielle-a-l-hebergement-et-a-l-acces-au-logement/lacces-au-logement-des-refugies',
   'L''accès au logement des réfugiés – Délégation interministérielle à l''hébergement et à l''accès au logement (Dihal)')
) as v (nom, type_besoin, categorie, apporte, pour_qui, comment_orienter, site_web, id_origine, lien_origine, source_titre)
join public.sources s on s.titre = v.source_titre
on conflict (origine, id_origine) where id_origine is not null do update set
  nom = excluded.nom, type_besoin = excluded.type_besoin, categorie = excluded.categorie, apporte = excluded.apporte,
  pour_qui = excluded.pour_qui, comment_orienter = excluded.comment_orienter, site_web = excluded.site_web,
  lien_origine = excluded.lien_origine, sans_accueil_physique = true, source_id = excluded.source_id, updated_at = now()
where not structures.modifiee_main and not structures.fermee;

-- 4. Contrôle : 3 dispositifs sans accueil physique, 0 fiche retirée
select count(*) filter (where sans_accueil_physique) as sans_accueil_physique,
       count(*) filter (where fermee) as fiches_retirees,
       count(*) as total
from public.structures;

commit;
