
import pool from "./config/db.js";
import { eliminarUsuario } from "./models/usuariosModel.js";

async function test() {
  try {
    // 1. Crear un usuario de prueba
    const res = await pool.query(
      "INSERT INTO users (nombre, correo, password, es_admin) VALUES ($1, $2, $3, $4) RETURNING id",
      ["Test Delete", `test_${Date.now()}@example.com`, "password", false]
    );
    const userId = res.rows[0].id;
    console.log("Usuario de prueba creado:", userId);

    // 2. Intentar eliminarlo
    const eliminado = await eliminarUsuario(userId);
    console.log("Resultado de eliminarUsuario:", eliminado);

    if (eliminado && eliminado.id === userId) {
      console.log("✅ Prueba exitosa: Usuario eliminado correctamente.");
    } else {
      console.log("❌ Prueba fallida: Usuario no eliminado o retorno incorrecto.");
    }
  } catch (err) {
    console.error("❌ Error durante la prueba:", err);
  } finally {
    await pool.end();
  }
}

test();
