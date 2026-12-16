// Usage (from the backend folder): node scripts/seed.js
// Creates 10 test users x 5,000 expenses = 50,000 expenses in the "spendsense" database.
const dns = require("dns");
dns.setServers(["8.8.8.8", "1.1.1.1"]);
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Expense = require("../models/Expense");

const USERS = 10;
const PER_USER = 5000;
const CATEGORIES = ["Food", "Transport", "Shopping", "Bills", "Health", "Entertainment", "Other"];

const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

async function main() {
    await mongoose.connect(process.env.MONGO_URI);
    const dbName = mongoose.connection.name;
    if (dbName !== "spendsense") {
        console.error(`Refusing to run: connected to database "${dbName}", expected "spendsense".`);
        await mongoose.disconnect();
        process.exit(1);
    }
    console.log(`Connected to database: ${dbName}`);

    // remove any earlier seed data (only users with @bench.test emails)
    const oldUsers = await User.find({ email: /@bench\.test$/ }).select("_id");
    const oldIds = oldUsers.map((u) => u._id);
    if (oldIds.length > 0) {
        await Expense.deleteMany({ userId: { $in: oldIds } });
        await User.deleteMany({ _id: { $in: oldIds } });
        console.log(`Removed ${oldIds.length} old seed users and their expenses`);
    }

    const password = await bcrypt.hash("password123", 10);
    const users = [];
    for (let i = 1; i <= USERS; i++) {
        users.push(
            await User.create({ name: `Bench User ${i}`, email: `seed${i}@bench.test`, password })
        );
    }

    const now = Date.now();
    const twoYears = 2 * 365 * 24 * 60 * 60 * 1000;
    const startedAt = Date.now();

    for (const user of users) {
        const docs = [];
        for (let i = 0; i < PER_USER; i++) {
            docs.push({
                userId: user._id,
                title: `Expense ${i + 1}`,
                amount: rand(10, 5000),
                category: CATEGORIES[rand(0, CATEGORIES.length - 1)],
                date: new Date(now - Math.random() * twoYears),
                description: "",
            });
        }
        await Expense.insertMany(docs);
        console.log(`Inserted ${PER_USER} expenses for ${user.email}`);
    }

    const total = await Expense.countDocuments({ userId: { $in: users.map((u) => u._id) } });
    console.log(`\nDone. ${total} seeded expenses in ${((Date.now() - startedAt) / 1000).toFixed(1)} s`);
    console.log("Target user for the benchmark: seed1@bench.test");

    await mongoose.disconnect();
}

main().catch(async (err) => {
    console.error("Seed failed:", err.message);
    await mongoose.disconnect();
    process.exit(1);
});