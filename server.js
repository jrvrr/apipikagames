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

const app = express();
app.use(cors());
app.use(express.json());

app.use("/admin", adminRoutes);
app.use("/rifas", rifasRoutes);
app.use("/boletos", boletosRoutes);
app.use("/usuarios", usuariosRoutes);
app.use("/premios", premiosRoutes);
app.use("/ganadores", ganadoresRoutes);

app.get("/", (req, res) => {
  res.send("API funcionando correctamente ✅");
});

// Test
pool.query("SELECT NOW()")
  .then(res => console.log(" Conexión a Supabase OK:", res.rows[0]))
  .catch(err => console.error(" Error conectando:", err.message));

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`));
