const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Expense = require("../models/Expense");
const protect = require("../middleware/auth");

// Only these fields may be set by the client
const ALLOWED_FIELDS = ["title", "amount", "category", "date", "description"];

// Copy only allowlisted fields from the request body
const pickAllowed = (body) => {
  const picked = {};
  for (const key of ALLOWED_FIELDS) {
    if (body[key] !== undefined) {
      picked[key] = body[key];
    }
  }
  return picked;
};

// Bad input gets a 400, anything else is a 500
const sendError = (res, error) => {
  if (error.name === "ValidationError" || error.name === "CastError") {
    return res.status(400).json({ message: error.message });
  }
  return res.status(500).json({ message: "Server error" });
};

// @route   POST /api/expenses
// @desc    Add a new expense
// @access  Private
router.post("/", protect, async (req, res) => {
  try {
    const { title, amount, category, date, description } = req.body;

    const expense = await Expense.create({
      userId: req.user.id,
      title,
      amount,
      category,
      date: date || Date.now(),
      description,
    });

    res.status(201).json({
      message: "Expense added successfully",
      expense,
    });
  } catch (error) {
    sendError(res, error);
  }
});

// @route   GET /api/expenses?page=1&limit=20&category=Food
// @desc    Get one page of the user's expenses, newest first
// @access  Private
router.get("/", protect, async (req, res) => {
  try {
    const { category } = req.query;

    // page defaults to 1, limit defaults to 20 and is capped at 100
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const skip = (page - 1) * limit;

    const filter = { userId: req.user.id };
    if (typeof category === "string" && category) {
      filter.category = category;
    }

    const [expenses, total] = await Promise.all([
      Expense.find(filter).sort({ date: -1 }).skip(skip).limit(limit),
      Expense.countDocuments(filter),
    ]);

    res.status(200).json({
      expenses,
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    });
  } catch (error) {
    sendError(res, error);
  }
});

// @route   PUT /api/expenses/:id
// @desc    Update an expense (allowlisted fields only)
// @access  Private
router.put("/:id", protect, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Expense not found" });
    }

    const updates = pickAllowed(req.body);
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "No valid fields to update" });
    }

    // ownership check and update in a single query
    const expense = await Expense.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      updates,
      { returnDocument: "after", runValidators: true }
    );

    if (!expense) {
      return res.status(404).json({ message: "Expense not found" });
    }

    res.status(200).json({
      message: "Expense updated successfully",
      expense,
    });
  } catch (error) {
    sendError(res, error);
  }
});

// @route   DELETE /api/expenses/:id
// @desc    Delete an expense
// @access  Private
router.delete("/:id", protect, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Expense not found" });
    }

    const expense = await Expense.findOneAndDelete({
      _id: req.params.id,
      userId: req.user.id,
    });

    if (!expense) {
      return res.status(404).json({ message: "Expense not found" });
    }

    res.status(200).json({ message: "Expense deleted successfully" });
  } catch (error) {
    sendError(res, error);
  }
});

// @route   GET /api/expenses/summary/monthly
// @desc    Get total expenses grouped by month
// @access  Private
router.get("/summary/monthly", protect, async (req, res) => {
  try {
    const summary = await Expense.aggregate([
      { $match: { userId: mongoose.Types.ObjectId.createFromHexString(req.user.id) } },
      {
        $group: {
          _id: {
            year: { $year: "$date" },
            month: { $month: "$date" },
          },
          totalAmount: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { "_id.year": -1, "_id.month": -1 } },
    ]);

    const months = [
      "", "January", "February", "March", "April",
      "May", "June", "July", "August", "September",
      "October", "November", "December",
    ];

    const formatted = summary.map((item) => ({
      month: months[item._id.month],
      year: item._id.year,
      totalAmount: item.totalAmount,
      expenseCount: item.count,
    }));

    res.status(200).json({ summary: formatted });
  } catch (error) {
    sendError(res, error);
  }
});

// @route   GET /api/expenses/summary/category
// @desc    Get total expenses grouped by category
// @access  Private
router.get("/summary/category", protect, async (req, res) => {
  try {
    const { month, year } = req.query;

    const matchFilter = {
      userId: mongoose.Types.ObjectId.createFromHexString(req.user.id),
    };

    if (month && year) {
      matchFilter.date = {
        $gte: new Date(year, month - 1, 1),
        $lt: new Date(year, month, 1),
      };
    }

    const summary = await Expense.aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: "$category",
          totalAmount: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { totalAmount: -1 } },
    ]);

    const formatted = summary.map((item) => ({
      category: item._id,
      totalAmount: item.totalAmount,
      expenseCount: item.count,
    }));

    res.status(200).json({ summary: formatted });
  } catch (error) {
    sendError(res, error);
  }
});

module.exports = router;