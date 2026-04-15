import pool from "../config/db.js";

export const crearPago = async ({ paypalOrderId, rifa_id, monto }) => {
  const query = `
    INSERT INTO pagos (paypal_order_id, rifa_id, monto, estado)
    VALUES ($1, $2, $3, 'PENDING')
    RETURNING id
  `;

  const { rows } = await pool.query(query, [
    paypalOrderId,
    rifa_id,
    monto
  ]);

  return rows[0].id;
};

export const completarPago = async (paypalOrderId) => {
  await pool.query(`
    UPDATE pagos
    SET estado = 'COMPLETED'
    WHERE paypal_order_id = $1
  `, [paypalOrderId]);
};

export const fallarPago = async (paypalOrderId) => {
  await pool.query(`
    UPDATE pagos
    SET estado = 'FAILED'
    WHERE paypal_order_id = $1
  `, [paypalOrderId]);
};

export const getPagoByOrderId = async (paypalOrderId) => {
  const { rows } = await pool.query(`
    SELECT * FROM pagos WHERE paypal_order_id = $1
  `, [paypalOrderId]);
  return rows[0];
};
