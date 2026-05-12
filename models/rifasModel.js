import pool from "../config/db.js";

export const createRifaConPremiosYBoletos = async ({
  nombre,
  descripcion,
  precio,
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

    // 1️⃣ Insertar rifa
    const insertRifaQ = `
      INSERT INTO rifas (
        nombre,
        descripcion,
        precio,
        fecha_inicio,
        fecha_fin,
        cantidad_boletos,
        cantidad_ganadores,
        estado,
        modo_finalizacion,
        admin_id
      )
      VALUES ($1, $2, $3, NOW(), $4, $5, $6, 'activa', $7, $8)
      RETURNING *
    `;

    const { rows: rifaRows } = await client.query(insertRifaQ, [
      nombre,
      descripcion,
      precio,
      fecha_fin,
      cantidad_boletos,
      cantidad_ganadores,
      modo_finalizacion,
      admin_id
    ]);

    const rifa = rifaRows[0];

    // 2️⃣ Insertar premios
    for (const p of premios) {
      await client.query(
        `INSERT INTO premios (rifa_id, titulo, cantidad)
         VALUES ($1, $2, $3)`,
        [rifa.id, p.titulo, Number(p.cantidad) || 1]
      );
    }

    // 3️⃣ Generar boletos
    await client.query(
      `INSERT INTO boletos (numero, rifa_id, created_at)
       SELECT gs, $2, NOW()
       FROM generate_series(1, $1) AS gs`,
      [cantidad_boletos, rifa.id]
    );

    await client.query("COMMIT");
    return rifa;

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;

  } finally {
    client.release();
  }
};

/* =========================
   CERRAR RIFA
========================= */
export const cerrarRifa = async (id) => {
  const { rows } = await pool.query(
    `
    UPDATE rifas
    SET estado = 'cerrada'
    WHERE id = $1
      AND estado = 'activa'
    RETURNING *;
    `,
    [id]
  );
  return rows[0] || null;
};

/* =========================
   ACTUALIZAR RIFA
========================= */
export const actualizarRifaModel = async (id, data) => {
  const {
    nombre,
    descripcion,
    precio,
    cantidad_boletos,
    cantidad_ganadores,
    modo_finalizacion,
    fecha_fin
  } = data;

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const updateQ = `
      UPDATE rifas SET
        nombre = COALESCE($1, nombre),
        descripcion = COALESCE($2, descripcion),
        precio = COALESCE($3, precio),
        cantidad_boletos = COALESCE($4, cantidad_boletos),
        cantidad_ganadores = COALESCE($5, cantidad_ganadores),
        modo_finalizacion = COALESCE($6, modo_finalizacion),
        fecha_fin = COALESCE($7, fecha_fin)
      WHERE id = $8
      RETURNING *;
    `;

    const { rows } = await client.query(updateQ, [
      nombre,
      descripcion,
      precio,
      cantidad_boletos,
      cantidad_ganadores,
      modo_finalizacion,
      fecha_fin,
      id
    ]);

    await client.query("COMMIT");
    return rows[0];

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;

  } finally {
    client.release();
  }
};
