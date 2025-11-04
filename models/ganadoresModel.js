import pool from "../config/db.js";

// Registrar ganador manual o automático
export const registrarGanador = async (rifa_id, premio_id, usuario_id, boleto_id = null) => {
  const query = `
    INSERT INTO ganadores (rifa_id, premio_id, usuario_id, boleto_id)
    VALUES ($1, $2, $3, $4)
    RETURNING *;
  `;
  const { rows } = await pool.query(query, [rifa_id, premio_id, usuario_id, boleto_id]);
  return rows[0];
};

// Obtener ganadores de una rifa
export const obtenerGanadoresPorRifa = async (rifa_id) => {
  const query = `
    SELECT g.*, u.nombre AS nombre_usuario, p.titulo AS premio
    FROM ganadores g
    LEFT JOIN usuarios u ON g.usuario_id = u.id
    LEFT JOIN premios p ON g.premio_id = p.id
    WHERE g.rifa_id = $1;
  `;
  const { rows } = await pool.query(query, [rifa_id]);
  return rows;
};

// Eliminar ganadores (si se reinicia la rifa, por ejemplo)
export const eliminarGanadoresPorRifa = async (rifa_id) => {
  await pool.query(`DELETE FROM ganadores WHERE rifa_id = $1`, [rifa_id]);
};
