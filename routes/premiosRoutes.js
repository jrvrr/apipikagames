// routes/premiosRoutes.js
import express from "express";
import {
  crearPremioController,
  obtenerPremios,
  obtenerPremiosPorRifa,
  actualizarPremio,
  eliminarPremio
} from "../controllers/premiosController.js";

const router = express.Router();

router.post("/", crearPremioController);

router.get("/", obtenerPremios);

router.get("/rifa/:rifa_id", obtenerPremiosPorRifa);

router.put("/:id", actualizarPremio);

router.delete("/:id", eliminarPremio);
 
export default router;
