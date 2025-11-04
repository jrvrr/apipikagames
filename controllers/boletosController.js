import { getBoletosByRifa, comprarBoletos } from "../models/boletosModel.js";

export const obtenerBoletos = async (req, res) => {
  const { rifa_id } = req.params;

  try {
    const boletos = await getBoletosByRifa(rifa_id);
    return res.status(200).json({ success: true, boletos });
  } catch (error) {
    console.error("❌ Error al obtener boletos:", error.message);
    return res.status(500).json({
      success: false,
      error: "Error al obtener boletos",
      detalle: error.message,
    });
  }
};

/**
 * 🎟️ Comprar uno o varios boletos
 */
import pool from "../config/db.js";

/**
 * 🎟️ Comprar uno o varios boletos
 */
export const comprar = async (req, res) => {
  const { user_id, boletos } = req.body;
  const { rifa_id } = req.params; // 👈 aquí tomamos el id desde la URL

  // Validación de datos
  if (!user_id || !rifa_id || !Array.isArray(boletos) || boletos.length === 0) {
    return res.status(400).json({
      success: false,
      error: "Faltan datos: user_id, rifa_id o lista de boletos",
    });
  }

  try {
    // Verificar que los boletos existan y estén disponibles
    const { rows: disponibles } = await pool.query(
      `
      SELECT id, numero, disponible 
      FROM boletos 
      WHERE rifa_id = $1 
      AND numero = ANY($2)
      `,
      [rifa_id, boletos]
    );

    if (disponibles.length !== boletos.length) {
      return res.status(400).json({
        success: false,
        error: "Algunos boletos no existen o no pertenecen a esta rifa",
      });
    }

    // Actualizar boletos a vendidos
    await pool.query(
      `
      UPDATE boletos 
      SET disponible = false, user_id = $1 
      WHERE rifa_id = $2 
      AND numero = ANY($3)
      `,
      [user_id, rifa_id, boletos]
    );

    // Registrar compras
    for (const numero of boletos) {
      const { rows } = await pool.query(
        "SELECT id FROM boletos WHERE rifa_id = $1 AND numero = $2",
        [rifa_id, numero]
      );
      const boleto_id = rows[0]?.id;
      if (boleto_id) {
        await pool.query(
          `
          INSERT INTO compras (user_id, rifa_id, boleto_id, fecha_compra) 
          VALUES ($1, $2, $3, NOW())
          `,
          [user_id, rifa_id, boleto_id]
        );
      }
    }

    res.json({
      success: true,
      message: "Boletos comprados exitosamente",
    });
  } catch (error) {
    console.error("❌ Error al comprar boletos:", error);
    res.status(500).json({
      success: false,
      error: "Error inesperado en el proceso de compra",
      detalle: error.message,
    });
  }
};
