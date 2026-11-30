console.log("Starting server initialization...");
import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

import pool from "./config/db.js";
import adminRoutes from "./routes/adminRoutes.js";
import rifasRoutes from "./routes/rifasRoutes.js";
import boletosRoutes from "./routes/boletosRoutes.js";
import usuariosRoutes from "./routes/usuariosRoutes.js";
import premiosRoutes from "./routes/premiosRoutes.js";
import ganadoresRoutes from "./routes/ganadoresRoutes.js";
import paypalRoutes from "./routes/paypalRoutes.js";
import comentariosRoutes from "./routes/comentariosRoutes.js";
import sorteosExpressRoutes from "./routes/sorteosExpressRoutes.js";
import {
  ensureSorteosExpressSchema,
  limpiarSorteosExpirados,
  activarSorteosProgramados
} from "./models/sorteosExpressModel.js";
import { procesarSorteosVencidos } from "./controllers/sorteosExpressController.js";

const app = express();
app.use(cors());
app.use(express.json());

app.use("/admin", adminRoutes);
app.use("/rifas", rifasRoutes);
app.use("/boletos", boletosRoutes);
app.use("/usuarios", usuariosRoutes);
app.use("/premios", premiosRoutes);
app.use("/ganadores", ganadoresRoutes);
app.use("/paypal", paypalRoutes);
app.use("/comentarios", comentariosRoutes);
app.use("/sorteos-express", sorteosExpressRoutes);

app.get("/", (req, res) => {
  res.send("API funcionando correctamente 🚀.");
});


// Test y Migración simple
pool.query("ALTER TABLE rifas ADD COLUMN IF NOT EXISTS precio DECIMAL(10,2) DEFAULT '50.00'")
  .then(() => pool.query("SELECT NOW()"))
  .then(res => console.log(" Conexión a Supabase OK:", res.rows[0]))
  .catch(err => console.error(" Error conectando:", err.message));

// Esquema de Sorteos Express (se crea solo si no existe)
ensureSorteosExpressSchema().catch((error) =>
  console.error("⚠️ No se pudo preparar el esquema de Sorteos Express:", error.message)
);

app.get("/cron/sorteos-express", async (req, res) => {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.get("authorization") !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ success: false, error: "No autorizado." });
  }

  try {
    await ensureSorteosExpressSchema();
    await activarSorteosProgramados();
    const resultado = await procesarSorteosVencidos();

    if (resultado.fallidos.length) {
      return res.status(500).json({
        success: false,
        procesados: resultado.procesados,
        fallidos: resultado.fallidos
      });
    }

    res.json({ success: true, procesados: resultado.procesados });
  } catch (error) {
    console.error("Error procesando sorteos express programados:", error);
    res.status(500).json({
      success: false,
      error: "No se pudieron procesar los sorteos programados."
    });
  }
});

// Liberador Automático de Boletos Pendientes
setInterval(async () => {
  try {
    const result = await pool.query(`
      UPDATE boletos 
      SET estado = 'LIBRE', user_id = NULL, pago_id = NULL, reservado_at = NULL 
      WHERE estado = 'RESERVADO' 
      AND (
        (pago_id IS NULL AND reservado_at < NOW() - INTERVAL '4 hours') OR 
        (pago_id IS NOT NULL AND reservado_at < NOW() - INTERVAL '15 minutes')
      )
    `);
    if (result.rowCount > 0) {
      console.log(`⏰ Liberados ${result.rowCount} boletos reservados que expiraron.`);
    }

    const sorteosExpirados = await limpiarSorteosExpirados();
    if (sorteosExpirados > 0) {
      console.log(`🧹 Eliminados ${sorteosExpirados} sorteos express expirados.`);
    }

    await activarSorteosProgramados();
    await procesarSorteosVencidos();
  } catch (error) {
    console.error("Error en la limpieza automática:", error.message);
  }
}, 60000);

const PORT = process.env.PORT || 4000;
if (process.env.NODE_ENV !== "production") {
  app.listen(PORT, () => console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`));
}

export default app;
