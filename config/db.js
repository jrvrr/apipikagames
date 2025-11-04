import pkg from "pg";
import dotenv from "dotenv";
import dns from "dns";

dotenv.config();

const { Pool } = pkg;

dns.setDefaultResultOrder("ipv4first");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
});

export default pool;
