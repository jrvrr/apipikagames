import express from "express";
import { obtenerBoletos, comprar, apartar, generarAzar } from "../controllers/boletosController.js";

const router = express.Router();

router.get("/:rifa_id", obtenerBoletos);
router.post("/:rifa_id/comprar", comprar); 
router.post("/:rifa_id/apartar", apartar); 

export default router;

router.post('/:rifa_id/azar', generarAzar);
