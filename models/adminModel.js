import pool from "../config/db.js";

export const createAdmin = async (nombre, correo) => {
  const query = `
    INSERT INTO admins (nombre, correo)
    VALUES ($1, $2)
    RETURNING id, nombre, correo;
  `;
  const { rows } = await pool.query(query, [nombre, correo]);
  return rows[0];
};
