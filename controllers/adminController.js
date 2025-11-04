import { createAdmin } from "../models/adminModel.js";

export const registrarAdmin = async (req, res) => {
  const { nombre, correo } = req.body;
  try {
    const admin = await createAdmin(nombre, correo);
    res.json({ success: true, admin });
  } catch (error) {
    res.status(500).json({ error: "Error al crear admin" });
  }
};
