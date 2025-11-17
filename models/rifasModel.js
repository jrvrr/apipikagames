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
  // --------------------------
  // VALIDACIONES INICIALES
  // --------------------------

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

  // VALIDAR FECHA SI EL MODO ES "fecha"
  if (modo_finalizacion === "fecha") {
    if (!fecha_fin || fecha_fin.trim() === "") {
      throw new Error("Debe especificar fecha_fin cuando el modo_finalizacion es 'fecha'.");
    }
  }

  // SI EL MODO NO ES FECHA, aseguramos que fecha_fin sea null
  const fechaFinValida =
    (modo_finalizacion === "fecha" && fecha_fin && fecha_fin.trim() !== "")
      ? fecha_fin
      : null;

  // --------------------------
  // INSERT EN BD
  // --------------------------

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const insertRifaQ = `
      INSERT INTO rifas (
        nombre, descripcion, fecha_inicio, fecha_fin,
        cantidad_boletos, boletos_vendidos, cantidad_ganadores,
        numero_participantes, max_participantes,
        estado, modo_finalizacion, ganador_id, admin_id
      )
      VALUES ($1,$2,NOW(),$3,$4,0,$5,0,0,'pendiente',$6,NULL,$7)
      RETURNING *;
    `;

    const { rows: rifaRows } = await client.query(insertRifaQ, [
    [
      nombre,            
      descripcion,      
      fechaFinValida,      
      cantidad_boletos,   
      cantidad_ganadores,  
      modo_finalizacion,   
      admin_id          
    ]          
    ]);

    const rifa = rifaRows[0];

    // Insertar premios...
    for (const p of premios) {
      await client.query(
        `INSERT INTO premios (rifa_id, titulo, cantidad, created_at)
         VALUES ($1,$2,$3,NOW())`,
        [rifa.id, p.titulo, Number(p.cantidad) || 1]
      );
    }

    // Crear boletos automáticos...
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
