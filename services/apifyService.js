import axios from "axios";

/**
 * Servicio de extracción de comentarios / likes usando Apify.
 *
 * Variables de entorno:
 *  - APIFY_TOKEN                        (obligatorio para extraer)
 *  - APIFY_INSTAGRAM_COMMENTS_ACTOR     (default: apify/instagram-scraper)
 *  - APIFY_INSTAGRAM_POSTS_ACTOR        (default: apify/instagram-scraper)
 *  - APIFY_FACEBOOK_COMMENTS_ACTOR      (default: apify/facebook-comments-scraper)
 *  - APIFY_FACEBOOK_POSTS_ACTOR         (default: apify/facebook-posts-scraper)
 *
 * Cualquier actor propio de Apify puede sustituirse por variable de entorno,
 * siempre que reciba `directUrls`/`startUrls` y devuelva items de comentarios.
 */

const APIFY_BASE = "https://api.apify.com/v2";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

export const apifyConfigured = () => Boolean((process.env.APIFY_TOKEN || "").trim());

const envActor = (key, fallback) => (process.env[key] || fallback).trim();

const normalizeActorId = (actorId) => String(actorId).replace("/", "~");

const actors = {
  instagramComments: () =>
    normalizeActorId(envActor("APIFY_INSTAGRAM_COMMENTS_ACTOR", "apify/instagram-scraper")),
  instagramPosts: () =>
    normalizeActorId(envActor("APIFY_INSTAGRAM_POSTS_ACTOR", "apify/instagram-scraper")),
  facebookComments: () =>
    normalizeActorId(envActor("APIFY_FACEBOOK_COMMENTS_ACTOR", "apify/facebook-comments-scraper")),
  facebookPosts: () =>
    normalizeActorId(envActor("APIFY_FACEBOOK_POSTS_ACTOR", "apify/facebook-posts-scraper"))
};

/* ------------------------------------------------------------------ */
/* URLs                                                                */
/* ------------------------------------------------------------------ */

export function normalizeUrl(raw) {
  if (!raw) return null;
  let value = String(raw).trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;

  try {
    const parsed = new URL(value);
    parsed.hash = "";
    // Instagram comparte parámetros de tracking (igsh, utm_*) que no cambian el post.
    if (parsed.hostname.includes("instagram.com")) {
      parsed.search = "";
    } else {
      [...parsed.searchParams.keys()].forEach((key) => {
        if (/^utm_/i.test(key)) parsed.searchParams.delete(key);
      });
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function detectPlatform(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "instagram.com" || host.endsWith(".instagram.com")) return "instagram";
    if (
      host === "facebook.com" ||
      host === "fb.com" ||
      host === "fb.watch" ||
      host === "m.facebook.com" ||
      host.endsWith(".facebook.com")
    ) {
      return "facebook";
    }
    return "otro";
  } catch {
    return "otro";
  }
}

/* ------------------------------------------------------------------ */
/* Entradas de los actores                                             */
/* ------------------------------------------------------------------ */

export function buildCommentsInput(platform, url, limit = 500) {
  if (platform === "facebook") {
    return {
      startUrls: [{ url }],
      resultsLimit: limit,
      includeNestedComments: false
    };
  }
  return {
    directUrls: [url],
    resultsType: "comments",
    resultsLimit: limit
  };
}

export function buildLikesInput(platform, url) {
  if (platform === "facebook") {
    return {
      startUrls: [{ url }],
      resultsLimit: 1
    };
  }
  return {
    directUrls: [url],
    resultsType: "posts",
    resultsLimit: 1
  };
}

export function actorFor(platform, kind) {
  if (platform === "facebook") {
    return kind === "comments" ? actors.facebookComments() : actors.facebookPosts();
  }
  return kind === "comments" ? actors.instagramComments() : actors.instagramPosts();
}

/* ------------------------------------------------------------------ */
/* API Apify                                                           */
/* ------------------------------------------------------------------ */

const authParams = () => ({ token: (process.env.APIFY_TOKEN || "").trim() });

const runSummary = (data) => ({
  id: data?.id || null,
  datasetId: data?.defaultDatasetId || null,
  status: data?.status || null,
  startedAt: data?.startedAt || null
});

export async function startRun(actorId, input) {
  const res = await axios.post(
    `${APIFY_BASE}/acts/${normalizeActorId(actorId)}/runs`,
    input,
    {
      params: authParams(),
      headers: { "Content-Type": "application/json" },
      timeout: 30000
    }
  );
  return runSummary(res.data?.data);
}

export async function getRun(runId) {
  const res = await axios.get(`${APIFY_BASE}/actor-runs/${runId}`, {
    params: authParams(),
    timeout: 30000
  });
  return runSummary(res.data?.data);
}

export async function getDatasetItems(datasetId, limit = 5000) {
  if (!datasetId) return [];
  const res = await axios.get(`${APIFY_BASE}/datasets/${datasetId}/items`, {
    params: { ...authParams(), format: "json", clean: "true", limit },
    timeout: 60000
  });
  return Array.isArray(res.data) ? res.data : [];
}

export async function runActorSync(actorId, input, options = {}) {
  const res = await axios.post(
    `${APIFY_BASE}/acts/${normalizeActorId(actorId)}/run-sync-get-dataset-items`,
    input,
    {
      params: {
        ...authParams(),
        format: "json",
        clean: "true",
        limit: options.limit || 100,
        timeout: options.timeout || 120
      },
      headers: { "Content-Type": "application/json" },
      timeout: (options.timeout || 120) * 1000 + 15000
    }
  );
  return Array.isArray(res.data) ? res.data : [];
}

/* ------------------------------------------------------------------ */
/* Normalización de resultados                                         */
/* ------------------------------------------------------------------ */

const pick = (obj, keys) => {
  for (const key of keys) {
    const value = key.split(".").reduce((acc, part) => (acc == null ? acc : acc[part]), obj);
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
};

const toInt = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
};

const cleanHandle = (value) => {
  if (!value) return "";
  return String(value)
    .trim()
    .replace(/^@/, "")
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/\/+$/, "");
};

const decodeHtml = (value) =>
  String(value)
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

function normalizeCommentItem(item, platform) {
  const rawUsername =
    pick(item, [
      "ownerUsername",
      "username",
      "owner.username",
      "user.username",
      "author.username",
      "profileName",
      "profile_url",
      "profileUrl",
      "authorName",
      "name"
    ]) || "";

  const username = cleanHandle(rawUsername);
  const nombre =
    pick(item, ["ownerFullName", "fullName", "owner.fullName", "user.fullName", "profileName", "name"]) ||
    username;
  const texto =
    pick(item, ["text", "comment", "message", "body", "caption"]) || "";
  const likes = toInt(pick(item, ["likesCount", "likes", "reactionsCount", "likeCount", "reactions.likes"])) || 0;
  const fecha = pick(item, ["timestamp", "date", "createdAt", "created_at", "time", "datetime"]) || null;
  const avatar =
    pick(item, [
      "ownerProfilePicUrl",
      "profilePicUrl",
      "profilePic",
      "profilePicture",
      "owner.profilePicUrl",
      "user.profilePicUrl",
      "author.profilePicUrl"
    ]) || null;

  if (!username) return null;

  return {
    username,
    nombre: String(nombre || username).trim(),
    texto: String(texto).slice(0, 600),
    likes,
    fecha,
    avatar,
    plataforma: platform
  };
}

export function dedupeParticipants(list = []) {
  const map = new Map();
  for (const item of list) {
    if (!item || !item.username) continue;
    const key = String(item.username).toLowerCase().trim();
    if (!key) continue;
    const current = map.get(key);
    if (!current) {
      map.set(key, item);
    } else if ((item.likes || 0) > (current.likes || 0)) {
      map.set(key, item);
    }
  }
  return [...map.values()];
}

export function normalizeComments(items = [], platform = "instagram") {
  const participantes = dedupeParticipants(
    (Array.isArray(items) ? items : [])
      .map((item) => normalizeCommentItem(item, platform))
      .filter(Boolean)
  );

  return {
    participantes,
    comentarios_count: participantes.length
  };
}

export function normalizePost(items = [], platform = "instagram") {
  const item = Array.isArray(items) ? items[0] : null;
  if (!item) return {};

  return {
    likes_count: toInt(pick(item, ["likesCount", "likes", "likeCount", "reactionsCount", "reactions.likes"])),
    comentarios_totales: toInt(pick(item, ["commentsCount", "comments", "commentCount"])),
    imagen_url:
      pick(item, ["displayUrl", "display_url", "thumbnailUrl", "thumbnail", "image", "imageUrl", "picture", "full_picture"]) ||
      null,
    cuenta:
      cleanHandle(pick(item, ["ownerUsername", "username", "owner.username", "pageName", "user.name", "name"]) || "") ||
      null,
    caption: pick(item, ["caption", "text", "description", "message"]) || null
  };
}

/* ------------------------------------------------------------------ */
/* Metadatos Open Graph (imagen del post, sin gastar Apify)             */
/* ------------------------------------------------------------------ */

export async function fetchOpenGraph(url) {
  try {
    const res = await axios.get(url, {
      timeout: 9000,
      maxRedirects: 3,
      headers: {
        "User-Agent": BROWSER_UA,
        "Accept-Language": "es-MX,es;q=0.9,en;q=0.8",
        Accept: "text/html,application/xhtml+xml"
      },
      validateStatus: (status) => status < 500
    });

    const html = String(res.data || "").slice(0, 500000);
    const meta = (property) => {
      const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const patterns = [
        new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]*content=["']([^"']+)["']`, "i"),
        new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, "i")
      ];
      for (const re of patterns) {
        const match = html.match(re);
        if (match?.[1]) return decodeHtml(match[1]);
      }
      return null;
    };

    return {
      imagen_url: meta("og:image") || meta("twitter:image"),
      titulo: meta("og:title") || meta("twitter:title"),
      descripcion: meta("og:description") || meta("twitter:description")
    };
  } catch {
    return {};
  }
}
