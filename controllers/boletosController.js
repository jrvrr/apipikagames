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
  const body = req.body || {};
  const { user_id, boletos } = body;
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

    // 🔒 1. VALIDAR QUE LA RIFA EXISTA Y ESTÉ ACTIVA
    const { rows: rifas } = await client.query(
      `SELECT estado
       FROM rifas
       WHERE id = $1
       FOR UPDATE`,
      [rifa_id]
    );

    if (rifas.length === 0) {
      throw new Error("Rifa no encontrada");
    }

    if (rifas[0].estado !== "activa") {
      throw new Error("La rifa no está activa");
    }

    // 🎟 2. BLOQUEAR BOLETOS SOLICITADOS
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

    // 🎯 3. MARCAR BOLETOS COMO VENDIDOS
    const boletoIds = rows.map(b => b.id);

    await client.query(
      `
      UPDATE boletos
      SET user_id = $1,
          estado = 'VENDIDO'
      WHERE id = ANY($2)
      `,
      [user_id, boletoIds]
    );

    // 🧾 4. REGISTRAR COMPRAS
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

/* Apartar uno o varios boletos (Reserva manual - OXXO/TRANSFERENCIA) */
export const apartar = async (req, res) => {
  const body = req.body || {};
  const { user_id, boletos } = body;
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

    // 1. Validar que la rifa exista y esté activa
    const { rows: rifas } = await client.query(
      `SELECT estado FROM rifas WHERE id = $1 FOR UPDATE`,
      [rifa_id]
    );

    if (rifas.length === 0) throw new Error("Rifa no encontrada");
    if (rifas[0].estado !== "activa") throw new Error("La rifa no está activa");

    // 2. Verificar disponibilidad de boletos
    const { rows: rowsBoletos } = await client.query(
      `
      SELECT id, numero
      FROM boletos
      WHERE rifa_id = $1
        AND numero = ANY($2)
        AND user_id IS NULL
        AND (estado = 'LIBRE' OR estado IS NULL)
      FOR UPDATE
      `,
      [rifa_id, boletos]
    );

    if (rowsBoletos.length === 0) {
      throw new Error("Ninguno de los boletos seleccionados está disponible.");
    }

    if (rowsBoletos.length !== boletos.length) {
      const encontrados = rowsBoletos.map(b => b.numero);
      const faltantes = boletos.filter(n => !encontrados.includes(n));
      throw new Error(`Los boletos #${faltantes.join(", #")} ya no están disponibles.`);
    }

    const boletoIds = rowsBoletos.map(b => b.id);

    // 3. Marcar boletos como RESERVADO
    await client.query(
      `
      UPDATE boletos
      SET user_id = $1,
          estado = 'RESERVADO',
          reservado_at = NOW()
      WHERE id = ANY($2)
      `,
      [user_id, boletoIds]
    );

    // 4. Registrar en la tabla compras como PENDIENTE
    for (const boleto_id of boletoIds) {
      await client.query(
        `
        INSERT INTO compras (user_id, rifa_id, boleto_id, fecha_compra, estado)
        VALUES ($1, $2, $3, NOW(), 'pendiente')
        `,
        [user_id, rifa_id, boleto_id]
      );
    }

    await client.query("COMMIT");

    res.json({
      success: true,
      message: "Boletos apartados correctamente. Pendiente de pago manual.",
      boletos: rowsBoletos.map(b => b.numero)
    });

  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al apartar boletos:", error.message);
    res.status(400).json({
      success: false,
      error: error.message || "Error al apartar boletos"
    });
  } finally {
    client.release();
  }
};

export const generarAzar = async (req, res) => {
  const { rifa_id } = req.params;
  const cantidad = parseInt(req.body.cantidad) || 3;

  try {
    const client = await pool.connect();
    
    // 1. Validar que la rifa exista y est activa
    const { rows: rifas } = await client.query(
      `SELECT estado FROM rifas WHERE id = $1`,
      [rifa_id]
    );

    if (rifas.length === 0) throw new Error("Rifa no encontrada");
    if (rifas[0].estado !== "activa") throw new Error("La rifa no est activa");

    // 2. Obtener boletos libres al azar
    const { rows: boletosLibres } = await client.query(
      `
      SELECT id, numero
      FROM boletos
      WHERE rifa_id = $1
        AND user_id IS NULL
        AND (estado = 'LIBRE' OR estado IS NULL)
      ORDER BY RANDOM()
      LIMIT $2
      `,
      [rifa_id, cantidad]
    );

    client.release();

    if (boletosLibres.length < cantidad) {
      return res.status(400).json({
        success: false,
        error: `Solo hay ${boletosLibres.length} boletos disponibles.`
      });
    }

    res.json({
      success: true,
      boletos: boletosLibres.map(b => b.numero)
    });

  } catch (error) {
    console.error("Error al generar boletos al azar:", error.message);
    res.status(500).json({
      success: false,
      error: error.message || "Error al generar boletos al azar"
    });
  }
};
