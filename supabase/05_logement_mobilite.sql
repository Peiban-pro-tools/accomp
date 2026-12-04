-- =====================================================================
-- accomp : logement durable, hébergement temporaire et mobilité
-- À coller dans l'éditeur SQL de Supabase, après 04_structures_import.sql.
-- Généré par scripts/gen_05_logement_mobilite.py le 2026-12-04.
-- Attendu à la fin : 9 fiches « recherche » ; les fiches d'hébergement passent dans le type « hebergement ».
-- Peut être relancé sans créer de doublons.
-- =====================================================================

begin;

-- 1. Nouveau type « hebergement » et nouvelle origine « recherche »
alter table public.structures drop constraint if exists structures_type_besoin_check;
alter table public.structures add constraint structures_type_besoin_check
  check (type_besoin in ('emploi', 'formation', 'logement', 'droits', 'mobilite', 'hebergement'));
alter table public.structures drop constraint if exists structures_origine_check;
alter table public.structures add constraint structures_origine_check
  check (origine in ('manuel', 'annuaire', 'data-inclusion', 'finess', 'recherche', 'sirene'));

-- 2. L'hébergement temporaire devient un type à part (repère, masqué par défaut sur la carte)
update public.structures set type_besoin = 'hebergement', updated_at = now()
where type_besoin = 'logement' and origine in ('finess', 'data-inclusion') and not modifiee_main
  and (categorie ~* '(CHRS|réinsertion sociale|centre d''accueil|hébergement d''urgence|CPH|provisoire d''hébergement|CADA|demandeurs d''asile|jeunes travailleurs|centre parental|maternel)');

-- 3. Sources
insert into public.sources (titre, url, editeur, date_consultation)
  select 'Acceslibre (beta.gouv.fr)', null, null, date '2026-12-04' where not exists (select 1 from public.sources where titre = 'Acceslibre (beta.gouv.fr)');
insert into public.sources (titre, url, editeur, date_consultation)
  select 'Avis de marchés publics d''Alogea (TED, BOAMP 2025) pour l''adresse ; site d''Alogea', null, null, date '2026-12-04' where not exists (select 1 from public.sources where titre = 'Avis de marchés publics d''Alogea (TED, BOAMP 2025) pour l''adresse ; site d''Alogea');
insert into public.sources (titre, url, editeur, date_consultation)
  select 'Avis de marchés publics de Domitia Habitat (2026)', null, null, date '2026-12-04' where not exists (select 1 from public.sources where titre = 'Avis de marchés publics de Domitia Habitat (2026)');
insert into public.sources (titre, url, editeur, date_consultation)
  select 'Liste des associations agréées pour l''intermédiation locative, ministère de la Transition écologique (février 2018)', null, null, date '2026-12-04' where not exists (select 1 from public.sources where titre = 'Liste des associations agréées pour l''intermédiation locative, ministère de la Transition écologique (février 2018)');
insert into public.sources (titre, url, editeur, date_consultation)
  select 'Liste des organismes HLM de la préfecture des Pyrénées-Orientales (janvier 2022)', null, null, date '2026-12-04' where not exists (select 1 from public.sources where titre = 'Liste des organismes HLM de la préfecture des Pyrénées-Orientales (janvier 2022)');
insert into public.sources (titre, url, editeur, date_consultation)
  select 'Page de l''association sur HelloAsso', null, null, date '2026-12-04' where not exists (select 1 from public.sources where titre = 'Page de l''association sur HelloAsso');
insert into public.sources (titre, url, editeur, date_consultation)
  select 'Site d''Habitat Audois (consulté le 4 décembre 2026)', null, null, date '2026-12-04' where not exists (select 1 from public.sources where titre = 'Site d''Habitat Audois (consulté le 4 décembre 2026)');
insert into public.sources (titre, url, editeur, date_consultation)
  select 'Site de l''ADIL de l''Aude (ANIL)', null, null, date '2026-12-04' where not exists (select 1 from public.sources where titre = 'Site de l''ADIL de l''Aude (ANIL)');
insert into public.sources (titre, url, editeur, date_consultation)
  select 'Site du Département de l''Aude', null, null, date '2026-12-04' where not exists (select 1 from public.sources where titre = 'Site du Département de l''Aude');

-- 4. Fiches relevées sur des sources publiques
insert into public.structures (nom, type_besoin, categorie, commune_insee, adresse, lat, lng, apporte, pour_qui,
  comment_orienter, site_web, telephone_accueil, email_accueil, horaires, origine, id_origine, lien_origine,
  date_maj_origine, date_verification, source_id)
select v.nom, v.type_besoin, v.categorie, v.commune_insee, v.adresse, v.lat, v.lng, v.apporte, v.pour_qui,
  v.comment_orienter, v.site_web, v.telephone_accueil, v.email_accueil, v.horaires, v.origine, v.id_origine,
  v.lien_origine, date '2026-12-04', date '2026-12-04', s.id
from (values
  ('Habitat Audois – siège et point d''accueil', 'logement', 'Bailleur social (office public de l''habitat de l''Aude)', '11069', '1 place Saint-Étienne, 11000 Carcassonne', 43.20967, 2.36190, 'Office public de l''habitat du Département : plus de 7 200 logements sociaux dans plus de 110 communes de l''Aude.', 'Ménages sous plafonds de ressources du logement social.', 'Demande de logement social : en ligne sur demande-logement-social.gouv.fr ou au guichet d''un bailleur. La demande vaut pour tout le département ; le bailleur contacte le demandeur si un logement correspond.', 'https://www.habitat-audois.fr', '04 68 10 32 50', 'aude@habitat-audois.fr', 'Lundi au vendredi : 9 h à 12 h, 13 h à 16 h 30', 'recherche', 'habitat-audois-siege', 'https://www.habitat-audois.fr/', 'Site d''Habitat Audois (consulté le 4 décembre 2026)'),
  ('Alogea – siège', 'logement', 'Bailleur social (entreprise sociale pour l''habitat)', '11069', '6 rue Barbès, 11000 Carcassonne', 43.21346, 2.35469, 'Entreprise sociale pour l''habitat présente dans l''Aude et l''Ariège. [À VÉRIFIER : agences et horaires d''accueil sur alogea.fr]', 'Ménages sous plafonds de ressources du logement social.', 'Demande de logement social : en ligne sur demande-logement-social.gouv.fr ou au guichet d''un bailleur. La demande vaut pour tout le département ; le bailleur contacte le demandeur si un logement correspond.', 'https://www.alogea.fr', null, null, null, 'recherche', 'alogea-siege', 'https://www.alogea.fr', 'Avis de marchés publics d''Alogea (TED, BOAMP 2025) pour l''adresse ; site d''Alogea'),
  ('Marcou Habitat – siège', 'logement', 'Bailleur social (coopérative HLM)', '11069', '4 boulevard Marcou, 11000 Carcassonne', 43.21157, 2.34698, 'Coopérative HLM présente dans l''Aude et les départements voisins.', 'Ménages sous plafonds de ressources du logement social.', 'Demande de logement social : en ligne sur demande-logement-social.gouv.fr ou au guichet d''un bailleur. La demande vaut pour tout le département ; le bailleur contacte le demandeur si un logement correspond.', null, '04 68 71 00 88', null, null, 'recherche', 'marcou-habitat-siege', null, 'Liste des organismes HLM de la préfecture des Pyrénées-Orientales (janvier 2022)'),
  ('Marcou Habitat – Narbonne', 'logement', 'Bailleur social (coopérative HLM)', '11262', '6 avenue Pierre Sémard, 11100 Narbonne', 43.18980, 3.00668, 'Implantation de Marcou Habitat à Narbonne. [À VÉRIFIER : accueil du public et horaires]', 'Ménages sous plafonds de ressources du logement social.', 'Demande de logement social : en ligne sur demande-logement-social.gouv.fr ou au guichet d''un bailleur. La demande vaut pour tout le département ; le bailleur contacte le demandeur si un logement correspond.', null, null, null, null, 'recherche', 'marcou-habitat-narbonne', 'https://acceslibre.beta.gouv.fr/app/11-narbonne/a/immobilier/erp/marcou-habitat/', 'Acceslibre (beta.gouv.fr)'),
  ('Domitia Habitat – siège', 'logement', 'Bailleur social (office public de l''habitat du Grand Narbonne)', '11262', '27 rue Nicolas Leblanc, 11100 Narbonne', 43.15843, 2.96734, 'Office public de l''habitat rattaché au Grand Narbonne. [À VÉRIFIER : point d''accueil des demandeurs]', 'Ménages sous plafonds de ressources du logement social.', 'Demande de logement social : en ligne sur demande-logement-social.gouv.fr ou au guichet d''un bailleur. La demande vaut pour tout le département ; le bailleur contacte le demandeur si un logement correspond.', 'https://www.domitia-habitat.fr', '04 68 65 56 55', null, null, 'recherche', 'domitia-habitat-siege', 'https://www.domitia-habitat.fr', 'Avis de marchés publics de Domitia Habitat (2026)'),
  ('ADIL de l''Aude', 'logement', 'Agence départementale d''information sur le logement', '11069', 'Maison de l''architecture et de l''environnement, 28 avenue Claude Bernard, 11000 Carcassonne', 43.22841, 2.34865, 'Information gratuite, neutre et personnalisée sur le logement : location, bail, aides, droits et obligations des locataires, mal-logement.', 'Tous publics : locataires, futurs locataires, propriétaires.', 'Sur rendez-vous. Permanences dans le département, notamment à Narbonne (Maison de l''habitat du Grand Narbonne, 8 avenue Maréchal-Foch) et à la CAF de Carcassonne : voir le site.', 'https://www.anil.org/adil-11/', '04 68 11 56 20', null, null, 'recherche', 'adil-11', 'https://www.anil.org/adil-11/horaires-et-permanences/', 'Site de l''ADIL de l''Aude (ANIL)'),
  ('Habitat Développement Méditerranée', 'logement', 'Intermédiation locative (parc privé)', '11069', '4 impasse des Caroubiers, 11000 Carcassonne', 43.22290, 2.36401, 'Opérateur agréé pour l''intermédiation locative : un organisme loue ou gère un logement privé pour le proposer à un ménage en difficulté. [À VÉRIFIER : liste de 2018, activité actuelle]', 'Ménages en difficulté d''accès au logement.', 'Orientation par un travailleur social. [À VÉRIFIER : passage par le SIAO pour ce dispositif dans l''Aude]', null, null, null, null, 'recherche', 'hdm-iml', null, 'Liste des associations agréées pour l''intermédiation locative, ministère de la Transition écologique (février 2018)'),
  ('Mobil''Activ – plateforme mobilité', 'mobilite', 'Plateforme de mobilité', '11009', 'Centre social Michel-Escande, 11170 Alzonne', 43.25637, 2.16757, 'Accompagnement à la mobilité et location de véhicules à moindre coût (vélo, scooter, véhicule électrique, avec ou sans permis).', 'Personnes en recherche d''emploi ou en parcours d''insertion qui ont des difficultés pour se déplacer.', 'Porté par le CIAS Carcassonne Agglo Solidarité. [À VÉRIFIER : territoire couvert et modalités d''orientation]', 'https://www.aude.fr/beneficier-de-la-plateforme-mobilite', null, null, null, 'recherche', 'mobil-activ', 'https://www.aude.fr/beneficier-de-la-plateforme-mobilite', 'Site du Département de l''Aude'),
  ('Aude Mobilité', 'mobilite', 'Location solidaire de véhicules', '11262', '11100 Narbonne', 43.16671, 3.05014, 'Association créée en 2024 : location de voitures et de scooters à tarif réduit pour l''insertion. [À VÉRIFIER : adresse et conditions]', 'Personnes en situation de précarité sociale ou professionnelle, Narbonne et environs.', null, 'https://www.helloasso.com/associations/aude-mobilite', null, null, null, 'recherche', 'aude-mobilite', 'https://www.helloasso.com/associations/aude-mobilite', 'Page de l''association sur HelloAsso')
) as v (nom, type_besoin, categorie, commune_insee, adresse, lat, lng, apporte, pour_qui, comment_orienter, site_web,
        telephone_accueil, email_accueil, horaires, origine, id_origine, lien_origine, source_titre)
join public.sources s on s.titre = v.source_titre
on conflict (origine, id_origine) where id_origine is not null do update set
  nom = excluded.nom, type_besoin = excluded.type_besoin, categorie = excluded.categorie,
  commune_insee = excluded.commune_insee, adresse = excluded.adresse, lat = excluded.lat, lng = excluded.lng,
  apporte = excluded.apporte, pour_qui = excluded.pour_qui, comment_orienter = excluded.comment_orienter,
  site_web = excluded.site_web, telephone_accueil = excluded.telephone_accueil, email_accueil = excluded.email_accueil,
  horaires = excluded.horaires, lien_origine = excluded.lien_origine, date_maj_origine = excluded.date_maj_origine,
  date_verification = excluded.date_verification, source_id = excluded.source_id, updated_at = now()
where not structures.modifiee_main and not structures.fermee;

-- 5. Contrôle
select type_besoin, count(*) from public.structures group by type_besoin order by type_besoin;

commit;
