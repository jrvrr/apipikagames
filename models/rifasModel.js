// models/rifasModel.js
import pool from "../config/db.js";

export const cerrarRifa = async (id) => {
  const { rows } = await pool.query(
    "UPDATE rifas SET estado = 'cerrada' WHERE id = $1 RETURNING *",
    [id]
  );
  return rows[0];
};

export const createRifaConPremiosYBoletos = async ({
  nombre,
  descripcion,
  cantidad_boletos,
  cantidad_ganadores,
  modo_finalizacion,
  fecha_fin,
  admin_id,
  premios = []
}) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const insertRifaQ = `
      INSERT INTO rifas (
        nombre, descripcion, fecha_inicio, fecha_fin,
        cantidad_boletos, cantidad_ganadores,
        boletos_vendidos, numero_participantes, max_participantes,
        estado, modo_finalizacion, admin_id
      )
      VALUES ($1,$2,NOW(),$3,$4,$5,0,0,0,'pendiente',$6,$7)
      RETURNING *;
    `;

    const { rows: rifaRows } = await client.query(insertRifaQ, [
      nombre,
      descripcion,
      fecha_fin,
      cantidad_boletos,
      cantidad_ganadores,
      modo_finalizacion,
      admin_id
    ]);

    const rifa = rifaRows[0];

    // premios
    for (const p of premios) {
      await client.query(
        `INSERT INTO premios (rifa_id, titulo, cantidad, created_at)
         VALUES ($1,$2,$3,NOW())`,
        [rifa.id, p.titulo, Number(p.cantidad) || 1]
      );
    }

    // boletos automático
    await client.query(
      `INSERT INTO boletos (numero, disponible, rifa_id, created_at)
       SELECT gs, true, $2, NOW()
       FROM generate_series(1, $1) AS gs`,
      [cantidad_boletos, rifa.id]
    );

    await client.query("COMMIT");
    return rifa;

  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};
