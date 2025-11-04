import pool from "../config/db.js";
import { registrarGanador, obtenerGanadoresPorRifa, eliminarGanadoresPorRifa } from "../models/ganadoresModel.js";

// Asignar ganadores aleatoriamente y premios
export const asignarGanadores = async (req, res) => {
  const { rifa_id } = req.params;

  try {
    // 1. Obtener boletos vendidos de esa rifa
    const { rows: boletos } = await pool.query(`
      SELECT b.id, b.usuario_id 
      FROM boletos b
      WHERE b.rifa_id = $1;
    `, [rifa_id]);

    if (boletos.length === 0)
      return res.status(400).json({ success: false, message: "No hay boletos vendidos." });

    // 2. Obtener premios disponibles
    const { rows: premios } = await pool.query(`
      SELECT * FROM premios WHERE rifa_id = $1;
    `, [rifa_id]);

    if (premios.length === 0)
      return res.status(400).json({ success: false, message: "No hay premios asignados a esta rifa." });

    // 3. Eliminar ganadores previos (si existen)
    await eliminarGanadoresPorRifa(rifa_id);

    // 4. Crear una lista de todos los boletos (para elegir aleatoriamente)
    const boletosDisponibles = [...boletos];

    const ganadoresAsignados = [];

    for (const premio of premios) {
      for (let i = 0; i < premio.cantidad; i++) {
        if (boletosDisponibles.length === 0) break;

        // Elegir boleto aleatorio
        const randomIndex = Math.floor(Math.random() * boletosDisponibles.length);
        const boletoGanador = boletosDisponibles[randomIndex];

        // Registrar ganador
        const ganador = await registrarGanador(
          rifa_id,
          premio.id,
          boletoGanador.usuario_id,
          boletoGanador.id
        );

        ganadoresAsignados.push(ganador);

        // Eliminar ese boleto para no repetir ganador
        boletosDisponibles.splice(randomIndex, 1);
      }
    }

    res.json({ success: true, message: "Ganadores asignados correctamente", ganadores: ganadoresAsignados });

  } catch (error) {
    console.error("❌ Error al asignar ganadores:", error);
    res.status(500).json({ success: false, error: "Error al asignar ganadores" });
  }
};

// Obtener lista de ganadores
export const obtenerGanadores = async (req, res) => {
  const { rifa_id } = req.params;

  try {
    const ganadores = await obtenerGanadoresPorRifa(rifa_id);
    res.json({ success: true, ganadores });
  } catch (error) {
    console.error("❌ Error al obtener ganadores:", error);
    res.status(500).json({ success: false, error: "Error al obtener ganadores" });
  }
};
