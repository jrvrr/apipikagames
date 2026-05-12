import pkg from "pg";
const { Pool } = pkg;

const poolerUrl = "postgresql://postgres.mqxoywyqeiqwwutiyyao:ntrl661225tkt@aws-1-us-west-1.pooler.supabase.com:6543/postgres";

const pool = new Pool({
  connectionString: poolerUrl,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000,
});

async function main() {
  try {
    const res = await pool.query("SELECT NOW() as time");
    console.log("✅ Pooler OK!", res.rows[0]);
    const rifas = await pool.query("SELECT COUNT(*) as total FROM rifas");
    console.log("✅ Rifas:", rifas.rows[0].total);
  } catch (e) {
    console.error("❌", e.message);
  } finally {
    await pool.end();
  }
}
main();
