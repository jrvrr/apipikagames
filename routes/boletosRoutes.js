import express from "express";
import { obtenerBoletos, comprar } from "../controllers/boletosController.js";

const router = express.Router();

router.get("/:rifa_id", obtenerBoletos);
router.post("/:rifa_id/comprar", comprar); 

export default router;
