import pool from "../config/db.js";
import { crearPremio } from "../models/premiosModel.js";

/**
 * 🎁 Crear un nuevo premio
 */
export const crearPremioController = async (req, res) => {
  const { rifa_id, titulo, cantidad } = req.body;

  if (!rifa_id || !titulo || !cantidad) {
    return res.status(400).json({
      success: false,
      error: "Faltan datos: rifa_id, titulo o cantidad",
    });
  }

  try {
    const nuevoPremio = await crearPremio({ rifa_id, titulo, cantidad });
    res.status(201).json({
      success: true,
      message: "Premio creado exitosamente",
      premio: nuevoPremio,
    });
  } catch (error) {
    console.error("❌ Error al crear premio:", error);
    res.status(500).json({
      success: false,
      error: "Error al crear premio",
      detalle: error.message,
    });
  }
};

/**
 * 🏆 Obtener todos los premios
 */
export const obtenerPremios = async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM premios ORDER BY created_at DESC");
    res.json({ success: true, premios: rows });
  } catch (error) {
    console.error("❌ Error al obtener premios:", error);
    res.status(500).json({ success: false, error: "Error al obtener premios" });
  }
};

/**
 * 🏆 Obtener premios de una rifa específica
 */
export const obtenerPremiosPorRifa = async (req, res) => {
  const { rifa_id } = req.params;

  try {
    const { rows } = await pool.query("SELECT * FROM premios WHERE rifa_id = $1", [rifa_id]);
    res.json({ success: true, premios: rows });
  } catch (error) {
    console.error("❌ Error al obtener premios por rifa:", error);
    res.status(500).json({ success: false, error: "Error al obtener premios por rifa" });
  }
};

/**
 * ✏️ Actualizar premio (PUT /premios/:id)
 */
export const actualizarPremio = async (req, res) => {
  const { id } = req.params;
  const { titulo, cantidad } = req.body;

  if (!titulo || !cantidad) {
    return res.status(400).json({
      success: false,
      error: "Faltan datos: titulo o cantidad",
    });
  }

  try {
    const { rowCount, rows } = await pool.query(
      "UPDATE premios SET titulo = $1, cantidad = $2 WHERE id = $3 RETURNING *",
      [titulo, cantidad, id]
    );

    if (rowCount === 0) {
      return res.status(404).json({
        success: false,
        error: "Premio no encontrado",
      });
    }

    res.json({
      success: true,
      message: "Premio actualizado correctamente",
      premio: rows[0],
    });
  } catch (error) {
    console.error("❌ Error al actualizar premio:", error);
    res.status(500).json({
      success: false,
      error: "Error al actualizar premio",
      detalle: error.message,
    });
  }
};

/**
 * 🗑️ Eliminar premio
 */
export const eliminarPremio = async (req, res) => {
  const { id } = req.params;

  try {
    const { rowCount } = await pool.query("DELETE FROM premios WHERE id = $1", [id]);

    if (rowCount === 0) {
      return res.status(404).json({ success: false, error: "Premio no encontrado" });
    }

    res.json({ success: true, message: "Premio eliminado correctamente" });
  } catch (error) {
    console.error("❌ Error al eliminar premio:", error);
    res.status(500).json({ success: false, error: "Error al eliminar premio" });
  }
};
