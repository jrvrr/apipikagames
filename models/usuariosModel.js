import pool from "../config/db.js";

export const crearUsuario = async ({ nombre, correo, password }) => {
  const query = `
    INSERT INTO users (nombre, correo, password, es_admin)
    VALUES ($1, $2, $3, false)
    RETURNING id, nombre, correo, es_admin;
  `;
  const values = [nombre, correo, password];
  const { rows } = await pool.query(query, values);

  return rows[0];
};

export const buscarUsuarioPorCorreo = async (correo) => {
  const query = `
    SELECT id, nombre, correo, password, es_admin
    FROM users
    WHERE correo = $1
  `;
  const { rows } = await pool.query(query, [correo]);
  return rows[0] || null;
};

export const buscarUsuarioPorId = async (id) => {
  const query = `
    SELECT id, nombre, correo, es_admin
    FROM users
    WHERE id = $1;
  `;
  const { rows } = await pool.query(query, [id]);
  return rows[0] || null;
};

export const correoExiste = async (correo) => {
  const query = `
    SELECT 1
    FROM users
    WHERE correo = $1
    LIMIT 1
  `;
  const { rowCount } = await pool.query(query, [correo]);
  return rowCount > 0;
};

export const listarUsuarios = async () => {
  const query = `
    SELECT id, nombre, correo, es_admin, created_at
    FROM users
    ORDER BY created_at DESC;
  `;
  const { rows } = await pool.query(query);
  return rows;
};

export const eliminarUsuario = async (id) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 0. Obtener pago_ids asociados a través de los boletos antes de liberarlos
    const { rows: boletosConPagos } = await client.query(
      "SELECT DISTINCT pago_id FROM boletos WHERE user_id = $1 AND pago_id IS NOT NULL",
      [id]
    );
    const pagoIds = boletosConPagos.map(p => p.pago_id);

    // 1. Eliminar de la tabla ganadores (asociados al usuario por sus boletos)
    await client.query(`
      DELETE FROM ganadores 
      WHERE boleto_id IN (SELECT id FROM boletos WHERE user_id = $1)
    `, [id]);
    
    // 2. Liberar boletos asociados (IMPORTANTE: Limpiar pago_id aquí primero)
    await client.query(`
      UPDATE boletos 
      SET user_id = NULL, estado = 'LIBRE', reservado_at = NULL, pago_id = NULL 
      WHERE user_id = $1
    `, [id]);
    
    // 3. Eliminar compras asociadas
    await client.query("DELETE FROM compras WHERE user_id = $1", [id]);
    
    // 4. Eliminar pagos (solo si no están referenciados por otros boletos/compras)
    if (pagoIds.length > 0) {
      try {
        await client.query("DELETE FROM pagos WHERE id = ANY($1)", [pagoIds]);
      } catch (e) {
        console.log("Aviso: Algunos pagos no se pudieron eliminar por estar referenciados, se mantienen por integridad.");
      }
    }
    
    // 5. Eliminar de la tabla users
    const query = "DELETE FROM users WHERE id = $1 RETURNING *";
    const { rows } = await client.query(query, [id]);
    
    await client.query("COMMIT");
    return rows[0] || null;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const actualizarUsuario = async (id, { nombre, correo, es_admin, password }) => {
  const query = `
    UPDATE users
    SET nombre = COALESCE($1, nombre),
        correo = COALESCE($2, correo),
        es_admin = COALESCE($3, es_admin),
        password = COALESCE($4, password)
    WHERE id = $5
    RETURNING id, nombre, correo, es_admin, created_at;
  `;
  const values = [nombre, correo, es_admin, password, id];
  const { rows } = await pool.query(query, values);
  return rows[0] || null;
};

export const guardarTokenRecuperacion = async (correo, token, expiracion) => {
  const query = `
    UPDATE users
    SET reset_token = $1, reset_token_expires = $2
    WHERE correo = $3
    RETURNING id;
  `;
  const { rows } = await pool.query(query, [token, expiracion, correo]);
  return rows[0] || null;
};

export const buscarUsuarioPorToken = async (token) => {
  const query = `
    SELECT id, correo
    FROM users
    WHERE reset_token = $1 AND reset_token_expires > NOW()
  `;
  const { rows } = await pool.query(query, [token]);
  return rows[0] || null;
};

export const limpiarTokenRecuperacion = async (id) => {
  const query = `
    UPDATE users
    SET reset_token = NULL, reset_token_expires = NULL
    WHERE id = $1;
  `;
  await pool.query(query, [id]);
};
