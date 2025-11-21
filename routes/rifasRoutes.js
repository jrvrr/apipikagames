import express from "express";
import {
  crearRifa,
  listarRifas,
  rifasConPremios,
  cerrarRifa,
  sortearRifa,
  editarRifa,
  obtenerRifaPorId,
  elegirGanadores
} from "../controllers/rifasController.js";

const router = express.Router();

router.post("/", crearRifa);
router.get("/", listarRifas);
router.get("/con-premios", rifasConPremios);
router.get("/:id", obtenerRifaPorId);
router.put("/:id/cerrar", cerrarRifa);
router.post("/:id/sortear", sortearRifa);
router.post("/:id/elegir-ganadores", elegirGanadores);
router.put("/:id", editarRifa); 

export default router;
