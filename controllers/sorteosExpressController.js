import crypto from "crypto";
import pool from "../config/db.js";
import {
  actorFor,
  apifyConfigured,
  buildCommentsInput,
  buildLikesInput,
  dedupeParticipants,
  detectPlatform,
  fetchOpenGraph,
  getDatasetItems,
  getRun,
  normalizeComments,
  normalizePost,
  normalizeUrl,
  runActorSync,
  startRun
} from "../services/apifyService.js";
import {
  activarSorteosProgramados,
  ensureSorteosExpressSchema,
  limpiarPreviewsAntiguas
} from "../models/sorteosExpressModel.js";

const ESTADOS_TERMINALES_ERROR = ["FAILED", "ABORTED", "TIMED-OUT"];
const MAX_FUENTES = 5;
const LIMITE_DEFAULT = 500;

/* ================================================================== */
/* Helpers                                                             */
/* ================================================================== */

const toInt = (value, fallback = null) => {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : fallback;
};

const clamp = (value, min, max, fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

const parseJson = (value, fallback) => {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

const mapFuente = (row, { withParticipantes = true } = {}) => {
  if (!row) return null;
  return {
    ...row,
    likes_count: row.likes_count === null ? null : Number(row.likes_count),
    comentarios_count: Number(row.comentarios_count || 0),
    comentarios_totales: row.comentarios_totales === null ? null : Number(row.comentarios_totales),
    participantes_count:
      row.participantes_count !== undefined
        ? Number(row.participantes_count)
        : (parseJson(row.participantes, []) || []).length,
    participantes: withParticipantes ? parseJson(row.participantes, []) : []
  };
};

const criterioScore = (fuente, criterio) => {
  if (criterio === "likes") return Number(fuente.likes_count || 0);
  return Number(fuente.comentarios_count || 0);
};

const calcularGanadora = (fuentes, criterio) => {
  if (!fuentes?.length) return null;
  return [...fuentes].sort((a, b) => criterioScore(b, criterio) - criterioScore(a, criterio))[0]?.id || null;
};

const normalizarPremios = (premios, cantidadGanadores, premioTitulo) => {
  const total = clamp(cantidadGanadores, 1, 1000, 1);
  let lista = Array.isArray(premios)
    ? premios
        .map((p) => ({
          titulo: String(p?.titulo || "").trim(),
          cantidad: Math.max(1, toInt(p?.cantidad, 1) || 1)
        }))
        .filter((p) => p.titulo)
    : [];

  if (!lista.length) {
    lista = [{ titulo: String(premioTitulo || "").trim() || "Premio principal", cantidad: total }];
  }

  const suma = lista.reduce((acc, p) => acc + p.cantidad, 0);
  if (suma < total) {
    lista.push({ titulo: "Premio principal", cantidad: total - suma });
  } else if (suma > total) {
    let restante = total;
    lista = lista
      .map((p) => {
        const cantidad = Math.min(p.cantidad, restante);
        restante -= cantidad;
        return { ...p, cantidad };
      })
      .filter((p) => p.cantidad > 0);
  }
  return lista;
};

const normalizarParticipantesManuales = (participantes) => {
  if (!Array.isArray(participantes)) return [];

  return dedupeParticipants(
    participantes
      .map((participante) => {
        const entrada = typeof participante === "string"
          ? participante
          : participante?.nombre || participante?.username || "";
        const nombre = String(entrada).trim().replace(/^@/, "").slice(0, 120);
        if (!nombre) return null;

        return {
          username: nombre,
          nombre,
          texto: "",
          likes: 0,
          fecha: null,
          avatar: null,
          plataforma: "manual"
        };
      })
      .filter(Boolean)
  );
};

const fraseExtraccion = (estado) => {
  switch (estado) {
    case "procesando":
      return "Extrayendo comentarios de la publicación…";
    case "listo":
      return "Comentarios listos";
    case "error":
      return "No se pudo extraer";
    default:
      return "Pendiente de análisis";
  }
};

/* ================================================================== */
/* Consultas de apoyo                                                  */
/* ================================================================== */

const FUENTE_COLUMNS = `
  f.id, f.sorteo_express_id, f.url, f.plataforma, f.comentarios_count, f.comentarios_totales,
  f.likes_count, f.imagen_url, f.cuenta, f.caption, f.estado_extraccion, f.error_extraccion,
  f.apify_run_id, f.apify_likes_run_id, f.limite, f.ultima_extraccion, f.created_at
`;

async function listarFuentes(sorteoId, { withParticipantes = true } = {}) {
  const { rows } = await pool.query(
    `SELECT ${FUENTE_COLUMNS},
            jsonb_array_length(f.participantes) AS participantes_count,
            ${withParticipantes ? "f.participantes" : "'[]'::jsonb AS participantes"}
       FROM sorteos_express_fuentes f
      WHERE f.sorteo_express_id = $1
      ORDER BY f.created_at ASC`,
    [sorteoId]
  );
  return rows.map((row) => mapFuente(row, { withParticipantes }));
}

async function obtenerSorteoDetalle(id, { withParticipantes = true } = {}) {
  const { rows } = await pool.query(`SELECT * FROM sorteos_express WHERE id = $1`, [id]);
  const sorteo = rows[0];
  if (!sorteo) return null;

  const fuentes = await listarFuentes(id, { withParticipantes });
  const fuenteGanadoraId = calcularGanadora(fuentes, sorteo.criterio_comparacion);

  const { rows: participaciones } = await pool.query(
    `SELECT COUNT(*)::int AS total FROM sorteos_express_participaciones WHERE sorteo_express_id = $1`,
    [id]
  );
  const participantesManuales = normalizarParticipantesManuales(
    parseJson(sorteo.participantes_manuales, [])
  );

  return {
    ...sorteo,
    premios: parseJson(sorteo.premios, []),
    participantes_manuales: participantesManuales,
    ganadores: parseJson(sorteo.ganadores, []),
    fuentes,
    fuente_ganadora_id: fuenteGanadoraId,
    lista_cerrada: participantesManuales.length > 0,
    participantes_total: fuentes.reduce((acc, f) => acc + f.participantes_count, 0) +
      participantesManuales.length,
    participaciones_web: participaciones[0]?.total || 0
  };
}

async function refetchFuente(fuenteId) {
  const { rows } = await pool.query(
    `SELECT ${FUENTE_COLUMNS},
            jsonb_array_length(f.participantes) AS participantes_count,
            f.participantes
       FROM sorteos_express_fuentes f
      WHERE f.id = $1`,
    [fuenteId]
  );
  return mapFuente(rows[0]);
}

async function marcarErrorFuente(fuenteId, message) {
  await pool.query(
    `UPDATE sorteos_express_fuentes
        SET estado_extraccion = 'error', error_extraccion = $2, ultima_extraccion = NOW()
      WHERE id = $1`,
    [fuenteId, String(message || "Error desconocido").slice(0, 900)]
  );
}

/* ================================================================== */
/* Extracción con Apify                                                */
/* ================================================================== */

async function iniciarExtraccion(fuente, limite = LIMITE_DEFAULT) {
  const limiteFinal = clamp(limite, 20, 5000, LIMITE_DEFAULT);

  if (!apifyConfigured()) {
    await pool.query(
      `UPDATE sorteos_express_fuentes
          SET estado_extraccion = 'error',
              error_extraccion = 'Falta configurar APIFY_TOKEN en el servidor. Mientras tanto puedes importar los comentarios manualmente.',
              limite = $2,
              ultima_extraccion = NOW()
        WHERE id = $1`,
      [fuente.id, limiteFinal]
    );
    return refetchFuente(fuente.id);
  }

  try {
    const commentsRun = await startRun(
      actorFor(fuente.plataforma, "comments"),
      buildCommentsInput(fuente.plataforma, fuente.url, limiteFinal)
    );

    let likesRun = null;
    try {
      likesRun = await startRun(
        actorFor(fuente.plataforma, "posts"),
        buildLikesInput(fuente.plataforma, fuente.url)
      );
    } catch (error) {
      console.warn("No se pudo iniciar la extracción de likes:", error.message);
    }

    await pool.query(
      `UPDATE sorteos_express_fuentes
          SET estado_extraccion = 'procesando',
              error_extraccion = NULL,
              apify_run_id = $2,
              apify_likes_run_id = $3,
              limite = $4,
              ultima_extraccion = NOW()
        WHERE id = $1`,
      [fuente.id, commentsRun.id, likesRun?.id || null, limiteFinal]
    );
  } catch (error) {
    console.error("Error iniciando extracción Apify:", error.message);
    await marcarErrorFuente(
      fuente.id,
      `No se pudo iniciar la extracción en Apify: ${error.response?.data?.error?.message || error.message}`
    );
  }

  return refetchFuente(fuente.id);
}

/**
 * Consulta el estado del run en Apify y, si terminó, guarda los comentarios.
 */
async function sincronizarFuente(fuente) {
  if (!fuente) return null;
  if (fuente.estado_extraccion !== "procesando") return fuente;

  if (!fuente.apify_run_id) {
    await marcarErrorFuente(fuente.id, "La extracción no tiene un run de Apify asociado.");
    return refetchFuente(fuente.id);
  }

  let commentsRun;
  try {
    commentsRun = await getRun(fuente.apify_run_id);
  } catch (error) {
    console.warn("No se pudo consultar el run de Apify:", error.message);
    return fuente;
  }

  if (["READY", "RUNNING"].includes(commentsRun.status)) {
    return fuente;
  }

  if (ESTADOS_TERMINALES_ERROR.includes(commentsRun.status)) {
    await marcarErrorFuente(
      fuente.id,
      "Apify no pudo extraer los comentarios. Verifica que la publicación sea pública y el token de Apify."
    );
    return refetchFuente(fuente.id);
  }

  if (commentsRun.status !== "SUCCEEDED") {
    return fuente;
  }

  try {
    const items = await getDatasetItems(commentsRun.datasetId, 5000);
    const normalizado = normalizeComments(items, fuente.plataforma);

    let likes = null;
    let imagen = null;
    let cuenta = null;
    let caption = null;
    let comentariosTotales = null;
    let likesPendientes = false;

    if (fuente.apify_likes_run_id) {
      try {
        const likesRun = await getRun(fuente.apify_likes_run_id);
        if (likesRun.status === "SUCCEEDED") {
          const postItems = await getDatasetItems(likesRun.datasetId, 1);
          const post = normalizePost(postItems, fuente.plataforma);
          likes = post.likes_count ?? null;
          imagen = post.imagen_url || null;
          cuenta = post.cuenta || null;
          caption = post.caption || null;
          comentariosTotales = post.comentarios_totales ?? null;
        } else if (["READY", "RUNNING"].includes(likesRun.status)) {
          const inicio = new Date(fuente.ultima_extraccion || Date.now()).getTime();
          likesPendientes = Date.now() - inicio < 3 * 60 * 1000;
        }
      } catch (error) {
        console.warn("No se pudo leer la extracción de likes:", error.message);
      }
    }

    if (!fuente.imagen_url && !imagen) {
      const og = await fetchOpenGraph(fuente.url);
      imagen = og.imagen_url || null;
      caption = caption || og.descripcion || null;
    }

    const aviso =
      normalizado.participantes.length === 0
        ? "No se encontraron comentarios públicos. Importa los comentarios manualmente o revisa que la publicación no sea privada."
        : null;

    await pool.query(
      `UPDATE sorteos_express_fuentes
          SET participantes = $2::jsonb,
              comentarios_count = $3,
              comentarios_totales = COALESCE($4, comentarios_totales),
              likes_count = COALESCE($5, likes_count),
              imagen_url = COALESCE($6, imagen_url),
              cuenta = COALESCE($7, cuenta),
              caption = COALESCE($8, caption),
              estado_extraccion = $9,
              error_extraccion = $10,
              ultima_extraccion = NOW()
        WHERE id = $1`,
      [
        fuente.id,
        JSON.stringify(normalizado.participantes),
        normalizado.participantes.length,
        comentariosTotales,
        likes,
        imagen,
        cuenta,
        caption,
        likesPendientes ? "procesando" : "listo",
        aviso
      ]
    );
  } catch (error) {
    console.error("Error procesando resultados de Apify:", error.message);
    await marcarErrorFuente(fuente.id, `Error procesando los comentarios: ${error.message}`);
  }

  return refetchFuente(fuente.id);
}

/* ================================================================== */
/* Previews (paso 1 del asistente)                                     */
/* ================================================================== */

export const previewFuentes = async (req, res) => {
  const { urls = [], limite } = req.body || {};
  const lista = Array.isArray(urls) ? urls : [urls];

  const normalizadas = [...new Set(lista.map(normalizeUrl).filter(Boolean))].slice(0, MAX_FUENTES);
  if (!normalizadas.length) {
    return res.status(400).json({
      success: false,
      error: "Pega al menos una URL válida de una publicación de Instagram o Facebook."
    });
  }

  try {
    await ensureSorteosExpressSchema();
    await limpiarPreviewsAntiguas();

    const limiteFinal = clamp(limite, 20, 5000, LIMITE_DEFAULT);
    const fuentes = [];

    for (const url of normalizadas) {
      const plataforma = detectPlatform(url);

      // Reutiliza un análisis reciente idéntico para no gastar créditos de Apify.
      const { rows: recientes } = await pool.query(
        `SELECT ${FUENTE_COLUMNS},
                jsonb_array_length(f.participantes) AS participantes_count,
                f.participantes
           FROM sorteos_express_fuentes f
          WHERE f.sorteo_express_id IS NULL
            AND f.url = $1
            AND f.limite = $2
            AND f.estado_extraccion = 'listo'
            AND f.ultima_extraccion > NOW() - INTERVAL '15 minutes'
          ORDER BY f.ultima_extraccion DESC
          LIMIT 1`,
        [url, limiteFinal]
      );

      if (recientes[0]) {
        fuentes.push(mapFuente(recientes[0]));
        continue;
      }

      const { rows } = await pool.query(
        `INSERT INTO sorteos_express_fuentes (url, plataforma, limite, estado_extraccion)
         VALUES ($1, $2, $3, 'pendiente')
         RETURNING *`,
        [url, plataforma, limiteFinal]
      );

      let fuente = mapFuente(rows[0]);
      if (plataforma === "otro") {
        await marcarErrorFuente(
          fuente.id,
          "Solo se admiten publicaciones de Instagram (instagram.com/p/… o /reel/…) o Facebook."
        );
      } else {
        fuente = await iniciarExtraccion(fuente, limiteFinal);
      }
      fuentes.push(fuente);
    }

    res.json({
      success: true,
      fuentes,
      fuente_ganadora_id: calcularGanadora(fuentes, req.body?.criterio_comparacion || "comentarios")
    });
  } catch (error) {
    console.error("Error en preview de sorteos express:", error);
    res.status(500).json({ success: false, error: "No se pudieron analizar las URLs." });
  }
};

export const consultarPreview = async (req, res) => {
  const { fuenteId } = req.params;
  try {
    const fuente = await refetchFuente(fuenteId);
    if (!fuente) return res.status(404).json({ success: false, error: "Fuente no encontrada" });
    const actualizada = await sincronizarFuente(fuente);
    res.json({ success: true, fuente: actualizada, mensaje: fraseExtraccion(actualizada.estado_extraccion) });
  } catch (error) {
    console.error("Error consultando preview:", error);
    res.status(500).json({ success: false, error: "Error al consultar la extracción." });
  }
};

export const compararPreviews = async (req, res) => {
  const { fuenteIds, criterio_comparacion = "comentarios" } = req.body || {};
  const ids = Array.isArray(fuenteIds) ? [...new Set(fuenteIds)] : [];
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (ids.length < 2 || ids.length > MAX_FUENTES || ids.some((id) => typeof id !== "string" || !uuidPattern.test(id))) {
    return res.status(400).json({
      success: false,
      error: `Envía entre 2 y ${MAX_FUENTES} IDs de publicaciones válidos en fuenteIds.`
    });
  }

  if (!["comentarios", "likes"].includes(criterio_comparacion)) {
    return res.status(400).json({
      success: false,
      error: "criterio_comparacion debe ser 'comentarios' o 'likes'."
    });
  }

  try {
    await ensureSorteosExpressSchema();

    const { rows } = await pool.query(
      `SELECT ${FUENTE_COLUMNS},
              jsonb_array_length(f.participantes) AS participantes_count,
              f.participantes
         FROM sorteos_express_fuentes f
        WHERE f.id = ANY($1::uuid[])
          AND f.sorteo_express_id IS NULL`,
      [ids]
    );

    if (rows.length !== ids.length) {
      return res.status(404).json({
        success: false,
        error: "Una o más publicaciones no existen o ya no están disponibles como preview."
      });
    }

    const fuentesPorId = new Map(rows.map((row) => [row.id, row]));
    const fuentes = await Promise.all(
      ids.map(async (id) => {
        const fuente = mapFuente(fuentesPorId.get(id));
        return (await sincronizarFuente(fuente)) || fuente;
      })
    );
    const pendientes = fuentes.some((fuente) => ["pendiente", "procesando"].includes(fuente.estado_extraccion));
    const completas = fuentes.every((fuente) => fuente.estado_extraccion === "listo");
    const finalizadasConError = !pendientes && fuentes.some((fuente) => fuente.estado_extraccion === "error");
    let participantesEnComun = null;

    if (completas) {
      const porUsuario = new Map(
        fuentes[0].participantes.map((participante) => [
          participante.username.toLowerCase(),
          { username: participante.username, nombre: participante.nombre }
        ])
      );
      for (const fuente of fuentes.slice(1)) {
        const usuarios = new Set(fuente.participantes.map((participante) => participante.username.toLowerCase()));
        for (const username of porUsuario.keys()) {
          if (!usuarios.has(username)) porUsuario.delete(username);
        }
      }
      participantesEnComun = [...porUsuario.values()];
    }

    res.json({
      success: true,
      fuentes,
      comparacion: {
        estado: completas ? "listo" : finalizadasConError ? "error" : "procesando",
        completa: completas,
        criterio_comparacion,
        fuente_ganadora_id: completas ? calcularGanadora(fuentes, criterio_comparacion) : null,
        participantes_en_comun: participantesEnComun
      }
    });
  } catch (error) {
    console.error("Error comparando previews:", error);
    res.status(500).json({ success: false, error: "No se pudieron comparar las publicaciones." });
  }
};

/* ================================================================== */
/* CRUD del sorteo express                                             */
/* ================================================================== */

export const listarSorteosExpress = async (req, res) => {
  try {
    await ensureSorteosExpressSchema();
    await activarSorteosProgramados();
    await procesarSorteosVencidos();

    const { rows } = await pool.query(`
      SELECT s.id, s.titulo, s.descripcion, s.estado, s.plataforma, s.cantidad_ganadores,
             s.premios, s.criterio_comparacion, s.modo_participacion, s.incluir_participaciones,
             s.programado_para, s.ganadores, s.created_at, s.updated_at,
             COALESCE(f.total_fuentes, 0)::int AS total_fuentes,
             COALESCE(f.participantes_total, 0)::int +
               COALESCE(jsonb_array_length(s.participantes_manuales), 0)::int AS participantes_total,
             COALESCE(jsonb_array_length(s.participantes_manuales), 0) > 0 AS lista_cerrada,
             COALESCE(f.comentarios_total, 0)::int AS comentarios_total,
             COALESCE(p.total_participaciones, 0)::int AS participaciones_web
        FROM sorteos_express s
        LEFT JOIN (
          SELECT sorteo_express_id,
                 COUNT(*) AS total_fuentes,
                 SUM(COALESCE(comentarios_count, 0)) AS comentarios_total,
                 SUM(jsonb_array_length(participantes)) AS participantes_total
            FROM sorteos_express_fuentes
           WHERE sorteo_express_id IS NOT NULL
           GROUP BY sorteo_express_id
        ) f ON f.sorteo_express_id = s.id
        LEFT JOIN (
          SELECT sorteo_express_id, COUNT(*) AS total_participaciones
            FROM sorteos_express_participaciones
           GROUP BY sorteo_express_id
        ) p ON p.sorteo_express_id = s.id
       ORDER BY s.created_at DESC
    `);

    res.json({
      success: true,
      sorteos: rows.map((row) => ({
        ...row,
        premios: parseJson(row.premios, []),
        ganadores: parseJson(row.ganadores, [])
      }))
    });
  } catch (error) {
    console.error("Error listando sorteos express:", error);
    res.status(500).json({ success: false, error: "Error al listar los sorteos express." });
  }
};

export const listarSorteosExpressPublicos = async (req, res) => {
  try {
    await ensureSorteosExpressSchema();
    await activarSorteosProgramados();
    await procesarSorteosVencidos();

    const { rows } = await pool.query(`
      SELECT s.id, s.titulo, s.descripcion, s.estado, s.cantidad_ganadores, s.premios,
             s.criterio_comparacion, s.programado_para, s.ganadores, s.created_at,
             COALESCE(f.total_fuentes, 0)::int AS total_fuentes,
             COALESCE(f.comentarios_total, 0)::int AS comentarios_total,
             COALESCE(f.participantes_total, 0)::int +
               COALESCE(jsonb_array_length(s.participantes_manuales), 0)::int AS participantes_total,
             COALESCE(jsonb_array_length(s.participantes_manuales), 0) > 0 AS lista_cerrada,
             COALESCE(p.total_participaciones, 0)::int AS participaciones_web
        FROM sorteos_express s
        LEFT JOIN (
          SELECT sorteo_express_id,
                 COUNT(*) AS total_fuentes,
                 SUM(COALESCE(comentarios_count, 0)) AS comentarios_total,
                 SUM(jsonb_array_length(participantes)) AS participantes_total
            FROM sorteos_express_fuentes
           WHERE sorteo_express_id IS NOT NULL
           GROUP BY sorteo_express_id
        ) f ON f.sorteo_express_id = s.id
        LEFT JOIN (
          SELECT sorteo_express_id, COUNT(*) AS total_participaciones
            FROM sorteos_express_participaciones
           GROUP BY sorteo_express_id
        ) p ON p.sorteo_express_id = s.id
       WHERE s.estado IN ('programado', 'activo', 'cerrado', 'finalizado')
       ORDER BY
         CASE s.estado WHEN 'activo' THEN 0 WHEN 'programado' THEN 1 WHEN 'cerrado' THEN 2 ELSE 3 END,
         COALESCE(s.programado_para, s.created_at) DESC
       LIMIT 60
    `);

    const ids = rows.map((r) => r.id);
    let fuentesPorSorteo = {};

    if (ids.length) {
      const { rows: fuentes } = await pool.query(
        `SELECT id, sorteo_express_id, url, plataforma, comentarios_count, likes_count,
                imagen_url, cuenta, caption, estado_extraccion
           FROM sorteos_express_fuentes
          WHERE sorteo_express_id = ANY($1::uuid[])
          ORDER BY created_at ASC`,
        [ids]
      );

      fuentesPorSorteo = fuentes.reduce((acc, f) => {
        acc[f.sorteo_express_id] = acc[f.sorteo_express_id] || [];
        acc[f.sorteo_express_id].push(f);
        return acc;
      }, {});
    }

    res.json({
      success: true,
      sorteos: rows.map((row) => ({
        ...row,
        premios: parseJson(row.premios, []),
        ganadores: parseJson(row.ganadores, []),
        fuentes: fuentesPorSorteo[row.id] || []
      }))
    });
  } catch (error) {
    console.error("Error listando sorteos express públicos:", error);
    res.status(500).json({ success: false, error: "Error al listar los sorteos express." });
  }
};

export const obtenerSorteoExpress = async (req, res) => {
  const { id } = req.params;
  try {
    await ensureSorteosExpressSchema();
    await activarSorteosProgramados();
    await procesarSorteosVencidos();

    const sorteo = await obtenerSorteoDetalle(id, { withParticipantes: true });
    if (!sorteo) return res.status(404).json({ success: false, error: "Sorteo no encontrado" });

    res.json({ success: true, sorteo });
  } catch (error) {
    console.error("Error obteniendo sorteo express:", error);
    res.status(500).json({ success: false, error: "Error al obtener el sorteo express." });
  }
};

export const crearSorteoExpress = async (req, res) => {
  const {
    titulo,
    descripcion = "",
    cantidad_ganadores = 1,
    premio_titulo = "",
    premios = [],
    criterio_comparacion = "comentarios",
    modo_participacion = "union",
    incluir_participaciones = false,
    programado_para = null,
    participantes_manuales = [],
    fuente_ids = [],
    urls = [],
    admin_id = null
  } = req.body || {};

  if (!String(titulo || "").trim()) {
    return res.status(400).json({ success: false, error: "El título del sorteo es obligatorio." });
  }

  const ganadoresCantidad = clamp(cantidad_ganadores, 1, 1000, 1);
  const criterio = criterio_comparacion === "likes" ? "likes" : "comentarios";
  const modo = modo_participacion === "ganadora" ? "ganadora" : "union";
  const premiosFinal = normalizarPremios(premios, ganadoresCantidad, premio_titulo);
  const participantesManuales = normalizarParticipantesManuales(participantes_manuales);
  if (participantesManuales.length && ganadoresCantidad > participantesManuales.length) {
    return res.status(400).json({
      success: false,
      error: "No puede haber más ganadores que participantes."
    });
  }

  const tieneFuentes = (Array.isArray(fuente_ids) && fuente_ids.length > 0) ||
    (Array.isArray(urls) && urls.some((url) => normalizeUrl(url)));
  if (!participantesManuales.length && !tieneFuentes) {
    return res.status(400).json({
      success: false,
      error: "Ingresa participantes o agrega al menos una publicación."
    });
  }

  let fechaProgramada = null;
  if (programado_para) {
    const fecha = new Date(programado_para);
    if (Number.isNaN(fecha.getTime())) {
      return res.status(400).json({ success: false, error: "La fecha de programación no es válida." });
    }
    if (fecha.getTime() <= Date.now()) {
      return res.status(400).json({
        success: false,
        error: "La fecha de programación no puede ser en el pasado. Debe ser posterior a la fecha y hora actual."
      });
    }
    fechaProgramada = fecha.toISOString();
  }

  const estado = fechaProgramada && new Date(fechaProgramada).getTime() > Date.now() ? "programado" : "activo";
  const expiraEn = participantesManuales.length
    ? new Date(new Date(fechaProgramada || Date.now()).getTime() + 24 * 60 * 60 * 1000).toISOString()
    : null;

  try {
    await ensureSorteosExpressSchema();

    const { rows } = await pool.query(
      `INSERT INTO sorteos_express
        (titulo, descripcion, estado, cantidad_ganadores, premios, criterio_comparacion,
         modo_participacion, incluir_participaciones, programado_para, admin_id,
         participantes_manuales, expira_en)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11::jsonb, $12)
       RETURNING *`,
      [
        String(titulo).trim().slice(0, 200),
        String(descripcion || "").trim(),
        estado,
        ganadoresCantidad,
        JSON.stringify(premiosFinal),
        criterio,
        modo,
        Boolean(incluir_participaciones),
        fechaProgramada,
        admin_id || null,
        JSON.stringify(participantesManuales),
        expiraEn
      ]
    );

    const sorteo = rows[0];

    const ids = Array.isArray(fuente_ids) ? fuente_ids.filter((v) => typeof v === "string") : [];
    if (ids.length) {
      await pool.query(
        `UPDATE sorteos_express_fuentes
            SET sorteo_express_id = $1
          WHERE id = ANY($2::uuid[])
            AND (sorteo_express_id IS NULL OR sorteo_express_id = $1)`,
        [sorteo.id, ids]
      );
    }

    const urlsNormalizadas = (Array.isArray(urls) ? urls : [urls])
      .map(normalizeUrl)
      .filter(Boolean)
      .slice(0, MAX_FUENTES);

    for (const url of urlsNormalizadas) {
      const plataforma = detectPlatform(url);
      const { rows: nuevaFuente } = await pool.query(
        `INSERT INTO sorteos_express_fuentes
          (sorteo_express_id, url, plataforma, limite, estado_extraccion)
         VALUES ($1, $2, $3, $4, 'pendiente')
         RETURNING *`,
        [sorteo.id, url, plataforma, LIMITE_DEFAULT]
      );
      if (plataforma !== "otro") {
        await iniciarExtraccion(mapFuente(nuevaFuente[0]), LIMITE_DEFAULT);
      } else {
        await marcarErrorFuente(
          nuevaFuente[0].id,
          "Solo se admiten publicaciones de Instagram (instagram.com/p/… o /reel/…) o Facebook."
        );
      }
    }

    const detalle = await obtenerSorteoDetalle(sorteo.id, { withParticipantes: true });
    res.status(201).json({ success: true, message: "Sorteo express creado correctamente.", sorteo: detalle });
  } catch (error) {
    console.error("Error creando sorteo express:", error);
    res.status(500).json({ success: false, error: "Error al crear el sorteo express." });
  }
};

export const editarSorteoExpress = async (req, res) => {
  const { id } = req.params;
  const {
    titulo,
    descripcion,
    cantidad_ganadores,
    premio_titulo,
    premios,
    criterio_comparacion,
    modo_participacion,
    incluir_participaciones,
    programado_para,
    participantes_manuales
  } = req.body || {};

  try {
    await ensureSorteosExpressSchema();

    const { rows: actuales } = await pool.query(`SELECT * FROM sorteos_express WHERE id = $1`, [id]);
    const actual = actuales[0];
    if (!actual) return res.status(404).json({ success: false, error: "Sorteo no encontrado" });
    if (actual.estado === "finalizado" || parseJson(actual.ganadores, []).length > 0) {
      return res.status(409).json({
        success: false,
        error: "La rifa ya finalizó y no se puede modificar."
      });
    }

    const ganadoresCantidad =
      cantidad_ganadores !== undefined
        ? clamp(cantidad_ganadores, 1, 1000, actual.cantidad_ganadores)
        : actual.cantidad_ganadores;

    const premiosFinal =
      premios !== undefined || premio_titulo !== undefined
        ? normalizarPremios(premios ?? actual.premios, ganadoresCantidad, premio_titulo)
        : normalizarPremios(actual.premios, ganadoresCantidad);

    let fechaProgramada = actual.programado_para;
    if (programado_para !== undefined) {
      if (programado_para === null || programado_para === "") {
        fechaProgramada = null;
      } else {
        const fecha = new Date(programado_para);
        if (Number.isNaN(fecha.getTime())) {
          return res.status(400).json({ success: false, error: "La fecha de programación no es válida." });
        }
        if (!["finalizado", "cerrado"].includes(actual.estado) && fecha.getTime() <= Date.now()) {
          return res.status(400).json({
            success: false,
            error: "La fecha de programación no puede ser en el pasado. Debe ser posterior a la fecha y hora actual."
          });
        }
        fechaProgramada = fecha.toISOString();
      }
    }

    const participantesManuales = participantes_manuales === undefined
      ? normalizarParticipantesManuales(parseJson(actual.participantes_manuales, []))
      : normalizarParticipantesManuales(participantes_manuales);
    if (participantesManuales.length && ganadoresCantidad > participantesManuales.length) {
      return res.status(400).json({
        success: false,
        error: "No puede haber más ganadores que participantes."
      });
    }
    const fechaBaseExpiracion = fechaProgramada || new Date();
    const expiraEn = participantesManuales.length
      ? (participantes_manuales !== undefined || programado_para !== undefined
        ? new Date(new Date(fechaBaseExpiracion).getTime() + 24 * 60 * 60 * 1000).toISOString()
        : actual.expira_en)
      : null;

    let estado = actual.estado;
    if (!["finalizado", "cerrado"].includes(actual.estado) && programado_para !== undefined) {
      estado = fechaProgramada && new Date(fechaProgramada).getTime() > Date.now() ? "programado" : "activo";
    }

    const { rows } = await pool.query(
      `UPDATE sorteos_express
          SET titulo = COALESCE($2, titulo),
              descripcion = COALESCE($3, descripcion),
              cantidad_ganadores = $4,
              premios = $5::jsonb,
              criterio_comparacion = COALESCE($6, criterio_comparacion),
              modo_participacion = COALESCE($7, modo_participacion),
              incluir_participaciones = COALESCE($8, incluir_participaciones),
              programado_para = $9,
              estado = $10,
              participantes_manuales = $11::jsonb,
              expira_en = $12,
              updated_at = NOW()
        WHERE id = $1
        RETURNING *`,
      [
        id,
        titulo !== undefined ? String(titulo).trim().slice(0, 200) : null,
        descripcion !== undefined ? String(descripcion).trim() : null,
        ganadoresCantidad,
        JSON.stringify(premiosFinal),
        criterio_comparacion === "likes" ? "likes" : criterio_comparacion === "comentarios" ? "comentarios" : null,
        modo_participacion === "ganadora" ? "ganadora" : modo_participacion === "union" ? "union" : null,
        incluir_participaciones === undefined ? null : Boolean(incluir_participaciones),
        fechaProgramada,
        estado,
        JSON.stringify(participantesManuales),
        expiraEn
      ]
    );

    const detalle = await obtenerSorteoDetalle(rows[0].id, { withParticipantes: true });
    res.json({ success: true, message: "Sorteo express actualizado.", sorteo: detalle });
  } catch (error) {
    console.error("Error editando sorteo express:", error);
    res.status(500).json({ success: false, error: "Error al actualizar el sorteo express." });
  }
};

export const eliminarSorteoExpress = async (req, res) => {
  const { id } = req.params;
  try {
    await ensureSorteosExpressSchema();
    const result = await pool.query(`DELETE FROM sorteos_express WHERE id = $1 RETURNING id`, [id]);
    if (!result.rowCount) {
      return res.status(404).json({ success: false, error: "Sorteo no encontrado" });
    }
    res.json({ success: true, message: "Sorteo express eliminado correctamente." });
  } catch (error) {
    console.error("Error eliminando sorteo express:", error);
    res.status(500).json({ success: false, error: "Error al eliminar el sorteo express." });
  }
};

/* ================================================================== */
/* Fuentes                                                             */
/* ================================================================== */

export const agregarFuente = async (req, res) => {
  const { id } = req.params;
  const url = normalizeUrl(req.body?.url);

  if (!url) {
    return res.status(400).json({ success: false, error: "La URL no es válida." });
  }

  try {
    await ensureSorteosExpressSchema();

    const { rows: sorteos } = await pool.query(`SELECT * FROM sorteos_express WHERE id = $1`, [id]);
    if (!sorteos[0]) return res.status(404).json({ success: false, error: "Sorteo no encontrado" });
    if (["finalizado", "cerrado"].includes(sorteos[0].estado)) {
      return res.status(400).json({ success: false, error: "El sorteo ya está cerrado." });
    }

    const { rows: existentes } = await pool.query(
      `SELECT COUNT(*)::int AS total FROM sorteos_express_fuentes WHERE sorteo_express_id = $1`,
      [id]
    );
    if ((existentes[0]?.total || 0) >= MAX_FUENTES) {
      return res.status(400).json({ success: false, error: `Máximo ${MAX_FUENTES} publicaciones por sorteo.` });
    }

    const { rows } = await pool.query(
      `INSERT INTO sorteos_express_fuentes (sorteo_express_id, url, plataforma, limite, estado_extraccion)
       VALUES ($1, $2, $3, $4, 'pendiente')
       RETURNING *`,
      [id, url, detectPlatform(url), LIMITE_DEFAULT]
    );

    const plataforma = detectPlatform(url);
    let fuente = mapFuente(rows[0]);
    if (plataforma === "otro") {
      await marcarErrorFuente(
        fuente.id,
        "Solo se admiten publicaciones de Instagram (instagram.com/p/… o /reel/…) o Facebook."
      );
      fuente = await refetchFuente(fuente.id);
    } else {
      fuente = await iniciarExtraccion(fuente, LIMITE_DEFAULT);
    }

    res.status(201).json({ success: true, fuente });
  } catch (error) {
    console.error("Error agregando fuente:", error);
    res.status(500).json({ success: false, error: "Error al agregar la publicación." });
  }
};

export const eliminarFuente = async (req, res) => {
  const { id, fuenteId } = req.params;
  try {
    await ensureSorteosExpressSchema();
    const result = await pool.query(
      `DELETE FROM sorteos_express_fuentes WHERE id = $1 AND sorteo_express_id = $2 RETURNING id`,
      [fuenteId, id]
    );
    if (!result.rowCount) {
      return res.status(404).json({ success: false, error: "Publicación no encontrada." });
    }
    res.json({ success: true, message: "Publicación eliminada del sorteo." });
  } catch (error) {
    console.error("Error eliminando fuente:", error);
    res.status(500).json({ success: false, error: "Error al eliminar la publicación." });
  }
};

export const extraerFuente = async (req, res) => {
  const { id, fuenteId } = req.params;
  try {
    await ensureSorteosExpressSchema();
    const { rows } = await pool.query(
      `SELECT * FROM sorteos_express_fuentes WHERE id = $1 AND sorteo_express_id = $2`,
      [fuenteId, id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: "Publicación no encontrada." });

    const limite = clamp(req.body?.limite, 20, 5000, rows[0].limite || LIMITE_DEFAULT);
    const fuente = await iniciarExtraccion(mapFuente(rows[0]), limite);
    res.json({ success: true, fuente, mensaje: fraseExtraccion(fuente.estado_extraccion) });
  } catch (error) {
    console.error("Error extrayendo fuente:", error);
    res.status(500).json({ success: false, error: "Error al iniciar la extracción." });
  }
};

export const consultarFuente = async (req, res) => {
  const { id, fuenteId } = req.params;
  try {
    await ensureSorteosExpressSchema();
    const { rows } = await pool.query(
      `SELECT * FROM sorteos_express_fuentes WHERE id = $1 AND sorteo_express_id = $2`,
      [fuenteId, id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: "Publicación no encontrada." });

    const actualizada = await sincronizarFuente(mapFuente(rows[0]));
    res.json({ success: true, fuente: actualizada, mensaje: fraseExtraccion(actualizada.estado_extraccion) });
  } catch (error) {
    console.error("Error consultando fuente:", error);
    res.status(500).json({ success: false, error: "Error al consultar la extracción." });
  }
};

const parseManualComments = (input) => {
  const lineas = Array.isArray(input)
    ? input
    : String(input || "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

  return lineas
    .map((linea) => {
      if (typeof linea === "object" && linea) {
        const username = String(linea.username || linea.usuario || linea.handle || "").replace(/^@/, "").trim();
        if (!username) return null;
        return {
          username,
          nombre: String(linea.nombre || linea.name || username).trim(),
          texto: String(linea.texto || linea.comentario || linea.text || "").slice(0, 600),
          likes: toInt(linea.likes, 0) || 0,
          fecha: linea.fecha || null,
          avatar: linea.avatar || null
        };
      }

      const partes = String(linea)
        .split(/[;,\t]/)
        .map((p) => p.trim());
      const username = String(partes[0] || "").replace(/^@/, "").trim();
      if (!username) return null;
      return {
        username,
        nombre: partes[1] || username,
        texto: partes[2] || "",
        likes: toInt(partes[3], 0) || 0,
        fecha: null,
        avatar: null
      };
    })
    .filter(Boolean);
};

async function aplicarCambiosManuales(fuente, body) {
  const { likes_count, comentarios_manuales } = body || {};

  let participantes = parseJson(fuente.participantes, []);
  let likes = fuente.likes_count;

  if (likes_count !== undefined) {
    likes = likes_count === null || likes_count === "" ? null : Math.max(0, toInt(likes_count, 0) || 0);
  }

  if (comentarios_manuales !== undefined) {
    const nuevos = parseManualComments(comentarios_manuales);
    participantes = dedupeParticipants(
      nuevos.map((p) => ({ ...p, plataforma: fuente.plataforma }))
    );
  }

  await pool.query(
    `UPDATE sorteos_express_fuentes
        SET likes_count = $2,
            participantes = $3::jsonb,
            comentarios_count = $4,
            estado_extraccion = 'listo',
            error_extraccion = NULL,
            ultima_extraccion = NOW()
      WHERE id = $1`,
    [fuente.id, likes, JSON.stringify(participantes), participantes.length]
  );

  return refetchFuente(fuente.id);
}

export const actualizarFuente = async (req, res) => {
  const { id, fuenteId } = req.params;

  try {
    await ensureSorteosExpressSchema();

    const { rows } = await pool.query(
      `SELECT * FROM sorteos_express_fuentes WHERE id = $1 AND sorteo_express_id = $2`,
      [fuenteId, id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: "Publicación no encontrada." });

    const actualizada = await aplicarCambiosManuales(rows[0], req.body || {});
    res.json({ success: true, message: "Publicación actualizada.", fuente: actualizada });
  } catch (error) {
    console.error("Error actualizando fuente:", error);
    res.status(500).json({ success: false, error: "Error al actualizar la publicación." });
  }
};

/** Igual que actualizarFuente, pero para previews aún no asociadas a un sorteo. */
export const actualizarPreview = async (req, res) => {
  const { fuenteId } = req.params;

  try {
    await ensureSorteosExpressSchema();

    const { rows } = await pool.query(
      `SELECT * FROM sorteos_express_fuentes WHERE id = $1 AND sorteo_express_id IS NULL`,
      [fuenteId]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: "Publicación no encontrada." });

    const actualizada = await aplicarCambiosManuales(rows[0], req.body || {});
    res.json({ success: true, message: "Publicación actualizada.", fuente: actualizada });
  } catch (error) {
    console.error("Error actualizando preview:", error);
    res.status(500).json({ success: false, error: "Error al actualizar la publicación." });
  }
};

/** Obtiene likes + metadatos del post de forma puntual (run sincrónico, rápido). */
async function aplicarLikesApify(fuente) {
  if (!apifyConfigured()) {
    const error = new Error(
      "Falta configurar APIFY_TOKEN en el servidor para obtener los likes automáticamente."
    );
    error.statusCode = 400;
    throw error;
  }

  const items = await runActorSync(
    actorFor(fuente.plataforma, "posts"),
    buildLikesInput(fuente.plataforma, fuente.url),
    { limit: 1, timeout: 120 }
  );
  const post = normalizePost(items, fuente.plataforma);

  if (post.likes_count === null) {
    const error = new Error("Apify no devolvió el número de likes. Puedes escribirlo manualmente.");
    error.statusCode = 422;
    throw error;
  }

  await pool.query(
    `UPDATE sorteos_express_fuentes
        SET likes_count = $2,
            comentarios_totales = COALESCE($3, comentarios_totales),
            imagen_url = COALESCE($4, imagen_url),
            cuenta = COALESCE($5, cuenta),
            caption = COALESCE($6, caption)
      WHERE id = $1`,
    [
      fuente.id,
      post.likes_count,
      post.comentarios_totales,
      post.imagen_url,
      post.cuenta,
      post.caption
    ]
  );

  return refetchFuente(fuente.id);
}

export const obtenerLikesFuente = async (req, res) => {
  const { id, fuenteId } = req.params;

  try {
    await ensureSorteosExpressSchema();

    const { rows } = await pool.query(
      `SELECT * FROM sorteos_express_fuentes WHERE id = $1 AND sorteo_express_id = $2`,
      [fuenteId, id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: "Publicación no encontrada." });

    const actualizada = await aplicarLikesApify(mapFuente(rows[0]));
    res.json({ success: true, message: "Likes actualizados.", fuente: actualizada });
  } catch (error) {
    console.error("Error obteniendo likes:", error);
    res.status(error.statusCode || 500).json({
      success: false,
      error: `No se pudieron obtener los likes: ${error.response?.data?.error?.message || error.message}`
    });
  }
};

/** Igual que obtenerLikesFuente, pero para previews aún no asociadas a un sorteo. */
export const obtenerLikesPreview = async (req, res) => {
  const { fuenteId } = req.params;

  try {
    await ensureSorteosExpressSchema();

    const { rows } = await pool.query(
      `SELECT * FROM sorteos_express_fuentes WHERE id = $1 AND sorteo_express_id IS NULL`,
      [fuenteId]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: "Publicación no encontrada." });

    const actualizada = await aplicarLikesApify(mapFuente(rows[0]));
    res.json({ success: true, message: "Likes actualizados.", fuente: actualizada });
  } catch (error) {
    console.error("Error obteniendo likes de preview:", error);
    res.status(error.statusCode || 500).json({
      success: false,
      error: `No se pudieron obtener los likes: ${error.response?.data?.error?.message || error.message}`
    });
  }
};

/* ================================================================== */
/* Ganadores                                                           */
/* ================================================================== */

const hashSeed = (seed, username) =>
  crypto.createHash("sha256").update(`${seed}|${String(username).toLowerCase()}`).digest("hex");

export const sortearGanadoresInterno = async (id, { seed = null, forzar = false } = {}) => {
  const sorteo = await obtenerSorteoDetalle(id, { withParticipantes: true });
  if (!sorteo) return { error: "Sorteo no encontrado." };

  if (sorteo.estado === "finalizado" && sorteo.ganadores?.length > 0) {
    return { ganadores: sorteo.ganadores, seed: sorteo.seed, yaFinalizado: true, sorteo };
  }

  if (!forzar && sorteo.programado_para && new Date(sorteo.programado_para).getTime() > Date.now()) {
    return { error: "El sorteo aún no llega a su fecha programada. Puedes forzar la selección si lo necesitas." };
  }

  const participantesManuales = sorteo.participantes_manuales || [];
  const fuentesValidas = (sorteo.fuentes || []).filter(
    (f) => f.plataforma !== "otro" && Array.isArray(f.participantes) && f.participantes.length > 0
  );

  if (!fuentesValidas.length && !participantesManuales.length) {
    return { error: "No hay participantes para realizar el sorteo." };
  }

  let poolParticipantes = participantesManuales.map((participante) => ({
    ...participante,
    fuente_id: null,
    fuente_url: "Lista manual"
  }));

  if (fuentesValidas.length && sorteo.modo_participacion === "ganadora") {
    const ganadoraId = calcularGanadora(fuentesValidas, sorteo.criterio_comparacion);
    const ganadora = fuentesValidas.find((f) => f.id === ganadoraId) || fuentesValidas[0];
    poolParticipantes = ganadora.participantes.map((p) => ({
      ...p,
      fuente_id: ganadora.id,
      fuente_url: ganadora.url
    }));
  } else {
    for (const fuente of fuentesValidas) {
      for (const participante of fuente.participantes) {
        poolParticipantes.push({ ...participante, fuente_id: fuente.id, fuente_url: fuente.url });
      }
    }
  }

  if (sorteo.incluir_participaciones && !sorteo.lista_cerrada) {
    const { rows: web } = await pool.query(
      `SELECT username, nombre, correo FROM sorteos_express_participaciones WHERE sorteo_express_id = $1`,
      [id]
    );
    for (const p of web) {
      poolParticipantes.push({
        username: p.username,
        nombre: p.nombre || p.username,
        texto: `Registro web${p.correo ? ` · ${p.correo}` : ""}`,
        likes: 0,
        fecha: null,
        avatar: null,
        fuente_id: null,
        fuente_url: "Registro web"
      });
    }
  }

  poolParticipantes = dedupeParticipants(poolParticipantes);

  if (poolParticipantes.length < sorteo.cantidad_ganadores) {
    return { error: `Solo hay ${poolParticipantes.length} participantes y necesitas ${sorteo.cantidad_ganadores} ganadores.` };
  }

  const semilla = String(seed || crypto.randomBytes(12).toString("hex")).toUpperCase();
  const ordenados = poolParticipantes
    .map((p) => ({ participante: p, hash: hashSeed(semilla, p.username) }))
    .sort((a, b) => a.hash.localeCompare(b.hash))
    .map((x) => x.participante);

  const seleccionados = ordenados.slice(0, sorteo.cantidad_ganadores);
  const premios = normalizarPremios(sorteo.premios, sorteo.cantidad_ganadores);
  const ganadores = [];

  let indice = 0;
  for (const premio of premios) {
    for (let i = 0; i < premio.cantidad && indice < seleccionados.length; i += 1) {
      const p = seleccionados[indice];
      ganadores.push({
        posicion: indice + 1,
        premio: premio.titulo,
        username: p.username,
        nombre: p.nombre || p.username,
        comentario: p.texto || "",
        avatar: p.avatar || null,
        fuente_id: p.fuente_id || null,
        fuente_url: p.fuente_url || null,
        hash: hashSeed(semilla, p.username).slice(0, 16)
      });
      indice += 1;
    }
  }

  while (ganadores.length < sorteo.cantidad_ganadores) {
    const p = seleccionados[ganadores.length];
    ganadores.push({
      posicion: ganadores.length + 1,
      premio: "Premio principal",
      username: p.username,
      nombre: p.nombre || p.username,
      comentario: p.texto || "",
      avatar: p.avatar || null,
      fuente_id: p.fuente_id || null,
      fuente_url: p.fuente_url || null,
      hash: hashSeed(semilla, p.username).slice(0, 16)
    });
  }

  const actualizacion = await pool.query(
    `UPDATE sorteos_express
        SET ganadores = $2::jsonb, seed = $3, estado = 'finalizado', updated_at = NOW()
      WHERE id = $1
        AND (ganadores IS NULL OR ganadores = '[]'::jsonb OR jsonb_array_length(ganadores) = 0)`,
    [id, JSON.stringify(ganadores), semilla]
  );

  if (!actualizacion.rowCount) {
    const sorteoActualizado = await obtenerSorteoDetalle(id, { withParticipantes: false });
    if (!sorteoActualizado) return { error: "Sorteo no encontrado." };
    return {
      ganadores: sorteoActualizado.ganadores,
      seed: sorteoActualizado.seed,
      yaFinalizado: true,
      sorteo: sorteoActualizado
    };
  }

  return { ganadores, seed: semilla, poolParticipantes, fuentesValidas, sorteo };
};

export const procesarSorteosVencidos = async () => {
  const fallidos = [];
  let procesados = 0;

  try {
    const { rows } = await pool.query(`
      SELECT id FROM sorteos_express
       WHERE programado_para IS NOT NULL
         AND programado_para <= NOW()
         AND (ganadores IS NULL OR ganadores = '[]'::jsonb OR jsonb_array_length(ganadores) = 0)
         AND estado != 'finalizado'
    `);

    for (const r of rows) {
      try {
        const resultado = await sortearGanadoresInterno(r.id);
        if (resultado.error) {
          fallidos.push({ id: r.id, error: resultado.error });
          console.error(`No se pudo sortear automáticamente el sorteo ${r.id}:`, resultado.error);
        } else {
          procesados += 1;
        }
      } catch (e) {
        const mensaje = e instanceof Error ? e.message : String(e);
        fallidos.push({ id: r.id, error: mensaje });
        console.error(`Error sorteando ganadores automáticos para sorteo ${r.id}:`, e);
      }
    }
  } catch (err) {
    console.error("Error en procesarSorteosVencidos:", err);
    throw err;
  }

  return { procesados, fallidos };
};

export const obtenerGanadores = async (req, res) => {
  const { id } = req.params;
  const { seed, forzar = false } = req.body || {};

  try {
    await ensureSorteosExpressSchema();
    await activarSorteosProgramados();
    await procesarSorteosVencidos();

    const resultado = await sortearGanadoresInterno(id, { seed, forzar });
    if (resultado.error) {
      return res.status(400).json({ success: false, error: resultado.error });
    }

    res.json({
      success: true,
      message: "Ganadores elegidos correctamente.",
      seed: resultado.seed,
      participantes_totales: resultado.poolParticipantes?.length || 0,
      fuente_ganadora_id: calcularGanadora(resultado.fuentesValidas, resultado.sorteo?.criterio_comparacion),
      ganadores: resultado.ganadores,
      sorteo: await obtenerSorteoDetalle(id, { withParticipantes: false })
    });
  } catch (error) {
    console.error("Error eligiendo ganadores express:", error);
    res.status(500).json({ success: false, error: "Error al elegir los ganadores." });
  }
};

export const reiniciarGanadores = async (req, res) => {
  const { id } = req.params;
  try {
    await ensureSorteosExpressSchema();

    const { rows } = await pool.query(`SELECT * FROM sorteos_express WHERE id = $1`, [id]);
    if (!rows[0]) return res.status(404).json({ success: false, error: "Sorteo no encontrado." });
    if (rows[0].estado === "finalizado" || parseJson(rows[0].ganadores, []).length > 0) {
      return res.status(409).json({
        success: false,
        error: "La rifa ya finalizó y sus ganadores no se pueden reiniciar."
      });
    }

    const estado =
      rows[0].programado_para && new Date(rows[0].programado_para).getTime() > Date.now()
        ? "programado"
        : "activo";

    await pool.query(
      `UPDATE sorteos_express
          SET ganadores = '[]'::jsonb, seed = NULL, estado = $2, updated_at = NOW()
        WHERE id = $1`,
      [id, estado]
    );

    res.json({
      success: true,
      message: "Sorteo reiniciado. Ya puedes volver a elegir ganadores.",
      sorteo: await obtenerSorteoDetalle(id, { withParticipantes: false })
    });
  } catch (error) {
    console.error("Error reiniciando ganadores:", error);
    res.status(500).json({ success: false, error: "Error al reiniciar el sorteo." });
  }
};

/* ================================================================== */
/* Participación pública                                               */
/* ================================================================== */

export const participarSorteoExpress = async (req, res) => {
  const { id } = req.params;
  const { username, nombre = "", correo = "" } = req.body || {};
  const usuario = String(username || "").replace(/^@/, "").trim();

  if (!/^[A-Za-z0-9._-]{2,80}$/.test(usuario)) {
    return res.status(400).json({
      success: false,
      error: "Escribe un usuario válido (letras, números, puntos o guiones)."
    });
  }

  try {
    await ensureSorteosExpressSchema();

    const { rows } = await pool.query(
      `SELECT id, estado, programado_para,
              COALESCE(jsonb_array_length(participantes_manuales), 0) AS participantes_manuales_total
         FROM sorteos_express WHERE id = $1`,
      [id]
    );
    const sorteo = rows[0];
    if (!sorteo) return res.status(404).json({ success: false, error: "Sorteo no encontrado." });
    if (Number(sorteo.participantes_manuales_total) > 0) {
      return res.status(400).json({
        success: false,
        error: "Este sorteo tiene una lista de participantes cerrada."
      });
    }
    if (["cerrado", "finalizado"].includes(sorteo.estado)) {
      return res.status(400).json({ success: false, error: "Este sorteo ya está cerrado." });
    }

    await pool.query(
      `INSERT INTO sorteos_express_participaciones (sorteo_express_id, username, nombre, correo)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (sorteo_express_id, username) DO UPDATE
         SET nombre = COALESCE(EXCLUDED.nombre, sorteos_express_participaciones.nombre),
             correo = COALESCE(EXCLUDED.correo, sorteos_express_participaciones.correo)`,
      [id, usuario, String(nombre || "").trim().slice(0, 150), String(correo || "").trim().slice(0, 200)]
    );

    res.status(201).json({
      success: true,
      message: `¡Listo, @${usuario}! Recuerda comentar en la publicación para que tu participación cuente.`
    });
  } catch (error) {
    console.error("Error registrando participación:", error);
    res.status(500).json({ success: false, error: "Error al registrar tu participación." });
  }
};
