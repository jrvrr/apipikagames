import express from "express";
import { registrarUsuario, loginUsuario, listarUsuarios, eliminarUsuario } from "../controllers/usuariosController.js";

const router = express.Router();

router.post("/register", registrarUsuario);
router.post("/login", loginUsuario);
router.get("/", listarUsuarios);
router.get("/listar", listarUsuarios);
router.delete("/:id", eliminarUsuario);

export default router;
