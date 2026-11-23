import express from "express";
import {
  actualizarFuente,
  actualizarPreview,
  agregarFuente,
  compararPreviews,
  consultarFuente,
  consultarPreview,
  crearSorteoExpress,
  editarSorteoExpress,
  eliminarFuente,
  eliminarSorteoExpress,
  extraerFuente,
  listarSorteosExpress,
  listarSorteosExpressPublicos,
  obtenerGanadores,
  obtenerLikesFuente,
  obtenerLikesPreview,
  obtenerSorteoExpress,
  participarSorteoExpress,
  previewFuentes,
  reiniciarGanadores
} from "../controllers/sorteosExpressController.js";

const router = express.Router();

/* Público */
router.get("/publicos", listarSorteosExpressPublicos);
router.post("/:id/participar", participarSorteoExpress);

/* Previews del asistente (sin crear el sorteo todavía) */
router.post("/preview", previewFuentes);
router.post("/preview/comparar", compararPreviews);
router.get("/preview/:fuenteId", consultarPreview);
router.put("/preview/:fuenteId", actualizarPreview);
router.post("/preview/:fuenteId/likes", obtenerLikesPreview);

/* CRUD */
router.get("/", listarSorteosExpress);
router.post("/", crearSorteoExpress);
router.get("/:id", obtenerSorteoExpress);
router.put("/:id", editarSorteoExpress);
router.delete("/:id", eliminarSorteoExpress);

/* Fuentes / publicaciones */
router.post("/:id/fuentes", agregarFuente);
router.delete("/:id/fuentes/:fuenteId", eliminarFuente);
router.put("/:id/fuentes/:fuenteId", actualizarFuente);
router.post("/:id/fuentes/:fuenteId/extraer", extraerFuente);
router.post("/:id/fuentes/:fuenteId/likes", obtenerLikesFuente);
router.get("/:id/fuentes/:fuenteId/estado", consultarFuente);

/* Ganadores */
router.post("/:id/ganadores", obtenerGanadores);
router.delete("/:id/ganadores", reiniciarGanadores);

export default router;
