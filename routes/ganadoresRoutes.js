import express from "express";
import { asignarGanadores, obtenerGanadores } from "../controllers/ganadoresController.js";

const router = express.Router();

router.post("/asignar/:rifa_id", asignarGanadores);  // asignar ganadores y premios automáticamente
router.get("/:rifa_id", obtenerGanadores);           // ver ganadores de una rifa

export default router;
