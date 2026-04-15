import axios from "axios";
import { PAYPAL_CONFIG } from "../config/paypal.js";

console.log("PayPal config:", {
  env: PAYPAL_CONFIG.env,
  baseUrl: PAYPAL_CONFIG.baseUrl,
  clientId: PAYPAL_CONFIG.clientId ? "[SET]" : "[MISSING]",
  webhookId: PAYPAL_CONFIG.webhookId ? "[SET]" : "[MISSING]"
});

export const getPayPalToken = async () => {
  try {
    const response = await axios.post(
      `${PAYPAL_CONFIG.baseUrl}/v1/oauth2/token`,
      "grant_type=client_credentials",
      {
        auth: {
          username: PAYPAL_CONFIG.clientId,
          password: PAYPAL_CONFIG.clientSecret
        },
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        }
      }
    );
    return response.data.access_token;
  } catch (error) {
    console.error("Error obteniendo token PayPal:", error.response?.data || error.message);
    throw error;
  }
};

export const crearOrden = async (monto) => {
  try {
    console.log("Creando orden PayPal con monto:", monto, "tipo:", typeof monto);
    const token = await getPayPalToken();

    const response = await axios.post(
      `${PAYPAL_CONFIG.baseUrl}/v2/checkout/orders`,
      {
        intent: "CAPTURE",
        purchase_units: [{
          amount: {
            currency_code: "MXN",
            value: String(monto)
          }
        }]
      },
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    console.log("Orden PayPal creada exitosamente:", response.data.id);
    return response.data;
  } catch (error) {
    console.error("Error creando orden PayPal:", {
      status: error.response?.status,
      data: error.response?.data,
      message: error.message
    });
    throw error;
  }
};

export const capturarOrden = async (orderID) => {
  try {
    const token = await getPayPalToken();

    const response = await axios.post(
      `${PAYPAL_CONFIG.baseUrl}/v2/checkout/orders/${orderID}/capture`,
      {},
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    return response.data;
  } catch (error) {
    console.error("Error capturando orden PayPal:", error.response?.data || error.message);
    throw error;
  }
};

export const verifyWebhookSignature = async (req) => {
  const token = await getPayPalToken();

  const transmissionId = req.headers["paypal-transmission-id"];
  const transmissionTime = req.headers["paypal-transmission-time"];
  const certUrl = req.headers["paypal-cert-url"];
  const authAlgo = req.headers["paypal-auth-algo"];
  const transmissionSig = req.headers["paypal-transmission-sig"];
  const webhookId = PAYPAL_CONFIG.webhookId;

  const eventBody = req.body;

  if (!transmissionId || !transmissionTime || !certUrl || !authAlgo || !transmissionSig || !webhookId) {
    return false;
  }

  try {
    const response = await axios.post(
      `${PAYPAL_CONFIG.baseUrl}/v1/notifications/verify-webhook-signature`,
      {
        auth_algo: authAlgo,
        cert_url: certUrl,
        transmission_id: transmissionId,
        transmission_sig: transmissionSig,
        transmission_time: transmissionTime,
        webhook_id: webhookId,
        webhook_event: eventBody
      },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        }
      }
    );

    return response.data.verification_status === "SUCCESS";
  } catch (error) {
    console.error("Error verifying webhook signature:", error.response?.data || error.message);
    return false;
  }
};
