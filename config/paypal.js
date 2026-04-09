import dotenv from "dotenv";

dotenv.config();

export const PAYPAL_CONFIG = {
  baseUrl: process.env.PAYPAL_BASE_URL,
  clientId: process.env.PAYPAL_CLIENT_ID,
  clientSecret: process.env.PAYPAL_CLIENT_SECRET,
  webhookId: process.env.PAYPAL_WEBHOOK_ID
};
