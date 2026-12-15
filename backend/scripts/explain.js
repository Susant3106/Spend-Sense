// Usage (from the backend folder): node scripts/explain.js
// Measures: Expense.find({userId}).sort({date:-1}).limit(20) with explain("executionStats").
const dns = require("dns");
dns.setServers(["8.8.8.8", "1.1.1.1"]);
require("dotenv").config();
const mongoose = require("mongoose");
const User = require("../models/User");
const Expense = require("../models/Expense");

const RUNS = 4; // the first run is a warm-up and is ignored

const median = (numbers) => {
    const sorted = [...numbers].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
};

async function main() {
    await mongoose.connect(process.env.MONGO_URI);
    if (mongoose.connection.name !== "spendsense") {
        console.error(`Refusing to run: connected to "${mongoose.connection.name}", expected "spendsense".`);
        await mongoose.disconnect();
        process.exit(1);
    }

    const target = await User.findOne({ email: "seed1@bench.test" });
    if (!target) {
        console.error("Target user not found. Run: node scripts/seed.js first.");
        await mongoose.disconnect();
        process.exit(1);
    }

    const total = await Expense.countDocuments({});
    const indexes = (await Expense.collection.indexes()).map((i) => i.name);
    console.log(`Expenses in collection: ${total}`);
    console.log(`Indexes on expenses:   ${indexes.join(", ")}`);
    console.log(`Query: find({ userId }).sort({ date: -1 }).limit(20)\n`);

    const times = [];
    let last;
    for (let run = 1; run <= RUNS; run++) {
        const explain = await Expense.find({ userId: target._id })
            .sort({ date: -1 })
            .limit(20)
            .explain("executionStats");

        const planText = JSON.stringify(explain.queryPlanner.winningPlan);
        const scan = planText.includes("IXSCAN") ? "IXSCAN" : planText.includes("COLLSCAN") ? "COLLSCAN" : "UNKNOWN";
        const stats = explain.executionStats;

        console.log(
            `Run ${run}${run === 1 ? " (warm-up, ignored)" : ""}: ${scan}, ` +
            `${stats.executionTimeMillis} ms, docsExamined ${stats.totalDocsExamined}, ` +
            `keysExamined ${stats.totalKeysExamined}, returned ${stats.nReturned}`
        );
        if (run > 1) times.push(stats.executionTimeMillis);
        last = { scan, stats };
    }

    console.log("\nSUMMARY");
    console.log(`Scan type: ${last.scan}`);
    console.log(`Documents examined: ${last.stats.totalDocsExamined}`);
    console.log(`Median server execution time (runs 2-${RUNS}): ${median(times)} ms`);

    await mongoose.disconnect();
}

main().catch(async (err) => {
    console.error("Explain failed:", err.message);
    await mongoose.disconnect();
    process.exit(1);
});