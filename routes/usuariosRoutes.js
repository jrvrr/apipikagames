import express from "express";
import { registrarUsuario, loginUsuario, listarUsuarios, eliminarUsuario, actualizarUsuario, obtenerUsuario } from "../controllers/usuariosController.js";

const router = express.Router();

router.post("/register", registrarUsuario);
router.post("/login", loginUsuario);
router.get("/", listarUsuarios);
router.get("/listar", listarUsuarios);
router.get("/:id", obtenerUsuario);
router.delete("/:id", eliminarUsuario);
router.put("/:id", actualizarUsuario);

export default router;
