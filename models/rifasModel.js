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
  premios = [] // array de { titulo, cantidad }
}) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 1) Insertar rifa (ajusta columnas a tu tabla)
    const insertRifaQ = `
      INSERT INTO rifas (
        nombre, descripcion, cantidad_boletos, cantidad_ganadores,
        modo_finalizacion, fecha_inicio, fecha_fin, estado, boletos_vendidos, admin_id
      ) VALUES ($1,$2,$3,$4,$5,NOW(),$6,'pendiente',0,$7)
      RETURNING *;
    `;
    const { rows: rifaRows } = await client.query(insertRifaQ, [
      nombre, descripcion, cantidad_boletos, cantidad_ganadores,
      modo_finalizacion, fecha_fin, admin_id
    ]);
    const rifa = rifaRows[0];

    // 2) Insertar premios ligados a la rifa
    // premios es un array; insertamos cada uno
    for (const p of premios) {
      if (!p.titulo) throw new Error("Cada premio necesita un título");
      const cantidad = Number(p.cantidad) || 1;
      await client.query(
        `INSERT INTO premios (rifa_id, titulo, cantidad, created_at) VALUES ($1,$2,$3,NOW())`,
        [rifa.id, p.titulo, cantidad]
      );
    }

    // 3) Generar boletos (insertar del 1..cantidad_boletos)
    // usamos generate_series para eficiencia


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
