import { Router } from "express";
import { crearOrdenPaypal, capturarPagoPaypal, testPayPalConnection } from "../controllers/paypalController.js";
import { paypalWebhook } from "../controllers/paypalWebhookController.js";

const router = Router();

router.get("/test", testPayPalConnection);
router.post("/crear-orden", crearOrdenPaypal);
router.post("/capturar", capturarPagoPaypal);
router.post("/webhook", paypalWebhook);

export default router;
