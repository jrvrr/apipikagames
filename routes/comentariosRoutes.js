import express from "express";
import pool from "../config/db.js";

const router = express.Router();

// GET /comentarios - Obtener comentarios aprobados para la web
router.get("/", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, nombre, calificacion, mensaje, fecha_creacion FROM comentarios WHERE estado = 'aprobado' ORDER BY fecha_creacion DESC LIMIT 10"
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Error al obtener comentarios:", err.message);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// POST /comentarios - Insertar nuevo comentario (queda pendiente por defecto)
router.post("/", async (req, res) => {
  const { nombre, calificacion, mensaje } = req.body;
  if (!nombre || !calificacion || !mensaje) {
    return res.status(400).json({ error: "Faltan campos obligatorios" });
  }
  
  try {
    const result = await pool.query(
      "INSERT INTO comentarios (nombre, calificacion, mensaje) VALUES ($1, $2, $3) RETURNING id",
      [nombre, calificacion, mensaje]
    );
    res.status(201).json({ success: true, id: result.rows[0].id, message: "Comentario recibido, pendiente de aprobación." });
  } catch (err) {
    console.error("Error al insertar comentario:", err.message);
    res.status(500).json({ error: "Error al guardar el comentario" });
  }
});

export default router;
