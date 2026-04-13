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

    // 1. Liberar boletos asociados
    await client.query(`
      UPDATE boletos 
      SET user_id = NULL, estado = 'LIBRE', reservado_at = NULL, pago_id = NULL 
      WHERE user_id = $1
    `, [id]);

    // 2. Eliminar compras asociadas
    await client.query("DELETE FROM compras WHERE user_id = $1", [id]);

    // 3. Eliminar de la tabla users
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
