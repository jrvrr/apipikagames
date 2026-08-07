import pool from "./config/db.js";

async function testListarRifas() {
  try {
    const { rows } = await pool.query(`
      SELECT 
        r.*,
        COALESCE(b_aggs.boletos_ocupados, '[]'::json) AS boletos_ocupados,
        COALESCE(b_aggs.boletos_vendidos, '[]'::json) AS boletos_vendidos,
        COALESCE(b_aggs.boletos_reservados, '[]'::json) AS boletos_reservados,
        COALESCE(b_aggs.boletos_detalles, '[]'::json) AS boletos_detalles,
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
          json_agg(numero) FILTER (WHERE estado = 'RESERVADO') AS boletos_reservados,
          json_agg(json_build_object('numero', numero, 'user_id', user_id)) FILTER (WHERE user_id IS NOT NULL OR estado IN ('RESERVADO', 'VENDIDO')) AS boletos_detalles
        FROM boletos
        WHERE user_id IS NOT NULL OR estado IN ('RESERVADO', 'VENDIDO')
        GROUP BY rifa_id
      ) b_aggs ON r.id = b_aggs.rifa_id
      ORDER BY r.fecha_inicio DESC
    `);
    console.log("Success! Found rows:", rows.length);
  } catch (error) {
    console.error("Error executing query:", error);
  } finally {
    process.exit(0);
  }
}

testListarRifas();
