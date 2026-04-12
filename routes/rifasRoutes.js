import express from "express";
import {
  crearRifa,
  listarRifas,
  rifasConPremios,
  cerrarRifa,
  editarRifa,
  obtenerRifaPorId,
  elegirGanadores,
  cambiarEstadoRifa,
  eliminarRifa,
  confirmarPagoManual,
  eliminarParticipante,
  listarParticipantesPendientes
} from "../controllers/rifasController.js";

const router = express.Router();

router.post("/", crearRifa);
router.get("/", listarRifas);
router.get("/con-premios", rifasConPremios);
router.get("/participantes/pendientes", listarParticipantesPendientes);
router.get("/:id", obtenerRifaPorId);
router.put("/:id/cerrar", cerrarRifa);
router.post("/:id/elegir-ganadores", elegirGanadores);
router.put("/:id/estado", cambiarEstadoRifa);
router.put("/:id", editarRifa);
router.delete("/:id", eliminarRifa);

// Gestión de participantes/compras manuales
router.put("/:id/participantes/:numero/confirmar", confirmarPagoManual);
router.delete("/:id/participantes/:numero", eliminarParticipante);

export default router;
