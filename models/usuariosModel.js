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
