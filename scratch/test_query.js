import pool from '../config/db.js';

async function test() {
  const startOld = Date.now();
  console.log("Running old query...");
  const oldQuery = `
      SELECT 
        r.*,
        COALESCE(
          (SELECT json_agg(b.numero) 
           FROM boletos b 
           WHERE b.rifa_id = r.id AND (b.user_id IS NOT NULL OR b.estado = 'RESERVADO' OR b.estado = 'VENDIDO')
          ), 
          '[]'::json
        ) AS boletos_ocupados,
        COALESCE(
          (SELECT json_agg(b.numero) 
           FROM boletos b 
           WHERE b.rifa_id = r.id AND (b.estado = 'VENDIDO' OR (b.estado IS NULL AND b.user_id IS NOT NULL))
          ), 
          '[]'::json
        ) AS boletos_vendidos,
        COALESCE(
          (SELECT json_agg(b.numero) 
           FROM boletos b 
           WHERE b.rifa_id = r.id AND b.estado = 'RESERVADO'
          ), 
          '[]'::json
        ) AS boletos_reservados,
        COALESCE(
          (SELECT json_agg(json_build_object('id', p.id, 'titulo', p.titulo, 'cantidad', p.cantidad)) 
           FROM premios p 
           WHERE p.rifa_id = r.id
          ), 
          '[]'::json
        ) AS premios
      FROM rifas r 
      ORDER BY r.fecha_inicio DESC
  `;
  try {
    const { rows: oldRows } = await pool.query(oldQuery);
    console.log("Old query finished in", Date.now() - startOld, "ms. Rows:", oldRows.length);
  } catch (e) {
    console.error("Old query failed:", e.message);
  }

  const startNew = Date.now();
  console.log("Running new query...");
  const newQuery = `
      SELECT 
        r.*,
        COALESCE(b_aggs.boletos_ocupados, '[]'::json) AS boletos_ocupados,
        COALESCE(b_aggs.boletos_vendidos, '[]'::json) AS boletos_vendidos,
        COALESCE(b_aggs.boletos_reservados, '[]'::json) AS boletos_reservados,
        COALESCE(
          (SELECT json_agg(json_build_object('id', p.id, 'titulo', p.titulo, 'cantidad', p.cantidad)) 
           FROM premios p 
           WHERE p.rifa_id = r.id
          ), 
          '[]'::json
        ) AS premios
      FROM rifas r 
      LEFT JOIN (
        SELECT 
          rifa_id,
          json_agg(numero) FILTER (WHERE user_id IS NOT NULL OR estado IN ('RESERVADO', 'VENDIDO')) AS boletos_ocupados,
          json_agg(numero) FILTER (WHERE estado = 'VENDIDO' OR (estado IS NULL AND user_id IS NOT NULL)) AS boletos_vendidos,
          json_agg(numero) FILTER (WHERE estado = 'RESERVADO') AS boletos_reservados
        FROM boletos
        WHERE user_id IS NOT NULL OR estado IN ('RESERVADO', 'VENDIDO')
        GROUP BY rifa_id
      ) b_aggs ON r.id = b_aggs.rifa_id
      ORDER BY r.fecha_inicio DESC
  `;
  try {
    const { rows: newRows } = await pool.query(newQuery);
    console.log("New query finished in", Date.now() - startNew, "ms. Rows:", newRows.length);
  } catch (e) {
    console.error("New query failed:", e.message);
  }
  process.exit();
}
test();
