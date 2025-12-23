import pool from "../config/db.js";

export const getBoletosByRifa = async (rifa_id) => {
  const query = `
    SELECT id, numero, user_id
    FROM boletos
    WHERE rifa_id = $1
    ORDER BY numero;
  `;
  const { rows } = await pool.query(query, [rifa_id]);
  return rows;
};


export const comprarBoletos = async (user_id, numerosBoletos, rifa_id) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: boletosDisponibles } = await client.query(
      `
      SELECT id, numero
      FROM boletos
      WHERE rifa_id = $1
        AND numero = ANY($2)
        AND user_id IS NULL
      FOR UPDATE
      `,
      [rifa_id, numerosBoletos]
    );

    if (boletosDisponibles.length !== numerosBoletos.length) {
      throw new Error("Uno o más boletos no están disponibles");
    }

    await client.query(
      `
      UPDATE boletos
      SET user_id = $1
      WHERE rifa_id = $2
        AND numero = ANY($3)
      `,
      [user_id, rifa_id, numerosBoletos]
    );
    await client.query("COMMIT");
    return {
      message: "Boletos comprados correctamente",
      boletos: boletosDisponibles
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const generarBoletos = async (rifa_id, cantidad) => {
  const query = `
    INSERT INTO boletos (numero, rifa_id, created_at)
    SELECT gs, $2, NOW()
    FROM generate_series(1, $1) AS gs;
  `;
  await pool.query(query, [cantidad, rifa_id]);
};
