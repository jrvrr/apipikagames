import pool from "../config/db.js";

/* =========================
   CREAR RIFA + PREMIOS + BOLETOS
========================= */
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

    // 1️⃣ Insertar rifa
    const insertRifaQ = `
      INSERT INTO rifas (
        nombre,
        descripcion,
        fecha_inicio,
        fecha_fin,
        cantidad_boletos,
        cantidad_ganadores,
        estado,
        modo_finalizacion,
        admin_id
      )
      VALUES ($1, $2, NOW(), $3, $4, $5, 'activa', $6, $7)
      RETURNING *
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
    `UPDATE rifas
     SET estado = 'finalizada'
     WHERE id = $1
     RETURNING *`,
    [id]
  );
  return rows[0];
};

/* =========================
   ACTUALIZAR RIFA
========================= */
export const actualizarRifaModel = async (id, data) => {
  const {
    nombre,
    descripcion,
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
        cantidad_boletos = COALESCE($3, cantidad_boletos),
        cantidad_ganadores = COALESCE($4, cantidad_ganadores),
        modo_finalizacion = COALESCE($5, modo_finalizacion),
        fecha_fin = COALESCE($6, fecha_fin)
      WHERE id = $7
      RETURNING *;
    `;

    const { rows } = await client.query(updateQ, [
      nombre,
      descripcion,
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
