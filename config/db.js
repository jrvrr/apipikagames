import pkg from "pg";
import dotenv from "dotenv";
import dns from "dns";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: resolve(__dirname, "../.env") });

dns.setDefaultResultOrder("ipv4first");

const { Pool } = pkg;

const dbUrl = process.env.DATABASE_URL;
console.log("DB connection target:", dbUrl ? dbUrl.replace(/:[^:@]+@/, ":***@") : "⚠️ DATABASE_URL NOT SET");

if (!dbUrl) {
  console.error("❌ FATAL: DATABASE_URL is not defined. Check .env file or Vercel environment variables.");
}

const pool = new Pool({
  connectionString: dbUrl,
  ssl: {
    rejectUnauthorized: false,
  },
  max: 5,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 20000,
});

export default pool;
