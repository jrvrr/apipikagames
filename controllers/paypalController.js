import { crearOrden, capturarOrden, getPayPalToken } from "../services/paypalService.js";
import { crearPago, completarPago, fallarPago } from "../models/pagosModel.js";
import { reservarBoletos, venderBoletos, liberarBoletos } from "../models/boletosModel.js";
import pool from "../config/db.js";

export const testPayPalConnection = async (req, res) => {
  try {
    await getPayPalToken();
    res.json({
      success: true,
      message: "Token PayPal obtenido correctamente",
      env: process.env.PAYPAL_ENV || "production",
      baseUrl: process.env.PAYPAL_BASE_URL || "https://api-m.paypal.com"
    });
  } catch (error) {
    console.error("Error en testPayPalConnection:", error.response?.data || error.message || error);
    res.status(500).json({
      success: false,
      error: "No se pudo obtener token PayPal",
      details: error.response?.data || error.message || "Error desconocido"
    });
  }
};

export const crearOrdenPaypal = async (req, res) => {
  try {
    const { rifa_id, numero, monto, usuario_id } = req.body;
    console.log("=== CREAR ORDEN PAYPAL ===");
    console.log("Payload recibido:", req.body);

    if (!rifa_id || !numero || !monto || !usuario_id) {
      console.error("Faltan datos en el payload.");
      return res.status(400).json({ error: "Datos incompletos" });
    }

    console.log("Buscando boleto con:", { rifa_id, numero });
    const { rows } = await pool.query(
      `SELECT id, estado, user_id FROM boletos WHERE rifa_id = $1 AND numero = $2 FOR UPDATE`,
      [rifa_id, numero]
    );

    console.log("Resultado de búsqueda plana:", rows);

    const matchRows = rows.filter(r => r.user_id === null && (r.estado === 'LIBRE' || r.estado === null));
    console.log("Coinciden con criterios de disponibilidad?", matchRows);

    if (matchRows.length === 0) {
      return res.status(400).json({ error: "Boleto no disponible" });
    }

    const boletoId = matchRows[0].id;
    console.log("Paso 1: Boleto encontrado, ID:", boletoId);

    console.log("Paso 2: Creando orden PayPal con monto:", monto);
    const orden = await crearOrden(monto);
    console.log("Paso 2 completado: Orden creada, ID:", orden.id);

    console.log("Paso 3: Registrando pago en BD con rifa_id:", rifa_id);
    const pagoId = await crearPago({
      paypalOrderId: orden.id,
      rifa_id,
      monto
    });
    console.log("Paso 3 completado: Pago registrado, ID:", pagoId);

    console.log("Paso 4: Reservando boleto");
    await reservarBoletos(pagoId, [boletoId]);
    console.log("Paso 4 completado: Boleto reservado");

    res.json({
      orderId: orden.id,
      approveUrl: orden.links.find(l => l.rel === "approve")?.href
    });

  } catch (error) {
    console.error("✗ Error en crearOrdenPaypal:", {
      message: error.message,
      response: error.response?.data,
      stack: error.stack,
      code: error.code
    });
    res.status(500).json({ 
      error: "Error al crear orden PayPal",
      details: error.response?.data?.message || error.message,
      type: error.code || "UNKNOWN"
    });
  }
};

export const capturarPagoPaypal = async (req, res) => {
  const { orderID, usuario_id, rifa_id, numero } = req.body;

  if (!orderID || !usuario_id || !rifa_id || !numero) {
    return res.status(400).json({ error: "Datos incompletos requeridos" });
  }

  try {
    const pagoPaypal = await capturarOrden(orderID);

    if (pagoPaypal.status !== "COMPLETED") {
      await fallarPago(orderID);
      await liberarBoletos(orderID);
      return res.status(400).json({ error: "Pago no completado" });
    }

    await completarPago(orderID);
    await venderBoletos(orderID);

    // Asignar el boleto al usuario y crear la compra
    const { rows } = await pool.query(
      `UPDATE boletos SET user_id = $1 WHERE rifa_id = $2 AND numero = $3 AND pago_id = (SELECT id FROM pagos WHERE paypal_order_id = $4) RETURNING id`,
      [usuario_id, rifa_id, numero, orderID]
    );

    if (rows.length > 0) {
      const boletoId = rows[0].id;
      await pool.query(
        `INSERT INTO compras (user_id, rifa_id, boleto_id, fecha_compra) VALUES ($1, $2, $3, NOW())`,
        [usuario_id, rifa_id, boletoId]
      );
    }

    res.json({ success: true, details: pagoPaypal });

  } catch (error) {
    console.error("Error en capturarPagoPaypal:", error.response?.data || error.message || error);
    res.status(500).json({ error: "Error al capturar pago PayPal" });
  }
};

