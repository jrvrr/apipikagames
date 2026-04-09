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
  eliminarRifa
} from "../controllers/rifasController.js";

const router = express.Router();

router.post("/", crearRifa);
router.get("/", listarRifas);
router.get("/con-premios", rifasConPremios);
router.get("/:id", obtenerRifaPorId);
router.put("/:id/cerrar", cerrarRifa);
router.post("/:id/elegir-ganadores", elegirGanadores);
router.put("/:id/estado", cambiarEstadoRifa);
router.put("/:id", editarRifa);
router.delete("/:id", eliminarRifa);

export default router;
