import pool from "../config/db.js";
import { generarBoletos } from "../models/boletosModel.js";
import { createRifaConPremiosYBoletos, cerrarRifa as cerrarRifaModel } from "../models/rifasModel.js";

export const crearRifa = async (req, res) => {
  const {
    nombre,
    descripcion,
    precio,
    cantidad_boletos,
    cantidad_ganadores = 1,
    modo_finalizacion,
    fecha_fin = null,
    admin_id,
    premios = []
  } = req.body;

  if (!nombre?.trim()) {
    return res.status(400).json({ error: "El nombre es obligatorio" });
  }

  if (!descripcion?.trim()) {
    return res.status(400).json({ error: "La descripción es obligatoria" });
  }

  const precioParsed = Number(precio);
  if (!precioParsed || isNaN(precioParsed) || precioParsed <= 0) {
    return res.status(400).json({ error: "El precio de los boletos es obligatorio y mayor a 0" });
  }

  if (!Number.isInteger(cantidad_boletos) || cantidad_boletos <= 0) {
    return res.status(400).json({ error: "Cantidad de boletos inválida" });
  }

  if (!Number.isInteger(cantidad_ganadores) || cantidad_ganadores <= 0) {
    return res.status(400).json({ error: "Cantidad de ganadores inválida" });
  }

  if (!modo_finalizacion) {
    return res.status(400).json({ error: "Modo de finalización requerido" });
  }

  if (modo_finalizacion === "fecha" && !fecha_fin) {
    return res.status(400).json({
      error: "fecha_fin es obligatoria cuando el modo es 'fecha'"
    });
  }

  if (!Array.isArray(premios) || premios.length === 0) {
  return res.status(400).json({
    error: "Debe especificar al menos un premio"
  });
  }

  const totalPremios = premios.reduce(
    (acc, p) => acc + (Number(p.cantidad) || 0),
    0
  );

  if (totalPremios !== cantidad_ganadores) {
    return res.status(400).json({
      error: `La suma de premios (${totalPremios}) debe ser igual a la cantidad de ganadores (${cantidad_ganadores})`
    });
  }
  
  try {
    const rifa = await createRifaConPremiosYBoletos({
      nombre,
      descripcion,
      precio: precioParsed,
      cantidad_boletos,
      cantidad_ganadores,
      modo_finalizacion,
      fecha_fin,
      admin_id,
      premios
    });

    res.status(201).json({
      success: true,
      message: "Rifa creada correctamente",
      rifa
    });

  } catch (error) {
    console.error("Error al crear rifa:", error);
    res.status(500).json({ error: "Error interno del servidor" });
  }
};
  
export const listarRifas = async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT 
        r.*,
        COALESCE(b_aggs.boletos_ocupados, '[]'::json) AS boletos_ocupados,
        COALESCE(b_aggs.boletos_vendidos, '[]'::json) AS boletos_vendidos,
        COALESCE(b_aggs.boletos_reservados, '[]'::json) AS boletos_reservados,
        COALESCE(b_aggs.boletos_detalles, '[]'::json) AS boletos_detalles,
        COALESCE(
          (SELECT json_agg(json_build_object('id', p.id, 'titulo', p.titulo, 'cantidad', p.cantidad)) 
           FROM premios p 
           WHERE p.rifa_id = r.id
          ), 
          '[]'::json
        ) AS premios
      FROM rifas r 
      LEFT JOIN (
        SELECT 
          rifa_id,
          json_agg(numero) FILTER (WHERE user_id IS NOT NULL OR estado IN ('RESERVADO', 'VENDIDO')) AS boletos_ocupados,
          json_agg(numero) FILTER (WHERE estado = 'VENDIDO' OR (estado IS NULL AND user_id IS NOT NULL)) AS boletos_vendidos,
          json_agg(numero) FILTER (WHERE estado = 'RESERVADO') AS boletos_reservados,
          json_agg(json_build_object('numero', numero, 'user_id', user_id)) FILTER (WHERE user_id IS NOT NULL OR estado IN ('RESERVADO', 'VENDIDO')) AS boletos_detalles
        FROM boletos
        WHERE user_id IS NOT NULL OR estado IN ('RESERVADO', 'VENDIDO')
        GROUP BY rifa_id
      ) b_aggs ON r.id = b_aggs.rifa_id
      ORDER BY r.fecha_inicio DESC
    `);
    res.json({ success: true, rifas: rows });
  } catch (error) {
    console.error("❌ Error al obtener rifas:", error);
    res.status(500).json({ success: false, error: "Error al obtener rifas" });
  }
};

export const rifasConPremios = async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
      r.id,
      r.nombre,
      r.descripcion,
      r.estado,
      json_agg(
        json_build_object(
          'titulo', p.titulo,
          'cantidad', p.cantidad
        )
      ) AS premios
    FROM rifas r
    LEFT JOIN premios p ON r.id = p.rifa_id
    GROUP BY r.id
    ORDER BY r.fecha_inicio DESC;
    `);
    res.json({ success: true, rifas: rows });
  } catch (error) {
    console.error("Error al obtener rifas con premios:", error);
    res.status(500).json({ success: false, error: "Error al obtener rifas con premios" });
  }
};

export const elegirGanadores = async (req, res) => {
  const { id } = req.params;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const rifaRes = await client.query(
      `SELECT estado FROM rifas WHERE id = $1`,
      [id]
    );

    if (rifaRes.rowCount === 0) {
      throw new Error("Rifa no encontrada");
    }

    if (rifaRes.rows[0].estado !== "activa") {
      throw new Error("La rifa no está activa");
    }

    const premiosRes = await client.query(
      `SELECT id, cantidad, titulo FROM premios WHERE rifa_id = $1`,
      [id]
    );

    if (premiosRes.rowCount === 0) {
      throw new Error("La rifa no tiene premios");
    }

    const boletosRes = await client.query(
      `SELECT id, user_id FROM boletos
       WHERE rifa_id = $1 AND user_id IS NOT NULL`,
      [id]
    );

    if (boletosRes.rowCount === 0) {
      throw new Error("No hay boletos vendidos");
    }

    let boletos = [...boletosRes.rows];
    const ganadores = [];

    for (const premio of premiosRes.rows) {
      for (let i = 0; i < premio.cantidad; i++) {
        if (boletos.length === 0) break;

        const index = Math.floor(Math.random() * boletos.length);
        const boletoGanador = boletos[index];

        const existe = await client.query(
          `
          SELECT 1 FROM ganadores
          WHERE rifa_id = $1 AND boleto_id = $2
          `,
          [id, boletoGanador.id]
        );

        if (existe.rowCount > 0) {
          boletos.splice(index, 1);
          continue;
        }

        await client.query(
          `INSERT INTO ganadores (rifa_id, premio_id, boleto_id, created_at)
           VALUES ($1, $2, $3, NOW())`,
          [id, premio.id, boletoGanador.id]
        );

        const userInfoRes = await client.query(
          `SELECT u.nombre, b.numero FROM boletos b
           LEFT JOIN users u ON b.user_id = u.id
           WHERE b.id = $1`, [boletoGanador.id]
        );
        const userInfo = userInfoRes.rows[0];

        ganadores.push({
          premio: premio.titulo,
          premio_id: premio.id,
          numero_boleto: userInfo.numero,
          ganador_nombre: userInfo.nombre || 'Usuario Desconocido',
          user_id: boletoGanador.user_id
        });

        boletos = boletos.filter(
          b => b.user_id !== boletoGanador.user_id
        );
      }
    }

    await client.query(
      `UPDATE rifas SET estado = 'finalizada' WHERE id = $1`,
      [id]
    );

    await client.query("COMMIT");

    res.json({
      success: true,
      mensaje: "Rifa finalizada correctamente",
      ganadores
    });

  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al elegir ganadores:", error.message);

    res.status(400).json({
      success: false,
      error: error.message
    });

  } finally {
    client.release();
  }
};

export const cerrarRifa = async (req, res) => {
  const { id } = req.params;

  try {
    const rifa = await cerrarRifaModel(id);

    if (!rifa) {
      return res.status(400).json({
        success: false,
        error: "La rifa no existe o ya está cerrada"
      });
    }

    res.json({
      success: true,
      message: "Rifa cerrada correctamente",
      rifa
    });

  } catch (error) {
    console.error("Error al cerrar rifa:", error);
    res.status(500).json({
      success: false,
      error: "Error al cerrar rifa"
    });
  }
};

export const editarRifa = async (req, res) => {
  const { id } = req.params;
  const {
    nombre,
    descripcion,
    precio,
    cantidad_boletos,
    cantidad_ganadores,
    modo_finalizacion,
    fecha_fin,
    premios = []
  } = req.body;

    if (Array.isArray(premios) && premios.length > 0) {
      if (!Number.isInteger(cantidad_ganadores) || cantidad_ganadores <= 0) {
          return res.status(400).json({
            success: false,
            error: "cantidad_ganadores es obligatoria al modificar premios"
          });
        }

        const totalPremios = premios.reduce(
          (acc, p) => acc + (Number(p.cantidad) || 0),
          0
        );

        if (totalPremios !== cantidad_ganadores) {
          return res.status(400).json({
            success: false,
            error: `La suma de premios (${totalPremios}) debe ser igual a la cantidad de ganadores (${cantidad_ganadores})`
          });
        }
    }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const query = `
      UPDATE rifas SET 
        nombre = $1,
        descripcion = $2,
        precio = $3,
        cantidad_boletos = $4,
        cantidad_ganadores = $5,
        modo_finalizacion = $6,
        fecha_fin = $7
      WHERE id = $8
      RETURNING *;
    `;

    const values = [
      nombre,
      descripcion,
      precio ? Number(precio) : null,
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

    const { rows: premiosActuales } = await client.query(
      "SELECT id FROM premios WHERE rifa_id = $1",
      [id]
    );

  if (Array.isArray(premios) && premios.length > 0) {
    const premiosBD = premiosActuales.map(p => p.id);
    const premiosEnviados = premios.map(p => p.id).filter(pid => pid);

    for (const premioId of premiosBD) {
      if (!premiosEnviados.includes(premioId)) {
        await client.query("DELETE FROM premios WHERE id = $1", [premioId]);
      }
    }

    for (const premio of premios) {
      if (premio.id) {
        await client.query(
          `UPDATE premios SET titulo = $1, cantidad = $2 WHERE id = $3`,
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
  }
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
    console.error("Error actualizando rifa:", error);
    res.status(500).json({ success: false, error: error.message || "Error al editar la rifa" });
  } finally {
    client.release();
  }
};

export const obtenerRifaPorId = async (req, res) => {
  const { id } = req.params;

  try {
    const rifaRes = await pool.query(
      "SELECT * FROM rifas WHERE id = $1",
      [id]
    );

    if (rifaRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Rifa no encontrada" });
    }

    const rifa = rifaRes.rows[0];

    // Obtener premios
    const premiosRes = await pool.query(
      "SELECT * FROM premios WHERE rifa_id = $1",
      [id]
    );

    // Obtener ganadores
    const ganadoresRes = await pool.query(
      `SELECT g.id, p.titulo AS premio, b.numero AS numero_boleto, u.nombre AS ganador_nombre, u.correo AS ganador_email 
       FROM ganadores g 
       JOIN premios p ON g.premio_id = p.id 
       JOIN boletos b ON g.boleto_id = b.id 
       JOIN users u ON b.user_id = u.id 
       WHERE g.rifa_id = $1`,
      [id]
    );

    // Obtener participantes (boletos con dueños reales)
    const participantesRes = await pool.query(
      `SELECT b.numero, b.estado, u.id AS user_id, u.nombre, u.correo AS email, u.es_admin 
       FROM boletos b 
       JOIN users u ON b.user_id = u.id 
       WHERE b.rifa_id = $1 AND b.estado IN ('RESERVADO', 'VENDIDO')
       ORDER BY b.numero ASC`,
      [id]
    );

    res.json({
      success: true,
      rifa: {
        ...rifaRes.rows[0],
        premios: premiosRes.rows,
        ganadores: ganadoresRes.rows,
        participantes: participantesRes.rows
      }
    });

  } catch (error) {
    console.error("Error obteniendo rifa por ID:", error);
    res.status(500).json({ success: false, error: "Error interno del servidor" });
  }
};

export const cambiarEstadoRifa = async (req, res) => {
  const { id } = req.params;
  const { estado } = req.body;

  if (!estado || !['activa', 'suspendida'].includes(estado)) {
    return res.status(400).json({ success: false, error: "Estado inválido. Debe ser 'activa' o 'suspendida'." });
  }

  try {
    const result = await pool.query(
      "UPDATE rifas SET estado = $1 WHERE id = $2 RETURNING *",
      [estado, id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, error: "Rifa no encontrada" });
    }

    res.json({
      success: true,
      message: `Rifa ${estado === 'activa' ? 'activada' : 'suspendida'} correctamente`,
      rifa: result.rows[0]
    });
  } catch (error) {
    console.error("Error cambiando estado de la rifa:", error);
    res.status(500).json({ success: false, error: "Error interno del servidor" });
  }
};

export const eliminarRifa = async (req, res) => {
  const { id } = req.params;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Borrar dependencias primero para evitar error de Llave Foranea (23503)
    // El orden es CRÍTICO: 
    // 1. Ganadores dependen de boletos y premios
    await client.query("DELETE FROM ganadores WHERE rifa_id = $1", [id]);
    // 2. Compras dependen de boletos
    await client.query("DELETE FROM compras WHERE rifa_id = $1", [id]);
    // 3. Boletos dependen de pagos (tienen un pago_id)
    await client.query("DELETE FROM boletos WHERE rifa_id = $1", [id]);
    // 4. Pagos y Premios solo dependen de la rifa, ya están libres
    await client.query("DELETE FROM pagos WHERE rifa_id = $1", [id]);
    await client.query("DELETE FROM premios WHERE rifa_id = $1", [id]);

    const result = await client.query("DELETE FROM rifas WHERE id = $1 RETURNING *", [id]);

    if (result.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, error: "Rifa no encontrada" });
    }

    await client.query("COMMIT");
    res.json({ success: true, message: "Rifa y toda su información asociada eliminada correctamente." });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error al eliminar rifa:", error);
    res.status(500).json({ success: false, error: "Error interno al eliminar la rifa" });
  } finally {
    client.release();
  }
};

/* Confirmar pago manual de un boleto (Admin) */
export const confirmarPagoManual = async (req, res) => {
  const { id, numero } = req.params;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Obtener el boleto reservado
    const { rows: boletos } = await client.query(
      `SELECT id, user_id, estado FROM boletos 
       WHERE rifa_id = $1 AND numero = $2 AND estado = 'RESERVADO' FOR UPDATE`,
      [id, numero]
    );

    if (boletos.length === 0) {
      throw new Error("Boleto no encontrado o no está en estado RESERVADO");
    }

    const boleto = boletos[0];

    // 2. Marcar como VENDIDO
    await client.query(
      `UPDATE boletos SET estado = 'VENDIDO', reservado_at = NULL WHERE id = $1`,
      [boleto.id]
    );

    // 3. Confirmar la compra en la tabla compras
    await client.query(
      `UPDATE compras SET estado = 'completado', fecha_compra = NOW()
       WHERE user_id = $1 AND rifa_id = $2 AND boleto_id = $3`,
      [boleto.user_id, id, boleto.id]
    );

    // Nota: Si por alguna razón no existía en compras (casos borde), podrías insertarlo aquí
    // Pero con el nuevo flujo de 'apartar', ya debería existir.

    await client.query("COMMIT");
    res.json({ success: true, message: "Boleto confirmado como VENDIDO" });

  } catch (error) {
    await client.query("ROLLBACK");
    res.status(400).json({ success: false, error: error.message });
  } finally {
    client.release();
  }
};

/* Eliminar participante / Liberar boleto (Admin) */
export const eliminarParticipante = async (req, res) => {
  const { id, numero } = req.params;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Validar que el boleto exista y no esté ya libre
    const { rows: boletos } = await client.query(
      `SELECT id FROM boletos WHERE rifa_id = $1 AND numero = $2 FOR UPDATE`,
      [id, numero]
    );

    if (boletos.length === 0) throw new Error("Boleto no encontrado");

    // 2. Liberar boleto
    await client.query(
      `UPDATE boletos 
       SET user_id = NULL, estado = 'LIBRE', reservado_at = NULL, pago_id = NULL 
       WHERE rifa_id = $1 AND numero = $2`,
      [id, numero]
    );

    // 3. Eliminar o cancelar compra asociada
    await client.query(
      `DELETE FROM compras WHERE rifa_id = $1 AND boleto_id = $2`,
      [id, boletos[0].id]
    );

    await client.query("COMMIT");
    res.json({ success: true, message: "Boleto liberado correctamente" });

  } catch (error) {
    await client.query("ROLLBACK");
    res.status(400).json({ success: false, error: error.message });
  } finally {
    client.release();
  }
};

/* Listar todos los boletos en estado RESERVADO de todas las rifas */
export const listarParticipantesPendientes = async (req, res) => {
  try {
    const query = `
      SELECT 
        b.numero, 
        b.estado, 
        b.reservado_at,
        u.nombre AS usuario_nombre, 
        u.correo AS usuario_correo,
        r.nombre AS rifa_nombre, 
        r.id AS rifa_id,
        r.precio AS rifa_precio
      FROM boletos b
      JOIN users u ON b.user_id = u.id
      JOIN rifas r ON b.rifa_id = r.id
      WHERE b.estado = 'RESERVADO'
      ORDER BY b.reservado_at DESC;
    `;
    
    const { rows } = await pool.query(query);
    res.json({ success: true, pendientes: rows });
  } catch (error) {
    console.error("Error al obtener participantes pendientes:", error);
    res.status(500).json({ success: false, error: "Error al obtener participantes pendientes" });
  }
};
