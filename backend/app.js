const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json());

// Health checks
app.get("/", (req, res) => {
  res.json({ message: "💰 Expense Tracker API is running!" });
});
app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

// Routes
app.use("/api/auth", require("./routes/auth"));
app.use("/api/expenses", require("./routes/expenses"));
app.use("/api/budgets", require("./routes/budgets"));

module.exports = app;