import { completarPago, fallarPago, getPagoByOrderId } from "../models/pagosModel.js";
import { venderBoletos, liberarBoletos } from "../models/boletosModel.js";
import { verifyWebhookSignature } from "../services/paypalService.js";

export const paypalWebhook = async (req, res) => {
  try {
    // 1. Verify Signature
    const isVerified = await verifyWebhookSignature(req);
    if (!isVerified) {
      console.error("Webhook signature verification failed");
      return res.status(400).send("Invalid signature");
    }

    const event = req.body;
    const eventType = event.event_type;
    const resource = event.resource;
    const orderId = resource?.id || resource?.supplementary_data?.related_ids?.order_id;

    if (!orderId) {
      // Some events might not have orderId directly, or different structure.
      // For CAPTURE.COMPLETED, resource.supplementary_data.related_ids.order_id exists usually, 
      // but sometimes resource.id IS the capture ID, not order ID.
      // We need the PayPal Order ID we stored. 
      // If payment_capture_completed, resource.supplementary_data.related_ids.order_id is reliable.
      return res.sendStatus(200); // Ignore if no order ID can be found
    }

    console.log(`Webhook received: ${eventType} for Order ${orderId}`);

    // ✔️ PAYMENT.CAPTURE.COMPLETED - Real Money Received
    if (eventType === "PAYMENT.CAPTURE.COMPLETED") {
      // Idempotency: Check if already completed
      const pago = await getPagoByOrderId(orderId);
      if (pago && pago.estado === 'COMPLETED') {
        console.log("Order already completed, skipping");
        return res.sendStatus(200);
      }

      await completarPago(orderId);
      await venderBoletos(orderId);
    }

    // ❌ Payment Failed/Denied
    if (eventType === "PAYMENT.CAPTURE.DENIED" || eventType === "CHECKOUT.ORDER.VOIDED") {
      await fallarPago(orderId);
      await liberarBoletos(orderId);
    }

    // Log approval but don't act (wait for capture)
    if (eventType === "CHECKOUT.ORDER.APPROVED") {
      console.log("Order approved, waiting for capture...");
    }

    res.sendStatus(200);

  } catch (error) {
    console.error("Webhook error:", error);
    res.sendStatus(500);
  }
};
