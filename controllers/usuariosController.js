import bcrypt from "bcryptjs";
import { crearUsuario, buscarUsuarioPorCorreo,} from "../models/usuariosModel.js";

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
