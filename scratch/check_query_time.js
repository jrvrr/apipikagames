import pkg from "pg";
import dotenv from "dotenv";
dotenv.config();

const { Pool } = pkg;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function main() {
  try {
    console.time('query');
    const { rows } = await pool.query(`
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
    `);
    console.timeEnd('query');
    console.log('Total rifas:', rows.length);
    
    // Check total boletos
    const bRes = await pool.query('SELECT COUNT(*) as total FROM boletos');
    console.log('Total boletos in DB:', bRes.rows[0].total);
    
    // Check response size
    const jsonStr = JSON.stringify({ success: true, rifas: rows });
    console.log('Response size:', (jsonStr.length / 1024).toFixed(1), 'KB');
    
  } catch (e) {
    console.error('ERROR:', e.message);
  } finally {
    await pool.end();
  }
}

main();
