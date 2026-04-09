import pool from "./config/db.js";

async function run() {
  try {
    await pool.query("ALTER TABLE rifas ADD COLUMN IF NOT EXISTS precio DECIMAL(10,2) DEFAULT 50.00;");
    console.log("Column 'precio' added successfully (or already existed).");
  } catch (err) {
    console.error("Error altering table:", err.message);
  } finally {
    process.exit();
  }
}

run();
