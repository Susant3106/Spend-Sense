import { useEffect, useState } from "react";
import API from "../api/axios";
import { toast } from "react-toastify";

const CATEGORIES = ["Food","Transport","Shopping","Bills","Health","Entertainment","Other"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const Budgets = () => {
  const [budgets, setBudgets] = useState([]);
  const [month, setMonth] = useState(0);
  const [year, setYear] = useState(0);
  const [category, setCategory] = useState("Food");
  const [limit, setLimit] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchBudgets = async () => {
    try {
      const { data } = await API.get("/budgets");
      setBudgets(data.budgets);
      setMonth(data.month);
      setYear(data.year);
    } catch (err) {
      toast.error("Failed to load budgets");
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchBudgets(); }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await API.put("/budgets", { category, monthlyLimit: limit });
      toast.success("Budget saved!");
      setLimit("");
      fetchBudgets();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not save budget");
    }
  };

  const handleDelete = async (cat) => {
    if (!window.confirm(`Remove the ${cat} budget?`)) return;
    try {
      await API.delete(`/budgets/${cat}`);
      toast.success("Budget removed");
      fetchBudgets();
    } catch (err) {
      toast.error("Delete failed");
    }
  };

  return (
    <div style={styles.container}>
      <h2 style={styles.heading}>🎯 Monthly Budgets</h2>

      {/* Set a budget */}
      <form onSubmit={handleSave} style={styles.form}>
        <select style={styles.input} value={category}
          onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <input style={styles.input} type="number" min="1"
          placeholder="Monthly limit (₹)" value={limit}
          onChange={(e) => setLimit(e.target.value)} required />
        <button style={styles.btn} type="submit">Save Budget</button>
      </form>

      <h3 style={styles.subHeading}>
        {month ? `${MONTH_NAMES[month - 1]} ${year}` : "This month"}
      </h3>

      {loading ? <p>Loading...</p> : (
        <div>
          {budgets.length === 0 && (
            <p style={styles.empty}>No budgets yet. Set one above!</p>
          )}
          {budgets.map((b) => (
            <div key={b.category} style={styles.card}>
              <div style={styles.cardTop}>
                <strong>{b.category}</strong>
                <button style={styles.deleteBtn} onClick={() => handleDelete(b.category)}>🗑️</button>
              </div>
              <div style={styles.barBackground}>
                <div
                  style={{
                    ...styles.barFill,
                    width: `${Math.min(b.percentUsed, 100)}%`,
                    backgroundColor: b.overBudget ? "#e94560" : "#2a9d8f",
                  }}
                />
              </div>
              <div style={styles.cardBottom}>
                <span>₹{b.spent} of ₹{b.monthlyLimit} ({b.percentUsed}%)</span>
                <span style={{ color: b.overBudget ? "#e94560" : "#2a9d8f", fontWeight: "bold" }}>
                  {b.overBudget
                    ? `Over by ₹${Math.abs(b.remaining)}`
                    : `₹${b.remaining} left`}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const styles = {
  container: { padding: "24px", maxWidth: "900px", margin: "0 auto" },
  heading: { color: "#1a1a2e" },
  subHeading: { color: "#1a1a2e", marginTop: "32px", marginBottom: "16px" },
  form: {
    display: "flex", flexWrap: "wrap", gap: "12px",
    backgroundColor: "white", padding: "24px",
    borderRadius: "12px", boxShadow: "0 2px 10px rgba(0,0,0,0.08)",
  },
  input: {
    flex: "1 1 200px", padding: "10px 14px",
    border: "1px solid #ddd", borderRadius: "8px", fontSize: "14px",
  },
  btn: {
    padding: "10px 24px", backgroundColor: "#e94560",
    color: "white", border: "none", borderRadius: "8px",
    cursor: "pointer", fontWeight: "bold",
  },
  empty: { color: "#888", textAlign: "center", padding: "20px" },
  card: {
    backgroundColor: "white", padding: "16px 20px", marginBottom: "12px",
    borderRadius: "12px", boxShadow: "0 2px 10px rgba(0,0,0,0.08)",
  },
  cardTop: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" },
  cardBottom: { display: "flex", justifyContent: "space-between", marginTop: "10px", fontSize: "14px" },
  barBackground: { height: "12px", backgroundColor: "#eee", borderRadius: "6px", overflow: "hidden" },
  barFill: { height: "100%", borderRadius: "6px" },
  deleteBtn: { background: "none", border: "none", cursor: "pointer", fontSize: "18px" },
};

export default Budgets;