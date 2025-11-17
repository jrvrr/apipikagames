import pool from "../config/db.js";

// Obtener boletos por rifa
export const getBoletosByRifa = async (rifa_id) => {
  const query = `
    SELECT id, numero, disponible, user_id
    FROM boletos
    WHERE rifa_id = $1
    ORDER BY numero;
  `;
  const { rows } = await pool.query(query, [rifa_id]);
  return rows;
};

// Comprar boletos (versión corregida)
export const comprarBoletos = async (user_id, boletos, rifa_id) => {
  const client = await pool.connect();
  const comprados = [];
  const fallidos = [];

  try {
    await client.query("BEGIN");

    for (const numero of boletos) {
      const result = await client.query(
        `
        UPDATE boletos
        SET disponible = false, user_id = $1
        WHERE rifa_id = $2 AND numero = $3::int AND disponible = true
        RETURNING id, numero, disponible, user_id;
        `,
        [user_id, rifa_id, numero]
      );

      if (result.rowCount === 0) {
        fallidos.push({
          numero,
          razon: "Boleto no disponible o ya vendido",
        });
      } else {
        comprados.push(result.rows[0]);
      }
    }

    await client.query("COMMIT");
    return { comprados, fallidos };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

// Generar boletos
export const generarBoletos = async (rifa_id, cantidad) => {
  const query = `
    INSERT INTO boletos (numero, disponible, rifa_id, created_at)
    SELECT generate_series(1, $1), true, $2, NOW()
  `;
  await pool.query(query, [cantidad, rifa_id]);
};
