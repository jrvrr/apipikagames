import express from "express";
import {
  crearRifa,
  listarRifas,
  rifasConPremios,
  cerrarRifa,
  sortearRifa,
  elegirGanadores
} from "../controllers/rifasController.js";

const router = express.Router();

router.post("/", crearRifa);
router.get("/", listarRifas);
router.get("/con-premios", rifasConPremios);
router.put("/:id/cerrar", cerrarRifa);
router.post("/:id/sortear", sortearRifa);
router.post("/:id/elegir-ganadores", elegirGanadores);

export default router;
