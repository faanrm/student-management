import express, { response } from "express";
import cors from "cors";
import { initDb, pool } from "./config/db";
const app = express();
const port = process.env.PORT || 5200;
app.use(cors());
app.use(express.json());

app.get("/api/students", async (_req, res) => {
  try {
    const resp = await pool.query(
      "SELECT * FROM students WHERE deleted_at is NULL ORDER BY updated_at DESC",
    );
    res.json(resp.rows);
  } catch (error) {
    res.status(500).json({ error: "Server Error" });
  }
});
app.delete("/api/students/:id", async (_req, res) => {
  const { id } = _req.params;
  try {
    const result = await pool.query(
      `UPDATE students SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`,
      [id],
    );
    if (result.rowCount === 0) {
      res.status(404).json({ msg: "ID not found" });
      return;
    }
    res.json({ msg: "Student deleted" });
  } catch (error) {
    res.status(500).json({ msg: "Server Error" });
  }
});

app.post("/api/students", async (req, res) => {
  const { id, first_name, last_name, email, major, updated_at } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO students (id, first_name, last_name, email, major, updated_at)
           VALUES ($1, $2, $3, $4, $5, COALESCE($6, NOW()))
           ON CONFLICT (id) DO UPDATE SET
             first_name = EXCLUDED.first_name,
             last_name = EXCLUDED.last_name,
             email = EXCLUDED.email,
             major = EXCLUDED.major,
             updated_at = EXCLUDED.updated_at,
             deleted_at = NULL
           RETURNING *`,
      [id, first_name, last_name, email, major, updated_at],
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ msg: "Server Error" });
  }
});

app.put("/api/students/:id", async (req, res) => {
  const { id } = req.params;
  const { first_name, last_name, email, major } = req.body;
  try {
    const result = await pool.query(
      `UPDATE students
           SET first_name = $1, last_name = $2, email = $3, major = $4, updated_at = NOW()
           WHERE id = $5 AND deleted_at IS NULL
           RETURNING *`,
      [first_name, last_name, email, major, id],
    );
    if (result.rowCount === 0) {
      res.status(404).json({ msg: "Student not found" });
      return;
    }
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ msg: "Server Error" });
  }
});
initDb().then(() => {
  app.listen(port, () => {
    console.log(`Server running on port:${port}`);
  });
});
