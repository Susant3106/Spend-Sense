process.env.JWT_SECRET = "test-secret";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../app");
const Expense = require("../models/Expense");

let mongo;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "6.0.14" } });
  await mongoose.connect(mongo.getUri());
}, 300000);

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const name in collections) {
    await collections[name].deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

// ---------- helpers ----------
const register = (email, password = "password123") =>
  request(app).post("/api/auth/register").send({ name: "Test User", email, password });

// register a fresh user and return their token and id
const newUser = async (email) => {
  const res = await register(email);
  return { token: res.body.token, id: res.body.user.id };
};

const authed = (token) => ({ Authorization: `Bearer ${token}` });

const addExpense = (token, data = {}) =>
  request(app)
    .post("/api/expenses")
    .set(authed(token))
    .send({ title: "Lunch", amount: 200, category: "Food", ...data });

// ---------- auth ----------
describe("auth", () => {
  test("1. register succeeds and the response has no password", async () => {
    const res = await register("a@test.com");

    expect(res.status).toBe(201);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe("a@test.com");
    expect(JSON.stringify(res.body)).not.toContain("password");
  });

  test("2. register rejects bad input and duplicate emails (any letter case)", async () => {
    const shortPassword = await register("short@test.com", "123");
    expect(shortPassword.status).toBe(400);

    const badEmail = await register("not-an-email");
    expect(badEmail.status).toBe(400);

    await register("dup@test.com");
    const duplicate = await register("DUP@Test.com");
    expect(duplicate.status).toBe(400);
  });

  test("3. login: wrong password returns 400, correct password returns 200 and a token", async () => {
    await register("login@test.com", "password123");

    const wrong = await request(app)
      .post("/api/auth/login")
      .send({ email: "login@test.com", password: "wrong-password" });
    expect(wrong.status).toBe(400);

    const ok = await request(app)
      .post("/api/auth/login")
      .send({ email: "login@test.com", password: "password123" });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeDefined();
  });

  test("4. reading expenses without a token returns 401", async () => {
    const res = await request(app).get("/api/expenses");
    expect(res.status).toBe(401);
  });
});

// ---------- expenses ----------
describe("expenses", () => {
  test("5. a user's list contains only their own expenses", async () => {
    const a = await newUser("a5@test.com");
    const b = await newUser("b5@test.com");

    await addExpense(a.token, { title: "A one" });
    await addExpense(a.token, { title: "A two" });
    await addExpense(b.token, { title: "B one" });

    const listA = await request(app).get("/api/expenses").set(authed(a.token));
    expect(listA.status).toBe(200);
    expect(listA.body.total).toBe(2);
    listA.body.expenses.forEach((e) => expect(e.userId).toBe(a.id));

    const listB = await request(app).get("/api/expenses").set(authed(b.token));
    expect(listB.body.total).toBe(1);
  });

  test("6. user B cannot update or delete user A's expense (404)", async () => {
    const a = await newUser("a6@test.com");
    const b = await newUser("b6@test.com");

    const created = await addExpense(a.token, { title: "Private" });
    const id = created.body.expense._id;

    const update = await request(app)
      .put(`/api/expenses/${id}`)
      .set(authed(b.token))
      .send({ title: "Hacked" });
    expect(update.status).toBe(404);

    const remove = await request(app).delete(`/api/expenses/${id}`).set(authed(b.token));
    expect(remove.status).toBe(404);

    // the expense is unchanged and still exists
    const stored = await Expense.findById(id);
    expect(stored.title).toBe("Private");
  });

  test("7. update ignores userId and fields outside the allowlist", async () => {
    const a = await newUser("a7@test.com");
    const b = await newUser("b7@test.com");

    const created = await addExpense(a.token, { title: "Original" });
    const id = created.body.expense._id;

    const update = await request(app)
      .put(`/api/expenses/${id}`)
      .set(authed(a.token))
      .send({ title: "Changed", userId: b.id });
    expect(update.status).toBe(200);
    expect(update.body.expense.title).toBe("Changed");

    // the owner did not change
    const stored = await Expense.findById(id);
    expect(String(stored.userId)).toBe(a.id);

    // a body with only a forbidden field changes nothing and is rejected
    const onlyForbidden = await request(app)
      .put(`/api/expenses/${id}`)
      .set(authed(a.token))
      .send({ userId: b.id });
    expect(onlyForbidden.status).toBe(400);
  });

  test("8. pagination returns the right slice and caps limit at 100", async () => {
    const a = await newUser("a8@test.com");

    const docs = [];
    for (let i = 0; i < 25; i++) {
      docs.push({
        userId: a.id,
        title: `Expense ${i}`,
        amount: 10 + i,
        category: "Food",
        date: new Date(Date.now() - i * 1000),
      });
    }
    await Expense.insertMany(docs);

    const page2 = await request(app).get("/api/expenses?page=2&limit=10").set(authed(a.token));
    expect(page2.status).toBe(200);
    expect(page2.body.expenses).toHaveLength(10);
    expect(page2.body.page).toBe(2);
    expect(page2.body.limit).toBe(10);
    expect(page2.body.total).toBe(25);
    expect(page2.body.pages).toBe(3);

    const page3 = await request(app).get("/api/expenses?page=3&limit=10").set(authed(a.token));
    expect(page3.body.expenses).toHaveLength(5);

    const capped = await request(app).get("/api/expenses?limit=1000").set(authed(a.token));
    expect(capped.body.limit).toBe(100);
  });
});

// ---------- budgets ----------
describe("budgets", () => {
  test("9. budgets report spent, remaining and over-budget from the user's expenses", async () => {
    const a = await newUser("a9@test.com");

    await addExpense(a.token, { amount: 300, category: "Food" });
    await addExpense(a.token, { amount: 400, category: "Food" });

    const foodBudget = await request(app)
      .put("/api/budgets")
      .set(authed(a.token))
      .send({ category: "Food", monthlyLimit: 500 });
    expect(foodBudget.status).toBe(200);

    await request(app)
      .put("/api/budgets")
      .set(authed(a.token))
      .send({ category: "Transport", monthlyLimit: 1000 });

    const invalid = await request(app)
      .put("/api/budgets")
      .set(authed(a.token))
      .send({ category: "NotACategory", monthlyLimit: 100 });
    expect(invalid.status).toBe(400);

    const res = await request(app).get("/api/budgets").set(authed(a.token));
    expect(res.status).toBe(200);

    const food = res.body.budgets.find((b) => b.category === "Food");
    expect(food.spent).toBe(700);
    expect(food.remaining).toBe(-200);
    expect(food.percentUsed).toBe(140);
    expect(food.overBudget).toBe(true);

    const transport = res.body.budgets.find((b) => b.category === "Transport");
    expect(transport.spent).toBe(0);
    expect(transport.remaining).toBe(1000);
    expect(transport.overBudget).toBe(false);
  });

  test("10. budgets are private: user B sees none of A's budgets and cannot delete them", async () => {
    const a = await newUser("a10@test.com");
    const b = await newUser("b10@test.com");

    await request(app)
      .put("/api/budgets")
      .set(authed(a.token))
      .send({ category: "Food", monthlyLimit: 500 });

    const listB = await request(app).get("/api/budgets").set(authed(b.token));
    expect(listB.status).toBe(200);
    expect(listB.body.budgets).toHaveLength(0);

    const removeB = await request(app).delete("/api/budgets/Food").set(authed(b.token));
    expect(removeB.status).toBe(404);

    // A's budget is still there
    const listA = await request(app).get("/api/budgets").set(authed(a.token));
    expect(listA.body.budgets).toHaveLength(1);
  });
});