import pool from "../config/db.js";
import { generarBoletos } from "../models/boletosModel.js";
import { createRifaConPremiosYBoletos, cerrarRifa as cerrarRifaModel } from "../models/rifasModel.js";


// Crear rifa
export const crearRifa = async (req, res) => {
  const {
    nombre,
    descripcion,
    cantidad_boletos,
    cantidad_ganadores = 1,
    modo_finalizacion = "manual",
    fecha_fin = null,
    admin_id,
    premios = []
  } = req.body;

  // Validación mejorada
  if (!nombre || !cantidad_boletos || admin_id == null) {
    return res.status(400).json({
      success: false,
      error: "Faltan campos requeridos: nombre, cantidad_boletos, admin_id"
    });
  }

  try {

    // 🔥 LOG PARA VER EXACTAMENTE LO QUE LLEGÓ DESDE ANGULAR
    console.log("📥 Datos recibidos en /rifas:", {
      nombre,
      descripcion,
      cantidad_boletos,
      cantidad_ganadores,
      modo_finalizacion,
      fecha_fin,
      admin_id,
      premios
    });

    const rifa = await createRifaConPremiosYBoletos({
      nombre,
      descripcion: descripcion ?? "",
      cantidad_boletos: Number(cantidad_boletos),
      cantidad_ganadores: Number(cantidad_ganadores),
      modo_finalizacion,
      fecha_fin,
      admin_id, // ⛔ quitar Number() si es UUID
      premios
    });

    // 🔥 LOG PARA VER LO QUE SE INSERTÓ
    console.log("✅ RIFA INSERTADA:", rifa);

    res.status(201).json({
      success: true,
      message: "🎉 Rifa creada correctamente",
      rifa
    });

  } catch (error) {

    console.error("❌ Error al crear rifa:", error.message);
    console.error("📌 STACK:", error.stack);

    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

// 🟡 Obtener todas las rifas
export const listarRifas = async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT * FROM rifas ORDER BY fecha_inicio DESC
    `);
    res.json({ success: true, rifas: rows });
  } catch (error) {
    console.error("❌ Error al obtener rifas:", error);
    res.status(500).json({ success: false, error: "Error al obtener rifas" });
  }
};

// 🟣 Obtener rifas con premios
export const rifasConPremios = async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT r.id, r.nombre, r.descripcion, r.estado, p.titulo AS premio, p.cantidad
      FROM rifas r
      LEFT JOIN premios p ON r.id = p.rifa_id
      ORDER BY r.fecha_inicio DESC
    `);
    res.json({ success: true, rifas: rows });
  } catch (error) {
    console.error("❌ Error al obtener rifas con premios:", error);
    res.status(500).json({ success: false, error: "Error al obtener rifas con premios" });
  }
};

// 🏆 Finalizar rifa y elegir ganadores
export const elegirGanadores = async (req, res) => {
  const { id } = req.params;

  try {
    // ✅ Obtener boletos vendidos
    const { rows: boletos } = await pool.query(
      "SELECT id, user_id FROM boletos WHERE rifa_id = $1 AND disponible = false",
      [id]
    );

    if (boletos.length === 0) {
      return res.status(400).json({ success: false, message: "No hay boletos vendidos" });
    }

    const { rows: rifaData } = await pool.query(
      "SELECT cantidad_ganadores FROM rifas WHERE id = $1",
      [id]
    );
    const cantidad = rifaData[0]?.cantidad_ganadores || 1;

    const ganadores = [];
    const boletosDisponibles = [...boletos];

    for (let i = 0; i < cantidad && boletosDisponibles.length > 0; i++) {
      const randomIndex = Math.floor(Math.random() * boletosDisponibles.length);
      const boletoGanador = boletosDisponibles.splice(randomIndex, 1)[0];

      // ✅ Asignar premio si existe
      const { rows: premio } = await pool.query(
        "SELECT id FROM premios WHERE rifa_id = $1 LIMIT 1",
        [id]
      );
      const premio_id = premio[0]?.id || null;

      // ⚠️ columna corregida: created_at (no created_ad)
      await pool.query(
        `INSERT INTO ganadores (rifa_id, premio_id, user_id, boleto_id, created_at)
         VALUES ($1, $2, $3, $4, NOW())`,
        [id, premio_id, boletoGanador.user_id, boletoGanador.id]
      );

      ganadores.push(boletoGanador.user_id);
    }

    await pool.query("UPDATE rifas SET estado='finalizada' WHERE id=$1", [id]);

    res.json({ success: true, ganadores });
  } catch (error) {
    console.error("❌ Error al elegir ganadores:", error);
    res.status(500).json({ success: false, error: "Error al elegir ganadores" });
  }
};

// 🟤 Cerrar rifa manualmente
export const cerrarRifa = async (req, res) => {
  const { id } = req.params;

  try {
const result = await cerrarRifaModel(id);
    res.json({ success: true, message: "Rifa cerrada correctamente", rifa: result });
  } catch (error) {
    console.error("❌ Error al cerrar rifa:", error);
    res.status(500).json({ success: false, error: "Error al cerrar rifa" });
  }
};

// 🎲 Sortear un solo ganador (modo simple)
export const sortearRifa = async (req, res) => {
  const { id } = req.params;

  try {
    const boletos = await pool.query(
      "SELECT user_id FROM boletos WHERE rifa_id = $1 AND disponible = false",
      [id]
    );

    if (boletos.rows.length === 0) {
      return res.status(400).json({ success: false, error: "No hay participantes" });
    }

    const ganador = boletos.rows[Math.floor(Math.random() * boletos.rows.length)].user_id;

    await pool.query(
      "UPDATE rifas SET ganador_id = $1, estado = 'finalizada' WHERE id = $2",
      [ganador, id]
    );

    res.json({ success: true, message: "Ganador seleccionado 🎉", ganador });
  } catch (error) {
    console.error("❌ Error al sortear:", error);
    res.status(500).json({ success: false, error: "Error al sortear ganador" });
  }
};

export const editarRifa = async (req, res) => {
  const { id } = req.params;
  const {
    nombre,
    descripcion,
    cantidad_boletos,
    cantidad_ganadores,
    modo_finalizacion,
    fecha_fin,
    premios = []
  } = req.body;

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const query = `
      UPDATE rifas SET 
        nombre = $1,
        descripcion = $2,
        cantidad_boletos = $3,
        cantidad_ganadores = $4,
        modo_finalizacion = $5,
        fecha_fin = $6
      WHERE id = $7
      RETURNING *;
    `;

    const values = [
      nombre,
      descripcion,
      cantidad_boletos,
      cantidad_ganadores,
      modo_finalizacion,
      fecha_fin || null,
      id
    ];

    const result = await client.query(query, values);

    if (result.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "Rifa no encontrada" });
    }

    // Obtener todos los premios actuales
    const { rows: premiosActuales } = await client.query(
      "SELECT id FROM premios WHERE rifa_id = $1",
      [id]
    );

    const premiosBD = premiosActuales.map(p => p.id);
    const premiosEnviados = premios.map(p => p.id).filter(pid => pid);

    // Eliminar premios que ya no existen
    for (const premioId of premiosBD) {
      if (!premiosEnviados.includes(premioId)) {
        await client.query("DELETE FROM premios WHERE id = $1", [premioId]);
      }
    }

    // Insertar o actualizar premios
    for (const premio of premios) {
      if (premio.id) {
        await client.query(
          `UPDATE premios SET 
              titulo = $1,
              cantidad = $2
            WHERE id = $3`,
          [premio.titulo, premio.cantidad, premio.id]
        );
      } else {
        await client.query(
          `INSERT INTO premios (titulo, cantidad, rifa_id)
            VALUES ($1, $2, $3)`,
          [premio.titulo, premio.cantidad, id]
        );
      }
    }

    // Obtener los premios ACTUALIZADOS
    const { rows: premiosActualizados } = await client.query(
      "SELECT * FROM premios WHERE rifa_id = $1",
      [id]
    );

    await client.query("COMMIT");

    res.json({
      success: true,
      message: "Rifa y premios actualizados correctamente",
      rifa: {
        ...result.rows[0],
        premios: premiosActualizados
      }
    });

  } catch (error) {
    await client.query("ROLLBACK");
    console.error("❌ Error actualizando rifa:", error);
    res.status(500).json({ success: false, error: "Error interno al actualizar la rifa" });
  } finally {
    client.release();
  }
};

export const obtenerRifaPorId = async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      "SELECT * FROM rifas WHERE id = $1",
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Rifa no encontrada" });
    }

    // Obtener premios
    const premios = await pool.query(
      "SELECT * FROM premios WHERE rifa_id = $1",
      [id]
    );

    res.json({
      success: true,
      rifa: {
        ...result.rows[0],
        premios: premios.rows
      }
    });

  } catch (error) {
    console.error("Error obteniendo rifa por ID:", error);
    res.status(500).json({ success: false, error: "Error interno del servidor" });
  }
};
