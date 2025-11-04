import pool from "../config/db.js";

export const crearPremio = async ({ rifa_id, titulo, cantidad }) => {
  const query = `
    INSERT INTO premios (rifa_id, titulo, cantidad, created_at)
    VALUES ($1, $2, $3, NOW())
    RETURNING *;
  `;
  const values = [rifa_id, titulo, cantidad];
  const { rows } = await pool.query(query, values);
  return rows[0];
};
