import pool from "../config/db.js";
import bcrypt from "bcryptjs";

/**
 * 🧩 Crear nuevo usuario
 */
export const crearUsuario = async ({ nombre, correo, contraseña }) => {
  // Encriptar la contraseña antes de guardar
  const hashedPassword = await bcrypt.hash(contraseña, 10);

  const query = `
    INSERT INTO users (nombre, correo, password, es_admin, created_at)
    VALUES ($1, $2, $3, false, NOW())
    RETURNING id, nombre, correo, es_admin;
  `;

  const values = [nombre, correo, hashedPassword];
  const { rows } = await pool.query(query, values);
  return rows[0];
};

/**
 * 🔍 Buscar usuario por correo
 */
export const buscarUsuarioPorCorreo = async (correo) => {
  const query = "SELECT * FROM users WHERE correo = $1";
  const { rows } = await pool.query(query, [correo]);
  return rows[0]; // Devuelve el usuario o undefined
};

/**
 * 🔍 Buscar usuario por ID
 */
export const buscarUsuarioPorId = async (id) => {
  const query = `
    SELECT id, nombre, correo, es_admin
    FROM users
    WHERE id = $1;
  `;
  const { rows } = await pool.query(query, [id]);
  return rows[0];
};

/**
 * 🔄 Verificar si un correo ya está registrado
 */
export const correoExiste = async (correo) => {
  const query = "SELECT COUNT(*) FROM users WHERE correo = $1";
  const { rows } = await pool.query(query, [correo]);
  return Number(rows[0].count) > 0;
};
