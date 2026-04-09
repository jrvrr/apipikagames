import pool from "./config/db.js";
import { createRifaConPremiosYBoletos } from "./models/rifasModel.js";

const run = async () => {
    try {
        const rifa = await createRifaConPremiosYBoletos({
            nombre: "Rifa de Prueba PayPal",
            descripcion: "Rifa para probar integración de PayPal",
            cantidad_boletos: 10,
            cantidad_ganadores: 1,
            modo_finalizacion: "fecha",
            fecha_fin: "2026-12-31",
            admin_id: "e5033785-5ef8-4a6c-9418-c216c5679586", // Assuming this user exists or I'll pick one
            premios: [{ titulo: "Premio Test", cantidad: 1 }]
        });
        console.log("RIFA CREATED:", rifa.id);

        // Get one ticket
        const res = await pool.query(`SELECT id FROM boletos WHERE rifa_id = $1 LIMIT 1`, [rifa.id]);
        console.log("TICKET ID:", res.rows[0].id);

    } catch (err) {
        console.error(err);
    } finally {
        process.exit(0);
    }
};

run();
