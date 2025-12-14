import express from "express";
import cors from "cors";
import usuariosRoutes from "./routes/usuariosRoutes.js";

const app = express();

app.use(cors({
  origin: "*",
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(express.json());

// rutas
app.use("/", usuariosRoutes);

// soporte explícito OPTIONS
app.options("*", (req, res) => res.sendStatus(200));

export default app;
