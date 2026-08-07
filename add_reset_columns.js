import pool from "./config/db.js";

async function run() {
  try {
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS reset_token TEXT,
      ADD COLUMN IF NOT EXISTS reset_token_expires TIMESTAMP;
    `);
    console.log("Success: added columns reset_token and reset_token_expires to users table.");
  } catch(e) {
    console.error("Error altering table:", e);
  } finally {
    pool.end();
  }
}
run();
