import bcrypt from "bcryptjs";
import { crearUsuario, buscarUsuarioPorCorreo } from "../models/usuariosModel.js";

/**
 * 🧾 Registro de usuario
 */
export const registrarUsuario = async (req, res) => {
  const { nombre, correo, contraseña } = req.body;

  if (!nombre || !correo || !contraseña) {
    return res.status(400).json({
      success: false,
      error: "Faltan datos: nombre, correo o contraseña",
    });
  }

  try {
    const usuarioExistente = await buscarUsuarioPorCorreo(correo);

    if (usuarioExistente) {
      return res.status(400).json({
        success: false,
        error: "El correo ya está registrado. Por favor inicia sesión.",
      });
    }

    const nuevoUsuario = await crearUsuario({ nombre, correo, contraseña });
    res.status(201).json({
      success: true,
      mensaje: "Usuario registrado correctamente.",
      usuario: nuevoUsuario,
    });
  } catch (error) {
    console.error("❌ Error al registrar usuario:", error);
    res.status(500).json({
      success: false,
      error: "Error al registrar usuario",
      detalle: error.message,
    });
  }
};

/**
 * 🔑 Inicio de sesión
 */
export const loginUsuario = async (req, res) => {
  const { correo, contraseña } = req.body;

  if (!correo || !contraseña) {
    return res.status(400).json({
      success: false,
      error: "Faltan datos: correo o contraseña",
    });
  }

  try {
    const usuario = await buscarUsuarioPorCorreo(correo);

    if (!usuario) {
      return res.status(404).json({
        success: false,
        error: "Usuario no encontrado",
      });
    }

    const coincide = await bcrypt.compare(contraseña, usuario.password);

    if (!coincide) {
      return res.status(401).json({
        success: false,
        error: "Contraseña incorrecta",
      });
    }

    res.json({
      success: true,
      mensaje: "Inicio de sesión exitoso",
      usuario: {
        id: usuario.id,
        nombre: usuario.nombre,
        correo: usuario.correo,
        es_admin: usuario.es_admin,
      },
    });
  } 

  
  catch (error) {
    console.error("❌ Error al iniciar sesión:", error);
    res.status(500).json({
      success: false,
      error: "Error al iniciar sesión",
      detalle: error.message,
    });
  }
};
