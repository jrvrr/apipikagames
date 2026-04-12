import pool from "./config/db.js";

async function check() {
  const rifaId = 'c1f6ba7e-1e3a-4147-9375-392c1f6153e3';
  try {
    const { rows } = await pool.query(
      "SELECT id, numero, user_id, estado FROM boletos WHERE rifa_id = $1 ORDER BY numero",
      [rifaId]
    );
    console.log(`Total boletos for rifa ${rifaId}: ${rows.length}`);
    const occupied = rows.filter(b => b.user_id !== null || (b.estado !== 'LIBRE' && b.estado !== null));
    console.log("Occupied boletos info:", JSON.stringify(occupied, null, 2));
    
    // Check if there are any boletos with user_id but weird estado or vice versa
    const weird = rows.filter(b => (b.user_id !== null && b.estado === null));
     if (weird.length > 0) {
        console.log("Found boletos with user_id but NULL estado:", weird.length);
     }

  } catch (err) {
    console.error("Error:", err.message);
  } finally {
    process.exit();
  }
}

check();
