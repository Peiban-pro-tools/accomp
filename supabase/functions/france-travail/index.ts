// accomp – fonction serveur « france-travail » (lots FT1 et FT4), version du 10 décembre 2026
// Interroge l'API La Bonne Boîte v2 de France Travail pour accomp.
// - FT4 : chaque recherche lue chez France Travail note les activités (NAF) des établissements repérés pour le
//   métier ROME demandé (fonction SQL ft_noter_observations, script 14e). Un échec de cette étape ne bloque rien.
// - Accès réservé : utilisatrice connectée à accomp, ou clé secrète du projet (sb_secret_… ou ancienne
//   clé service_role) pour les tests du tableau de bord. En cas de refus, un diagnostic indique le type
//   de clé reçu, jamais sa valeur.
// - Secrets lus dans Supabase : FT_CLIENT_ID, FT_CLIENT_SECRET. Jamais renvoyés.
// - Jeton France Travail gardé en mémoire jusqu'à 60 s avant son expiration (~25 min).
// - Réponses gardées 7 jours dans la table public.ft_cache (script 14d) ; « rafraichir: true » force la mise à jour.
// - Erreur 429 (quota) : une nouvelle tentative si le délai demandé est court, sinon message clair.
// - Le champ « email » de La Bonne Boîte n'est pas renvoyé tant que ses conditions d'utilisation ne sont pas vérifiées.

import { createClient } from "npm:@supabase/supabase-js@2";

const TOKEN_URL =
  "https://authentification-partenaire.francetravail.io/connexion/oauth2/access_token?realm=%2Fpartenaire";
const LBB_SCOPE = "search office api_labonneboitev2";
const LBB_BASE = "https://api.francetravail.io/partenaire/labonneboite/v2";
const CACHE_JOURS = 7;
const VERSION = "ft4-2026-12-10";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

class ErreurDemande extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

// ---------- Contrôle des paramètres (seuls ceux-ci sont transmis à France Travail) ----------

const RE_ROME = /^[A-N]\d{4}$/;
const RE_NAF = /^\d{2}\.?\d{2}[A-Z]$|^\d{2}$/;
const RE_COMMUNE = /^(\d{5}|2[AB]\d{3})$/;
const RE_SIRET = /^\d{14}$/;

function liste(v: unknown): string[] {
  if (v === undefined || v === null || v === "") return [];
  const arr = Array.isArray(v) ? v : [v];
  return arr.map((x) => String(x).trim().toUpperCase()).filter(Boolean);
}

function verifier(valeurs: string[], re: RegExp, nom: string, max: number) {
  if (valeurs.length > max) throw new ErreurDemande(`Trop de valeurs pour « ${nom} » (maximum ${max}).`);
  for (const v of valeurs) {
    if (!re.test(v)) throw new ErreurDemande(`Valeur non valide pour « ${nom} » : ${v}`);
  }
  return valeurs;
}

function entier(v: unknown, nom: string, min: number, max: number, defaut: number) {
  if (v === undefined || v === null || v === "") return defaut;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ErreurDemande(`« ${nom} » doit être un nombre entier entre ${min} et ${max}.`);
  }
  return n;
}

type Demande = { chemin: string; params: [string, string][] };

function construireDemande(action: string, corps: Record<string, unknown>): Demande {
  if (action === "recherche" || action === "nombre") {
    const rome = verifier(liste(corps.rome), RE_ROME, "rome", 20);
    const naf = verifier(liste(corps.naf), RE_NAF, "naf", 20);
    if (rome.length === 0 && naf.length === 0) {
      throw new ErreurDemande("Indiquer au moins un code « rome » ou « naf ».");
    }
    const communes = verifier(liste(corps.citycode), RE_COMMUNE, "citycode", 1);
    if (communes.length === 0) throw new ErreurDemande("Indiquer une commune « citycode » (code INSEE).");
    const distance = entier(corps.distance, "distance", 1, 199, 20);

    const params: [string, string][] = [];
    rome.forEach((r) => params.push(["rome", r]));
    naf.forEach((n) => params.push(["naf", n]));
    params.push(["citycode", communes[0]], ["distance", String(distance)]);

    if (action === "recherche") {
      params.push(["page", String(entier(corps.page, "page", 1, 50, 1))]);
      params.push(["page_size", String(entier(corps.page_size, "page_size", 1, 100, 100))]);
      return { chemin: "/recherche", params };
    }
    return { chemin: "/nombreEntreprise", params };
  }

  if (action === "potentiel") {
    const sirets = verifier(liste(corps.siret), RE_SIRET, "siret", 20);
    if (sirets.length === 0) throw new ErreurDemande("Indiquer au moins un « siret » (14 chiffres).");
    return { chemin: "/potentielEmbauche", params: sirets.map((s) => ["siret", s] as [string, string]) };
  }

  throw new ErreurDemande("Action inconnue. Actions possibles : recherche, nombre, potentiel.");
}

function cleCache(d: Demande) {
  const p = [...d.params].sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
  return `lbb${d.chemin}?` + new URLSearchParams(p).toString();
}

// ---------- Nettoyage des réponses ----------

function sansEmail(data: unknown): unknown {
  if (Array.isArray(data)) return data.map(sansEmail);
  if (data && typeof data === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      if (k === "email") continue;
      out[k] = sansEmail(v);
    }
    return out;
  }
  return data;
}

// ---------- Jeton France Travail (gardé en mémoire) ----------

let jeton: { valeur: string; expire: number } | null = null;

async function obtenirJeton(): Promise<string> {
  if (jeton && Date.now() < jeton.expire) return jeton.valeur;

  const clientId = Deno.env.get("FT_CLIENT_ID");
  const clientSecret = Deno.env.get("FT_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    throw new ErreurDemande("Secrets FT_CLIENT_ID ou FT_CLIENT_SECRET absents dans Supabase.", 500);
  }

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: clientSecret,
      scope: LBB_SCOPE,
    }),
  });
  if (!res.ok) {
    throw new ErreurDemande(`France Travail refuse le jeton (HTTP ${res.status}).`, 502);
  }
  const data = await res.json();
  const duree = Number(data.expires_in) || 1499;
  jeton = { valeur: data.access_token, expire: Date.now() + (duree - 60) * 1000 };
  return jeton.valeur;
}

// ---------- Appel de La Bonne Boîte (avec gestion du 429) ----------

async function appelerLBB(d: Demande): Promise<unknown> {
  const url = `${LBB_BASE}${d.chemin}?${new URLSearchParams(d.params).toString()}`;

  for (let tentative = 1; tentative <= 2; tentative++) {
    const token = await obtenirJeton();
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });

    if (res.ok) return await res.json();

    if (res.status === 401 && tentative === 1) {
      jeton = null; // jeton refusé : on en redemande un
      continue;
    }
    if (res.status === 429) {
      const attente = Number(res.headers.get("Retry-After")) || 1;
      if (tentative === 1 && attente <= 5) {
        await new Promise((r) => setTimeout(r, attente * 1000));
        continue;
      }
      throw new ErreurDemande(
        `Quota France Travail atteint : réessayer dans ${attente} seconde(s).`,
        429,
      );
    }

    const texte = (await res.text()).slice(0, 300);
    throw new ErreurDemande(`La Bonne Boîte répond HTTP ${res.status} : ${texte}`, res.status === 422 ? 400 : 502);
  }
  throw new ErreurDemande("La Bonne Boîte ne répond pas après deux tentatives.", 502);
}

// ---------- Clés Supabase (anciennes et nouvelles : sb_secret_…, sb_publishable_…) ----------

function clesDepuisJson(nom: string): string[] {
  const brut = Deno.env.get(nom);
  if (!brut) return [];
  try {
    const obj = JSON.parse(brut);
    if (typeof obj === "string") return [obj];
    return Object.values(obj ?? {}).filter((v): v is string => typeof v === "string" && v !== "");
  } catch {
    return [brut];
  }
}

function clesSecretes(): string[] {
  const anciennes = [Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")].filter((v): v is string => Boolean(v));
  return [...clesDepuisJson("SUPABASE_SECRET_KEYS"), ...anciennes];
}

function clePublique(): string {
  return clesDepuisJson("SUPABASE_PUBLISHABLE_KEYS")[0] ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
}

// Décrit le type de clé reçue, sans jamais en montrer la valeur (diagnostic en cas de refus).
function typeDeCle(v: string): string {
  if (!v) return "aucune";
  if (v.startsWith("sb_secret_")) return "clé secrète sb_secret_ (non reconnue)";
  if (v.startsWith("sb_publishable_")) return "clé publique sb_publishable_ (insuffisante)";
  const morceaux = v.split(".");
  if (morceaux.length === 3) {
    try {
      const charge = JSON.parse(atob(morceaux[1].replace(/-/g, "+").replace(/_/g, "/")));
      return `jeton JWT, rôle « ${charge.role ?? "inconnu"} »`;
    } catch {
      return "jeton JWT illisible";
    }
  }
  return "format inconnu";
}

// ---------- Serveur ----------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, erreur: "Utiliser la méthode POST." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const secretes = clesSecretes();
  if (secretes.length === 0) return json({ ok: false, erreur: "Aucune clé secrète Supabase disponible pour la fonction." }, 500);
  const admin = createClient(url, secretes[0], { auth: { persistSession: false } });

  try {
    // 1. Accès réservé : clé secrète du projet (tests du tableau de bord) ou utilisatrice connectée
    const auth = req.headers.get("Authorization") ?? "";
    const bearer = auth.replace(/^Bearer\s+/i, "").trim();
    const apikey = (req.headers.get("apikey") ?? "").trim();

    let autorise = [bearer, apikey].some((c) => c !== "" && secretes.includes(c));
    if (!autorise && bearer && !bearer.startsWith("sb_")) {
      const userClient = createClient(url, clePublique() || apikey, {
        global: { headers: { Authorization: `Bearer ${bearer}` } },
        auth: { persistSession: false },
      });
      const { data } = await userClient.auth.getUser(bearer);
      autorise = Boolean(data?.user);
    }
    if (!autorise) {
      return json({
        ok: false,
        erreur: "Accès réservé : se connecter à accomp.",
        diagnostic: {
          authorization_recu: typeDeCle(bearer),
          apikey_recu: typeDeCle(apikey),
          cles_secretes_connues_par_la_fonction: secretes.length,
        },
      }, 401);
    }

    // 2. Lecture et contrôle de la demande
    let corps: Record<string, unknown> = {};
    try {
      corps = await req.json();
    } catch {
      throw new ErreurDemande("Corps de la demande illisible : envoyer du JSON.");
    }
    const action = String(corps.action ?? "");
    const demande = construireDemande(action, corps);
    const cleC = cleCache(demande);
    const rafraichir = corps.rafraichir === true;

    // 3. Cache (7 jours)
    if (!rafraichir) {
      const { data: enCache } = await admin
        .from("ft_cache")
        .select("reponse, cree_le, expire_le")
        .eq("cle", cleC)
        .gt("expire_le", new Date().toISOString())
        .maybeSingle();
      if (enCache) {
        return json({ ok: true, action, source: "cache", donnees_du: enCache.cree_le, version: VERSION, resultat: enCache.reponse });
      }
    }

    // 4. Appel France Travail
    const brut = await appelerLBB(demande);
    const resultat = sansEmail(brut);

    const maintenant = new Date();
    const expire = new Date(maintenant.getTime() + CACHE_JOURS * 24 * 3600 * 1000);
    const { error: errCache } = await admin.from("ft_cache").upsert({
      cle: cleC,
      reponse: resultat,
      cree_le: maintenant.toISOString(),
      expire_le: expire.toISOString(),
    });
    // FT4 : activités des établissements repérés pour ce métier (sans bloquer la réponse en cas d'échec)
    let avertissementObs: string | undefined;
    if (action === "recherche") {
      const romeDemande = demande.params.filter(([k]) => k === "rome").map(([, v]) => v);
      const items = (resultat as { items?: Record<string, unknown>[] })?.items;
      if (Array.isArray(items) && items.length) {
        const obs = items
          .map((i) => ({
            rome: String(i.rome ?? (romeDemande.length === 1 ? romeDemande[0] : "")),
            siret: String(i.siret ?? ""),
            naf: String(i.naf ?? ""),
          }))
          .filter((o) => o.rome && o.siret && o.naf);
        const { error: errObs } = await admin.rpc("ft_noter_observations", { p: obs });
        if (errObs) avertissementObs = `Activités non notées : ${errObs.message}`;
      }
    }

    // Ménage léger des entrées expirées (sans bloquer la réponse en cas d'échec)
    await admin.from("ft_cache").delete().lt("expire_le", maintenant.toISOString());

    return json({
      ok: true,
      action,
      source: "france-travail",
      donnees_du: maintenant.toISOString(),
      version: VERSION,
      avertissement_cache: errCache ? `Résultat non mis en cache : ${errCache.message}` : undefined,
      avertissement_observations: avertissementObs,
      resultat,
    });
  } catch (e) {
    if (e instanceof ErreurDemande) return json({ ok: false, erreur: e.message }, e.status);
    return json({ ok: false, erreur: "Erreur inattendue dans la fonction : " + String(e) }, 500);
  }
});
