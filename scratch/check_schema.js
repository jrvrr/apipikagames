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
    const r = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name='rifas' ORDER BY ordinal_position`
    );
    console.log('RIFAS columns:', r.rows.map(x => x.column_name));

    const b = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name='boletos' ORDER BY ordinal_position`
    );
    console.log('BOLETOS columns:', b.rows.map(x => x.column_name));

    // Try running the actual query that fails
    console.log('\n--- Testing listarRifas query ---');
    const test = await pool.query(`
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
    console.log('Query OK! Rows:', test.rowCount);
    if (test.rows.length > 0) {
      console.log('First rifa keys:', Object.keys(test.rows[0]));
    }
  } catch (e) {
    console.error('ERROR:', e.message);
    console.error('Detail:', e.detail);
    console.error('Hint:', e.hint);
  } finally {
    await pool.end();
  }
}

main();
