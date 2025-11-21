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

  // VALIDACIONES
  if (!nombre || !descripcion) {
    throw new Error("Nombre y descripción son obligatorios.");
  }

  if (!cantidad_boletos || cantidad_boletos <= 0) {
    throw new Error("La cantidad de boletos debe ser mayor a 0.");
  }

  if (!cantidad_ganadores || cantidad_ganadores <= 0) {
    throw new Error("La cantidad de ganadores debe ser mayor a 0.");
  }

  if (!modo_finalizacion) {
    throw new Error("Debe especificar el modo de finalización.");
  }

  // Validación de fecha
  const fechaFinValida =
    modo_finalizacion === "fecha" && fecha_fin
      ? fecha_fin
      : null;

  // INSERT A BD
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
      RETURNING *
    `;

    // ❗ CORREGIDO — SIN DOBLE ARREGLO
    const { rows: rifaRows } = await client.query(insertRifaQ, [
      nombre,
      descripcion,
      fechaFinValida,
      cantidad_boletos,
      cantidad_ganadores,
      modo_finalizacion,
      admin_id
    ]);

    const rifa = rifaRows[0];

    // Insertar premios
    for (const p of premios) {
      await client.query(
        `INSERT INTO premios (rifa_id, titulo, cantidad, created_at)
         VALUES ($1,$2,$3,NOW())`,
        [rifa.id, p.titulo, Number(p.cantidad) || 1]
      );
    }

    // Crear boletos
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
    console.error("❌ Error en createRifaConPremiosYBoletos:", err);
    throw err;
  } finally {
    client.release();
  }
};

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
        nombre = $1,
        descripcion = $2,
        cantidad_boletos = $3,
        cantidad_ganadores = $4,
        modo_finalizacion = $5,
        fecha_fin = $6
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

  } catch (err) {
    await client.query("ROLLBACK");
    throw err;

  } finally {
    client.release();
  }
};
