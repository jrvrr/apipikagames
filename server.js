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
app.use(cors({
  origin: "*",
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));

app.options("*", (req, res) => res.sendStatus(200));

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


// OBTENER TODAS LAS RIFAS
/*app.get("/rifas", async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id::text, premio, numero_participantes, max_participantes FROM public.rifas"
    );
    res.json(rows);
  } catch (error) {
    console.error("❌ Error en /rifas:", error.message, error.stack);
    res.status(500).json({ error: error.message });
  }
});*/


// COMPRAR BOLETO
app.post("/comprar", async (req, res) => {
  const { boleto_id, user_id } = req.body;

  try {
    const query = `
      UPDATE boletos
      SET disponible = false, user_id = $1
      WHERE id = $2 AND disponible = true
      RETURNING *;
    `;
    const values = [user_id, boleto_id];
    const result = await pool.query(query, values);

    if (result.rowCount === 0) {
      return res.status(400).json({ error: "Boleto no disponible o ya vendido" });
    }

    res.json({ success: true, boleto: result.rows[0] });
  } catch (error) {
    console.error("Error en /comprar:", error);
    res.status(500).json({ error: "Error al procesar compra" });
  }
});

// CREAR USUARIO 
app.post("/usuarios", async (req, res) => {
  const { nombre, correo } = req.body;

  try {
    const query = `
      INSERT INTO users (nombre, correo)
      VALUES ($1, $2)
      RETURNING id, nombre, correo;
    `;
    const result = await pool.query(query, [nombre, correo]);
    res.json({ success: true, usuario: result.rows[0] });
  } catch (error) {
    console.error("❌ Error en /usuarios:", error);

    // Manejo de correo duplicado
    if (error.code === "23505" && error.constraint === "users_correo_key") {
      return res.status(400).json({
        error: "El correo ya está registrado. Usa otro o inicia sesión.",
      });
    }

    res.status(500).json({ error: "Error al crear usuario" });
  }
});

// OBTENER BOLETOS
app.get("/rifas/:id/boletos", async (req, res) => {
  const { id } = req.params;
  try {
    const { rows } = await pool.query(
      "SELECT id::text, numero, disponible FROM boletos WHERE rifa_id = $1 ORDER BY numero",
      [id]
    );
    res.json(rows);
  } catch (error) {
    console.error("Error en /rifas/:id/boletos:", error);
    res.status(500).json({ error: "Error obteniendo boletos" });
  }
});


export default app;
