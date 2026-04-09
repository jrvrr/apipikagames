import { Router } from "express";
import { crearOrdenPaypal, capturarPagoPaypal } from "../controllers/paypalController.js";
import { paypalWebhook } from "../controllers/paypalWebhookController.js";

const router = Router();

router.post("/crear-orden", crearOrdenPaypal);
router.post("/capturar", capturarPagoPaypal);
router.post("/webhook", paypalWebhook);

export default router;
