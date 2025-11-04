import express from "express";
import { registrarAdmin } from "../controllers/adminController.js";

const router = express.Router();
router.post("/", registrarAdmin);

export default router;
