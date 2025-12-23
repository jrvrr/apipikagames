import pool from "../config/db.js";
import { getBoletosByRifa } from "../models/boletosModel.js";

/* Obtener boletos por rifa */
export const obtenerBoletos = async (req, res) => {
  const { rifa_id } = req.params;

  try {
    const boletos = await getBoletosByRifa(rifa_id);
    res.json({ success: true, boletos });
  } catch (error) {
    console.error("Error al obtener boletos:", error);
    res.status(500).json({
      success: false,
      error: "Error al obtener boletos"
    });
  }
};

/* Comprar uno o varios boletos */
export const comprar = async (req, res) => {
  const { user_id, boletos } = req.body;
  const { rifa_id } = req.params;

  if (!user_id || !Array.isArray(boletos) || boletos.length === 0) {
    return res.status(400).json({
      success: false,
      error: "Datos inválidos"
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Bloquear boletos solicitados
    const { rows } = await client.query(
      `
      SELECT id, numero
      FROM boletos
      WHERE rifa_id = $1
        AND numero = ANY($2)
        AND user_id IS NULL
      FOR UPDATE
      `,
      [rifa_id, boletos]
    );

    if (rows.length !== boletos.length) {
      throw new Error("Uno o más boletos ya fueron vendidos");
    }

    // Marcar boletos como vendidos
    const boletoIds = rows.map(b => b.id);

    await client.query(
      `
      UPDATE boletos
      SET user_id = $1
      WHERE id = ANY($2)
      `,
      [user_id, boletoIds]
    );

    // Registrar compras
    for (const boleto_id of boletoIds) {
      await client.query(
        `
        INSERT INTO compras (user_id, rifa_id, boleto_id, fecha_compra)
        VALUES ($1, $2, $3, NOW())
        `,
        [user_id, rifa_id, boleto_id]
      );
    }

    await client.query("COMMIT");

    res.json({
      success: true,
      message: "Boletos comprados correctamente",
      boletos: rows.map(b => b.numero)
    });

  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al comprar boletos:", error.message);
    res.status(400).json({
      success: false,
      error: error.message
    });
  } finally {
    client.release();
  }
};
