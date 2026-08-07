import bcrypt from "bcryptjs";
import { 
  crearUsuario, 
  buscarUsuarioPorCorreo, 
  listarUsuarios as modelListar, 
  buscarUsuarioPorId, 
  eliminarUsuario as modelEliminar,
  actualizarUsuario as modelActualizar,
  guardarTokenRecuperacion,
  buscarUsuarioPorToken,
  limpiarTokenRecuperacion
} from "../models/usuariosModel.js";
import crypto from "crypto";
import { enviarCorreoRecuperacion } from "../services/emailService.js";

/* registro */
export const registrarUsuario = async (req, res) => {
  const { nombre, correo, password } = req.body;

  if (!nombre || !correo || !password) {
    return res.status(400).json({
      success: false,
      error: "Faltan datos: nombre, correo o contraseña",
    });
  }

  try {
    const usuarioExistente = await buscarUsuarioPorCorreo(correo);

    if (usuarioExistente) {
      return res.status(409).json({
        success: false,
        error: "El correo ya está registrado",
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const nuevoUsuario = await crearUsuario({
      nombre,
      correo,
      password: passwordHash,
    });

    res.status(201).json({
      success: true,
      mensaje: "Usuario registrado correctamente",
      usuario: {
        id: nuevoUsuario.id,
        nombre: nuevoUsuario.nombre,
        correo: nuevoUsuario.correo,
        es_admin: nuevoUsuario.es_admin,
      },
    });
  } catch (error) {
    console.error("Error al registrar usuario:", error);

    res.status(500).json({
      success: false,
      error: "Error interno del servidor",
    });
  }
};

/*login*/
export const loginUsuario = async (req, res) => {
  const { correo, password } = req.body;

  if (!correo || !password) {
    return res.status(400).json({
      success: false,
      error: "Faltan datos: correo o contraseña",
    });
  }

  try {
    const usuario = await buscarUsuarioPorCorreo(correo);

    if (!usuario) {
      return res.status(401).json({
        success: false,
        error: "Credenciales inválidas",
      });
    }

    const coincide = await bcrypt.compare(password, usuario.password);

    if (!coincide) {
      return res.status(401).json({
        success: false,
        error: "Credenciales inválidas",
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
  } catch (error) {
    console.error("Error al iniciar sesión:", error);

    res.status(500).json({
      success: false,
      error: "Error interno del servidor",
    });
  }
};

/* Listar Usuarios (Admin) */
export const listarUsuarios = async (req, res) => {
  const adminId = req.query.adminId || req.body.adminId;

  if (!adminId) {
    return res.status(401).json({ success: false, error: "Identificación de administrador requerida" });
  }

  try {
    // Verificar si el que solicita es admin
    const requester = await buscarUsuarioPorId(adminId);
    if (!requester || !requester.es_admin) {
      return res.status(403).json({ success: false, error: "No tienes permisos de administrador para esta acción" });
    }

    const usuarios = await modelListar();
    res.json({ success: true, usuarios });
  } catch (error) {
    console.error("Error al listar usuarios:", error);
    res.status(500).json({ success: false, error: "Error al listar usuarios" });
  }
};

/* Eliminar Usuario (Admin) */
export const eliminarUsuario = async (req, res) => {
  const { id } = req.params;
  const adminId = req.query.adminId || req.body.adminId; // Recuperar adminId de query o body

  if (!adminId) {
    return res.status(401).json({ success: false, error: "Identificación de administrador requerida" });
  }

  try {
    // Verificar si el que solicita es admin
    const requester = await buscarUsuarioPorId(adminId);
    if (!requester || !requester.es_admin) {
      return res.status(403).json({ success: false, error: "No tienes permisos de administrador para esta acción" });
    }

    const eliminado = await modelEliminar(id);
    if (!eliminado) {
      return res.status(404).json({ success: false, error: "Usuario no encontrado" });
    }

    res.json({ 
      success: true, 
      mensaje: "Usuario eliminado correctamente y sus boletos han sido liberados", 
      usuario: { id: eliminado.id, nombre: eliminado.nombre } 
    });
  } catch (error) {
    console.error("❌ Error CRÍTICO en eliminarUsuario:", error);
    res.status(500).json({ 
      success: false, 
      error: "Error interno al eliminar usuario",
      detalle: error.message 
    });
  }
};

/* Actualizar Usuario (Admin) */
export const actualizarUsuario = async (req, res) => {
  const { id } = req.params;
  const { adminId, nombre, correo, es_admin, password } = req.body;

  if (!adminId) {
    return res.status(401).json({ success: false, error: "Identificación de administrador requerida" });
  }

  try {
    // Verificar si el que solicita es admin
    const requester = await buscarUsuarioPorId(adminId);
    if (!requester || !requester.es_admin) {
      return res.status(403).json({ success: false, error: "No tienes permisos de administrador para esta acción" });
    }

    let passwordHash = undefined;
    if (password && password.trim() !== "") {
      passwordHash = await bcrypt.hash(password, 10);
    }

    const actualizado = await modelActualizar(id, { 
      nombre, 
      correo, 
      es_admin, 
      password: passwordHash 
    });
    if (!actualizado) {
      return res.status(404).json({ success: false, error: "Usuario no encontrado" });
    }

    res.json({ 
      success: true, 
      mensaje: "Usuario actualizado correctamente", 
      usuario: actualizado 
    });
  } catch (error) {
    console.error("❌ Error CRÍTICO en actualizarUsuario:", error);
    res.status(500).json({ 
      success: false, 
      error: "Error interno al actualizar usuario",
      detalle: error.message 
    });
  }
};
/* Obtener Usuario por ID (Admin o el propio usuario) */
export const obtenerUsuario = async (req, res) => {
  const { id } = req.params;

  try {
    const usuario = await buscarUsuarioPorId(id);
    if (!usuario) {
      return res.status(404).json({ success: false, error: "Usuario no encontrado" });
    }

    res.json({ success: true, usuario });
  } catch (error) {
    console.error("Error en obtenerUsuario:", error);
    res.status(500).json({ success: false, error: "Error interno al obtener usuario" });
  }
};

/* Olvidé mi contraseña */
export const forgotPassword = async (req, res) => {
  const { correo } = req.body;
  if (!correo) {
    return res.status(400).json({ success: false, error: "Correo es requerido" });
  }

  try {
    const usuario = await buscarUsuarioPorCorreo(correo);
    if (!usuario) {
      // Retornar éxito igual para no revelar qué correos existen
      return res.json({ success: true, mensaje: "Si el correo existe, recibirás un enlace." });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiracion = new Date(Date.now() + 3600000); // 1 hora
    
    await guardarTokenRecuperacion(correo, token, expiracion);
    
    const enviado = await enviarCorreoRecuperacion(correo, token);
    
    if (!enviado) {
      return res.status(500).json({ success: false, error: "Error al enviar el correo" });
    }
    
    res.json({ success: true, mensaje: "Si el correo existe, recibirás un enlace." });
  } catch (error) {
    console.error("Error en forgotPassword:", error);
    res.status(500).json({ success: false, error: "Error interno" });
  }
};

/* Restablecer contraseña */
export const resetPassword = async (req, res) => {
  const { token, password } = req.body;
  if (!token || !password) {
    return res.status(400).json({ success: false, error: "Token y contraseña son requeridos" });
  }

  try {
    const usuario = await buscarUsuarioPorToken(token);
    if (!usuario) {
      return res.status(400).json({ success: false, error: "El token es inválido o ha expirado" });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    
    // Actualizar contraseña
    await modelActualizar(usuario.id, { password: passwordHash });
    
    // Limpiar token
    await limpiarTokenRecuperacion(usuario.id);
    
    res.json({ success: true, mensaje: "Contraseña actualizada exitosamente" });
  } catch (error) {
    console.error("Error en resetPassword:", error);
    res.status(500).json({ success: false, error: "Error interno" });
  }
};
