const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Budget = require("../models/Budget");
const Expense = require("../models/Expense");
const protect = require("../middleware/auth");

// Bad input gets a 400, anything else is a 500
const sendError = (res, error) => {
  if (error.name === "ValidationError" || error.name === "CastError") {
    return res.status(400).json({ message: error.message });
  }
  console.error("Budget error:", error.message);
  return res.status(500).json({ message: "Server error" });
};

// @route   GET /api/budgets?month=12&year=2026
// @desc    Each budget with spent / remaining for a month (default: current month)
// @access  Private
router.get("/", protect, async (req, res) => {
  try {
    const now = new Date();
    const month = req.query.month === undefined ? now.getUTCMonth() + 1 : Number(req.query.month);
    const year = req.query.year === undefined ? now.getUTCFullYear() : Number(req.query.year);

    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ message: "Invalid month or year" });
    }

    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 1));
    const userId = mongoose.Types.ObjectId.createFromHexString(req.user.id);

    const [budgets, spentRows] = await Promise.all([
      Budget.find({ userId }).sort({ category: 1 }),
      // total spent per category in that month, computed in the database
      Expense.aggregate([
        { $match: { userId, date: { $gte: start, $lt: end } } },
        { $group: { _id: "$category", spent: { $sum: "$amount" } } },
      ]),
    ]);

    const spentByCategory = {};
    spentRows.forEach((row) => {
      spentByCategory[row._id] = row.spent;
    });

    const result = budgets.map((b) => {
      const spent = spentByCategory[b.category] || 0;
      return {
        category: b.category,
        monthlyLimit: b.monthlyLimit,
        spent,
        remaining: b.monthlyLimit - spent,
        percentUsed: Math.round((spent / b.monthlyLimit) * 100),
        overBudget: spent > b.monthlyLimit,
      };
    });

    res.status(200).json({ month, year, budgets: result });
  } catch (error) {
    sendError(res, error);
  }
});

// @route   PUT /api/budgets
// @desc    Create or update the monthly limit for a category
// @access  Private
router.put("/", protect, async (req, res) => {
  try {
    const { category, monthlyLimit } = req.body || {};

    if (typeof category !== "string" || !Budget.schema.path("category").enumValues.includes(category)) {
      return res.status(400).json({ message: "Invalid category" });
    }

    const limit = Number(monthlyLimit);
    if (!Number.isFinite(limit)) {
      return res.status(400).json({ message: "Monthly limit must be a number" });
    }

    const budget = await Budget.findOneAndUpdate(
      { userId: req.user.id, category },
      { monthlyLimit: limit },
      { returnDocument: "after", upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    res.status(200).json({ message: "Budget saved", budget });
  } catch (error) {
    sendError(res, error);
  }
});

// @route   DELETE /api/budgets/:category
// @desc    Remove the budget for a category
// @access  Private
router.delete("/:category", protect, async (req, res) => {
  try {
    const budget = await Budget.findOneAndDelete({
      userId: req.user.id,
      category: req.params.category,
    });

    if (!budget) {
      return res.status(404).json({ message: "Budget not found" });
    }

    res.status(200).json({ message: "Budget deleted" });
  } catch (error) {
    sendError(res, error);
  }
});

module.exports = router;
