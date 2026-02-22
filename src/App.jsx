import { useState, useMemo, useEffect, useRef } from "react";

const FONT_URL = "https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&family=Instrument+Serif:ital@0;1&display=swap";
const STORAGE_KEY = "cashflow_sim_v1";
const MAX_SCENARIOS = 5;

/* ═══════════════════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════════════════ */
const money = (x) => `$${Math.round(Math.abs(x)).toLocaleString("en-US")}`;
const signedMoney = (x) => x < 0 ? `-${money(x)}` : money(x);
const pct = (x) => `${x.toFixed(2)}%`;
const uid = () => Math.random().toString(36).slice(2, 9);
const sum = (arr) => arr.reduce((s, i) => s + (i.amount || 0), 0);

function fixedPI(loan, ratePct, years) {
  if (loan <= 0) return 0;
  const n = years * 12, r = ratePct / 100 / 12;
  if (r === 0) return loan / n;
  return loan * (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
}
function ioPayment(loan, ratePct) {
  if (loan <= 0) return 0;
  return loan * (ratePct / 100 / 12);
}

/* ═══════════════════════════════════════════════════════════════════
   EXPENSE CATEGORIES
   ═══════════════════════════════════════════════════════════════════ */
const CATEGORIES = [
  { key: "kids", label: "Kids", icon: "👶" },
  { key: "living", label: "Living", icon: "🏠" },
  { key: "insurance", label: "Insurance", icon: "🛡️" },
  { key: "transport", label: "Transport", icon: "🚗" },
  { key: "subscriptions", label: "Subscriptions", icon: "📱" },
  { key: "debt", label: "Debt Payments", icon: "💳" },
  { key: "savings", label: "Savings & Investments", icon: "📈" },
  { key: "pets", label: "Pets", icon: "🐾" },
  { key: "other", label: "Other", icon: "📋" },
];

const emptyExpenses = () => Object.fromEntries(CATEGORIES.map(c => [c.key, []]));

/* ═══════════════════════════════════════════════════════════════════
   DEFAULT STATE
   ═══════════════════════════════════════════════════════════════════ */
function getDefault() {
  return {
    // Mortgage
    homePrice: 0, downPayment: 0, mortgageType: "30fixed", rate: 0,
    hoa: 0, pmi: 0, taxMode: "dollar", annualTax: 0, taxRatePct: 0,
    annualInsurance: 0, addons: [],
    // Offsets
    oldMortgage: 0, stateTaxSavings: 0,
    ficaMode: "dollar", ficaDollar: 0, ficaPct: 6.2, ficaBaseSalary: 0,
    carPayoffs: [], otherOffsets: [],
    // Income & expenses
    monthlyIncome: 0,
    expenses: emptyExpenses(),
  };
}

/* ═══════════════════════════════════════════════════════════════════
   PERSISTENCE
   ═══════════════════════════════════════════════════════════════════ */
function loadScenarios() {
  try { const r = localStorage.getItem(STORAGE_KEY); return r ? JSON.parse(r) : []; } catch { return []; }
}
function saveScenarios(l) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(l)); } catch {}
}

/* ═══════════════════════════════════════════════════════════════════
   FORMATTED NUMBER INPUT (commas, clear-on-focus)
   ═══════════════════════════════════════════════════════════════════ */
function fmtCommas(n) {
  if (n === 0) return "0";
  const p = String(n).split(".");
  p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return p.join(".");
}
function stripC(s) { return s.replace(/,/g, ""); }

function NumInput({ value, onChange, style: sx }) {
  const [d, setD] = useState(fmtCommas(value));
  const [f, setF] = useState(false);
  const ref = useRef(null);

  useEffect(() => { if (!f) setD(fmtCommas(value)); }, [value, f]);

  return (
    <input ref={ref} type="text" inputMode="decimal" value={d}
      onChange={(e) => { if (/^-?[\d.,]*$/.test(e.target.value)) setD(e.target.value); }}
      onFocus={() => { setF(true); if (value === 0) setD(""); else setD(stripC(d)); setTimeout(() => ref.current?.select(), 0); }}
      onBlur={() => { setF(false); const p = parseFloat(stripC(d)); if (isNaN(p) || d.trim() === "") { onChange(0); setD("0"); } else { onChange(p); setD(fmtCommas(p)); } }}
      style={{ background: "transparent", border: "none", outline: "none", color: "#e8eaed",
        fontSize: 14, fontFamily: "'DM Sans', sans-serif", padding: "0 10px",
        width: "100%", height: "100%", ...sx }} />
  );
}

/* ═══════════════════════════════════════════════════════════════════
   UI PRIMITIVES
   ═══════════════════════════════════════════════════════════════════ */
function Field({ label, value, onChange, prefix, suffix, hint, small }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: small ? "0 0 auto" : 1 }}>
      <label style={{ fontSize: 11, fontWeight: 500, color: "#8a8f98", letterSpacing: "0.04em", textTransform: "uppercase" }}>{label}</label>
      <div style={{ display: "flex", alignItems: "center", background: "#1a1d24", borderRadius: 8, border: "1px solid #2a2e37", overflow: "hidden", height: 40 }}>
        {prefix && <span style={{ padding: "0 0 0 10px", color: "#5a5f6a", fontSize: 14 }}>{prefix}</span>}
        <NumInput value={value} onChange={onChange} />
        {suffix && <span style={{ padding: "0 10px 0 0", color: "#5a5f6a", fontSize: 13, whiteSpace: "nowrap" }}>{suffix}</span>}
      </div>
      {hint && <span style={{ fontSize: 11, color: "#555a63" }}>{hint}</span>}
    </div>
  );
}

function Toggle({ options, value, onChange }) {
  return (
    <div style={{ display: "flex", width: "100%", background: "#1a1d24", borderRadius: 8, border: "1px solid #2a2e37", overflow: "hidden" }}>
      {options.map(o => (
        <button key={o.value} onClick={() => onChange(o.value)}
          style={{ flex: 1, padding: "7px 14px", fontSize: 12, fontWeight: 500, fontFamily: "'DM Sans'",
            border: "none", cursor: "pointer", transition: "all .2s",
            background: value === o.value ? "#2c6fef" : "transparent",
            color: value === o.value ? "#fff" : "#8a8f98" }}>{o.label}</button>
      ))}
    </div>
  );
}

function DynList({ items, setItems, defaultName, addLabel }) {
  const add = () => setItems([...items, { id: uid(), name: defaultName, amount: 0 }]);
  const rm = (id) => setItems(items.filter(i => i.id !== id));
  const up = (id, k, v) => setItems(items.map(i => i.id === id ? { ...i, [k]: v } : i));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {items.map(item => (
        <div key={item.id} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input value={item.name} onChange={e => up(item.id, "name", e.target.value)}
            onFocus={e => { if (item.name === defaultName) e.target.select(); }}
            style={{ flex: 1, background: "#1a1d24", border: "1px solid #2a2e37", borderRadius: 8,
              color: "#e8eaed", fontSize: 13, fontFamily: "'DM Sans'", padding: "8px 10px", outline: "none" }} />
          <div style={{ display: "flex", alignItems: "center", background: "#1a1d24", borderRadius: 8, border: "1px solid #2a2e37", overflow: "hidden", width: 120, height: 38 }}>
            <span style={{ padding: "0 0 0 8px", color: "#5a5f6a", fontSize: 13 }}>$</span>
            <NumInput value={item.amount} onChange={v => up(item.id, "amount", v)} style={{ fontSize: 13, padding: "0 8px" }} />
          </div>
          <button onClick={() => rm(item.id)}
            style={{ background: "none", border: "none", color: "#555a63", cursor: "pointer", fontSize: 18, lineHeight: 1, padding: 4, borderRadius: 4 }}
            onMouseEnter={e => e.target.style.color = "#ef4444"} onMouseLeave={e => e.target.style.color = "#555a63"}>×</button>
        </div>
      ))}
      <button onClick={add}
        style={{ background: "none", border: "1px dashed #2a2e37", borderRadius: 8, color: "#5a7fcc",
          fontSize: 12, fontFamily: "'DM Sans'", padding: "7px 0", cursor: "pointer", marginTop: 2 }}
        onMouseEnter={e => { e.target.style.borderColor = "#5a7fcc"; e.target.style.background = "#1a1d2488"; }}
        onMouseLeave={e => { e.target.style.borderColor = "#2a2e37"; e.target.style.background = "none"; }}>+ {addLabel}</button>
    </div>
  );
}

function Sec({ title, children, open: dOpen = true, badge }) {
  const [open, setOpen] = useState(dOpen);
  return (
    <div style={{ borderBottom: "1px solid #1e2128" }}>
      <button onClick={() => setOpen(!open)}
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%",
          background: "none", border: "none", color: "#c0c4cc", cursor: "pointer",
          padding: "14px 0", fontSize: 13, fontWeight: 600, fontFamily: "'DM Sans'",
          letterSpacing: "0.03em", textTransform: "uppercase" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {title}
          {badge > 0 && <span style={{ fontSize: 11, fontWeight: 500, color: "#8a8f98", background: "#1a1d24",
            padding: "2px 7px", borderRadius: 10, textTransform: "none", letterSpacing: 0 }}>{money(badge)}/mo</span>}
        </span>
        <span style={{ fontSize: 11, color: "#555a63", transform: open ? "rotate(180deg)" : "rotate(0deg)", transition: "transform .2s" }}>▼</span>
      </button>
      {open && <div style={{ paddingBottom: 16, display: "flex", flexDirection: "column", gap: 12 }}>{children}</div>}
    </div>
  );
}

function KPI({ label, value, sub, accent }) {
  return (
    <div style={{ flex: 1, background: "#13151a", borderRadius: 12, border: "1px solid #1e2128",
      padding: "18px 20px", display: "flex", flexDirection: "column", gap: 5, minWidth: 160 }}>
      <span style={{ fontSize: 10, fontWeight: 500, color: "#6b7080", letterSpacing: "0.05em", textTransform: "uppercase" }}>{label}</span>
      <span style={{ fontSize: 26, fontWeight: 700, fontFamily: "'Instrument Serif', serif",
        color: accent || "#e8eaed", letterSpacing: "-0.02em", lineHeight: 1.1 }}>{value}</span>
      {sub && <span style={{ fontSize: 11, color: "#555a63" }}>{sub}</span>}
    </div>
  );
}

function Row({ label, amount, highlight, green, red }) {
  const col = highlight ? "#e8eaed" : green ? "#3dd68c" : red ? "#ef6b4a" : "#c0c4cc";
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid #1a1d24" }}>
      <span style={{ fontSize: 13, color: highlight ? "#e8eaed" : "#9a9faa", fontWeight: highlight ? 600 : 400 }}>{label}</span>
      <span style={{ fontSize: 14, fontFamily: "'DM Sans'", fontWeight: highlight ? 700 : 500,
        color: col, fontVariantNumeric: "tabular-nums" }}>
        {green && amount > 0 ? `-${money(amount)}` : signedMoney(amount)}
      </span>
    </div>
  );
}

function Bar({ items, total }) {
  const colors = ["#2c6fef", "#5b93f5", "#3dd68c", "#f5c542", "#ef6b4a", "#a78bfa", "#f472b6", "#64748b"];
  const t = Math.abs(total) || 1;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", borderRadius: 6, overflow: "hidden", height: 8, background: "#1a1d24" }}>
        {items.filter(i => i.amount > 0).map((item, idx) => (
          <div key={idx} style={{ width: `${(item.amount / t) * 100}%`, background: colors[idx % colors.length],
            transition: "width .4s ease", minWidth: 2 }} title={`${item.label}: ${money(item.amount)}`} />
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 12px" }}>
        {items.filter(i => i.amount > 0).map((item, idx) => (
          <span key={idx} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: "#8a8f98" }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: colors[idx % colors.length], display: "inline-block" }} />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   SCENARIO MANAGER
   ═══════════════════════════════════════════════════════════════════ */
function ScenarioMgr({ state, onLoad, onReset }) {
  const [scenarios, setScenarios] = useState(loadScenarios);
  const [name, setName] = useState("");
  const [showSave, setShowSave] = useState(false);
  const [toast, setToast] = useState(null);

  const flash = (msg, color) => { setToast({ msg, color }); setTimeout(() => setToast(null), 2500); };

  const save = () => {
    const n = name.trim(); if (!n) return;
    const rest = scenarios.filter(s => s.name !== n);
    if (rest.length >= MAX_SCENARIOS) { flash(`Max ${MAX_SCENARIOS}. Delete one first.`, "#ef4444"); return; }
    const upd = [...rest, { name: n, state, savedAt: Date.now() }];
    setScenarios(upd); saveScenarios(upd); setName(""); setShowSave(false);
    flash(`"${n}" saved`, "#3dd68c");
  };

  const del = (n) => { const upd = scenarios.filter(s => s.name !== n); setScenarios(upd); saveScenarios(upd); flash(`"${n}" deleted`, "#8a8f98"); };

  const btn = { border: "none", cursor: "pointer", fontFamily: "'DM Sans'", fontSize: 11, fontWeight: 500, borderRadius: 6, padding: "6px 12px" };

  return (
    <div style={{ padding: "12px 0", borderBottom: "1px solid #1e2128" }}>
      {toast && <div style={{ position: "fixed", top: 16, left: "50%", transform: "translateX(-50%)",
        background: "#1a1d24", border: `1px solid ${toast.color}44`, color: toast.color,
        padding: "8px 20px", borderRadius: 8, fontSize: 13, fontFamily: "'DM Sans'",
        zIndex: 9999, boxShadow: "0 4px 20px #00000066" }}>{toast.msg}</div>}

      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        <button onClick={() => setShowSave(!showSave)} style={{ ...btn, background: "#2c6fef22", color: "#5b93f5" }}>💾 Save</button>
        <button onClick={onReset} style={{ ...btn, background: "#ef444418", color: "#ef6b4a" }}>↺ New</button>
      </div>

      {showSave && (
        <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
          <input value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === "Enter" && save()}
            placeholder="e.g. Beach House $1.6M" maxLength={30} autoFocus
            style={{ flex: 1, background: "#1a1d24", border: "1px solid #2a2e37", borderRadius: 8,
              color: "#e8eaed", fontSize: 12, fontFamily: "'DM Sans'", padding: "6px 10px", outline: "none" }} />
          <button onClick={save} style={{ ...btn, background: "#2c6fef", color: "#fff" }}>Save</button>
        </div>
      )}

      {scenarios.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 10, color: "#555a63", textTransform: "uppercase", letterSpacing: "0.05em" }}>Saved ({scenarios.length}/{MAX_SCENARIOS})</span>
          {scenarios.map(s => (
            <div key={s.name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
              background: "#1a1d24", borderRadius: 6, padding: "6px 10px" }}>
              <button onClick={() => { onLoad(s.state); flash(`"${s.name}" loaded`, "#2c6fef"); }}
                style={{ background: "none", border: "none", color: "#c0c4cc", cursor: "pointer",
                  fontSize: 12, fontFamily: "'DM Sans'", textAlign: "left", flex: 1, padding: 0 }}>{s.name}</button>
              <button onClick={() => del(s.name)}
                style={{ background: "none", border: "none", color: "#555a63", cursor: "pointer", fontSize: 15, padding: "0 2px" }}
                onMouseEnter={e => e.target.style.color = "#ef4444"} onMouseLeave={e => e.target.style.color = "#555a63"}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   MAIN APP
   ═══════════════════════════════════════════════════════════════════ */
export default function App() {
  // ── Mortgage ──
  const [homePrice, setHomePrice] = useState(0);
  const [downPayment, setDownPayment] = useState(0);
  const [mortgageType, setMortgageType] = useState("30fixed");
  const [rate, setRate] = useState(0);
  const [hoa, setHoa] = useState(0);
  const [pmi, setPmi] = useState(0);
  const [taxMode, setTaxMode] = useState("dollar");
  const [annualTax, setAnnualTax] = useState(0);
  const [taxRatePct, setTaxRatePct] = useState(0);
  const [annualInsurance, setAnnualInsurance] = useState(0);
  const [addons, setAddons] = useState([]);

  // ── Offsets ──
  const [oldMortgage, setOldMortgage] = useState(0);
  const [stateTaxSavings, setStateTaxSavings] = useState(0);
  const [ficaMode, setFicaMode] = useState("dollar");
  const [ficaDollar, setFicaDollar] = useState(0);
  const [ficaPct, setFicaPct] = useState(6.2);
  const [ficaBaseSalary, setFicaBaseSalary] = useState(0);
  const [carPayoffs, setCarPayoffs] = useState([]);
  const [otherOffsets, setOtherOffsets] = useState([]);

  // ── Income & Expenses ──
  const [monthlyIncome, setMonthlyIncome] = useState(0);
  const [expenses, setExpenses] = useState(emptyExpenses);

  // ── UI state ──
  const [sideTab, setSideTab] = useState("mortgage");
  const [view, setView] = useState("delta");

  // ── State helpers ──
  const getState = () => ({
    homePrice, downPayment, mortgageType, rate, hoa, pmi, taxMode, annualTax, taxRatePct,
    annualInsurance, addons, oldMortgage, stateTaxSavings, ficaMode, ficaDollar, ficaPct,
    ficaBaseSalary, carPayoffs, otherOffsets, monthlyIncome, expenses,
  });

  const loadState = (s) => {
    setHomePrice(s.homePrice ?? 0); setDownPayment(s.downPayment ?? 0);
    setMortgageType(s.mortgageType ?? "30fixed"); setRate(s.rate ?? 0);
    setHoa(s.hoa ?? 0); setPmi(s.pmi ?? 0); setTaxMode(s.taxMode ?? "dollar");
    setAnnualTax(s.annualTax ?? 0); setTaxRatePct(s.taxRatePct ?? 0);
    setAnnualInsurance(s.annualInsurance ?? 0); setAddons(s.addons ?? []);
    setOldMortgage(s.oldMortgage ?? 0); setStateTaxSavings(s.stateTaxSavings ?? 0);
    setFicaMode(s.ficaMode ?? "dollar"); setFicaDollar(s.ficaDollar ?? 0);
    setFicaPct(s.ficaPct ?? 6.2); setFicaBaseSalary(s.ficaBaseSalary ?? 0);
    setCarPayoffs(s.carPayoffs ?? []); setOtherOffsets(s.otherOffsets ?? []);
    setMonthlyIncome(s.monthlyIncome ?? 0); setExpenses(s.expenses ?? emptyExpenses());
  };

  const resetAll = () => loadState(getDefault());

  const setExpCat = (key, items) => setExpenses(prev => ({ ...prev, [key]: items }));

  // ── Calculations ──
  const calc = useMemo(() => {
    const loan = Math.max(0, homePrice - downPayment);
    const effTax = taxMode === "dollar" ? annualTax : homePrice * (taxRatePct / 100);
    const mTax = effTax / 12;
    const mIns = annualInsurance / 12;
    const addonT = sum(addons);
    const pi = mortgageType === "30fixed" ? fixedPI(loan, rate, 30) : ioPayment(loan, rate);
    const postIO = mortgageType !== "30fixed" ? fixedPI(loan, rate, 23) : null;
    const newHousing = pi + mTax + mIns + hoa + pmi + addonT;

    const ficaOff = ficaMode === "dollar" ? ficaDollar : (ficaPct / 100) * ficaBaseSalary / 12;
    const carOffT = sum(carPayoffs);
    const otherOffT = sum(otherOffsets);
    const totalOff = oldMortgage + stateTaxSavings + ficaOff + carOffT + otherOffT;
    const delta = newHousing - totalOff;

    // Ongoing expenses by category
    const expByCat = CATEGORIES.map(c => ({ ...c, total: sum(expenses[c.key] || []) }));
    const totalOngoing = expByCat.reduce((s, c) => s + c.total, 0);

    // Current cashflow (before move): income - old mortgage - ongoing expenses - car payments (still paying) - old state tax
    const currentTotalOut = oldMortgage + totalOngoing + stateTaxSavings;
    const currentCashflow = monthlyIncome - currentTotalOut;

    // New cashflow: income - new housing - ongoing expenses (same expenses carry over)
    const newTotalOut = newHousing + totalOngoing;
    const newCashflow = monthlyIncome - newTotalOut;

    return {
      loan, effTax, mTax, mIns, addonT, pi, postIO, newHousing,
      ficaOff, carOffT, otherOffT, totalOff, delta,
      expByCat, totalOngoing, currentTotalOut, currentCashflow,
      newTotalOut, newCashflow, monthlyIncome,
      newBreakdown: [
        { label: mortgageType === "30fixed" ? "P&I (30yr)" : "IO (7/1)", amount: pi },
        { label: "Property Tax", amount: mTax },
        { label: "Insurance", amount: mIns },
        { label: "HOA", amount: hoa },
        { label: "PMI", amount: pmi },
        { label: "Add-ons", amount: addonT },
      ],
      offBreakdown: [
        { label: "Old Mortgage", amount: oldMortgage },
        { label: "State Tax Savings", amount: stateTaxSavings },
        { label: "FICA Savings", amount: ficaOff },
        { label: "Car Payoffs", amount: carOffT },
        { label: "Other Offsets", amount: otherOffT },
      ],
    };
  }, [homePrice, downPayment, mortgageType, rate, hoa, pmi, taxMode, annualTax, taxRatePct,
    annualInsurance, addons, oldMortgage, stateTaxSavings, ficaMode, ficaDollar, ficaPct,
    ficaBaseSalary, carPayoffs, otherOffsets, monthlyIncome, expenses]);

  const deltaColor = calc.delta > 0 ? "#ef4444" : calc.delta < 0 ? "#3dd68c" : "#8a8f98";
  const cfColor = (v) => v > 0 ? "#3dd68c" : v < 0 ? "#ef4444" : "#8a8f98";

  /* ═══════════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════════ */
  return (
    <div style={{ fontFamily: "'DM Sans', sans-serif", background: "#0d0f13", color: "#e8eaed", minHeight: "100vh" }}>
      <link href={FONT_URL} rel="stylesheet" />
      <style>{`
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
        input[type=number]::-webkit-inner-spin-button,input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none}
        input[type=number]{-moz-appearance:textfield}
        ::selection{background:#2c6fef44}
        @media(max-width:900px){.layout{flex-direction:column!important}.sidebar{width:100%!important;max-height:none!important;position:static!important}.main{padding:20px 16px!important}}
      `}</style>

      {/* ── HEADER ── */}
      <div style={{ borderBottom: "1px solid #1a1d24", padding: "14px 24px",
        display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <a href={window.location.href} target="_blank" rel="noopener noreferrer"
            style={{ fontSize: 20, fontFamily: "'Instrument Serif', serif", color: "#e8eaed", textDecoration: "none" }}>
            Cashflow Simulator
          </a>
        </div>

        {/* View toggle */}
        <div style={{ display: "flex", background: "#1a1d24", borderRadius: 8, border: "1px solid #2a2e37", overflow: "hidden" }}>
          {[
            { v: "delta", l: "Mortgage Delta" },
            { v: "cashflow", l: "Full Cashflow" },
            { v: "compare", l: "Current vs New" },
          ].map(t => (
            <button key={t.v} onClick={() => setView(t.v)}
              style={{ padding: "8px 16px", fontSize: 11, fontWeight: 600, fontFamily: "'DM Sans'",
                border: "none", cursor: "pointer", transition: "all .2s", letterSpacing: "0.03em",
                textTransform: "uppercase",
                background: view === t.v ? "#2c6fef" : "transparent",
                color: view === t.v ? "#fff" : "#8a8f98" }}>{t.l}</button>
          ))}
        </div>
      </div>

      <div className="layout" style={{ display: "flex", minHeight: "calc(100vh - 57px)" }}>
        {/* ═══════════════════════════════════════════════════════════════
           SIDEBAR
           ═══════════════════════════════════════════════════════════════ */}
        <div className="sidebar" style={{ width: 380, background: "#101218", borderRight: "1px solid #1a1d24",
          overflowY: "auto", maxHeight: "calc(100vh - 57px)", position: "sticky", top: 57, padding: "4px 20px 40px" }}>

          <ScenarioMgr state={getState()} onLoad={loadState} onReset={resetAll} />

          {/* Sidebar tabs */}
          <div style={{ display: "flex", margin: "8px 0", borderBottom: "1px solid #1e2128" }}>
            {[["mortgage", "Mortgage"], ["offsets", "Offsets"], ["income", "Income"], ["expenses", "Expenses"]].map(([k, l]) => (
              <button key={k} onClick={() => setSideTab(k)}
                style={{ flex: 1, background: "none", border: "none",
                  borderBottom: sideTab === k ? "2px solid #2c6fef" : "2px solid transparent",
                  color: sideTab === k ? "#e8eaed" : "#555a63", cursor: "pointer",
                  padding: "10px 0", fontSize: 11, fontWeight: 600, fontFamily: "'DM Sans'",
                  letterSpacing: "0.04em", textTransform: "uppercase", transition: "all .2s" }}>{l}</button>
            ))}
          </div>

          {/* ── MORTGAGE TAB ── */}
          {sideTab === "mortgage" && (<>
            <Sec title="Purchase Details">
              <div style={{ display: "flex", gap: 10 }}>
                <Field label="Home Price" prefix="$" value={homePrice} onChange={setHomePrice} />
                <Field label="Down Payment" prefix="$" value={downPayment} onChange={setDownPayment} />
              </div>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 10 }}>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                  <label style={{ fontSize: 11, fontWeight: 500, color: "#8a8f98", letterSpacing: "0.04em", textTransform: "uppercase" }}>Type</label>
                  <Toggle options={[{ value: "30fixed", label: "30yr Fixed" }, { value: "io", label: "7/1 IO" }]}
                    value={mortgageType} onChange={setMortgageType} />
                </div>
                <Field label="Rate" suffix="%" value={rate} onChange={setRate} small />
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <Field label="HOA" prefix="$" suffix="/mo" value={hoa} onChange={setHoa} />
                <Field label="PMI" prefix="$" suffix="/mo" value={pmi} onChange={setPmi} />
              </div>
            </Sec>
            <Sec title="Taxes & Insurance">
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label style={{ fontSize: 11, fontWeight: 500, color: "#8a8f98", letterSpacing: "0.04em", textTransform: "uppercase" }}>Property Tax</label>
                <Toggle options={[{ value: "dollar", label: "$/year" }, { value: "pct", label: "% of price" }]}
                  value={taxMode} onChange={setTaxMode} />
              </div>
              {taxMode === "dollar"
                ? <Field label="Annual Property Tax" prefix="$" suffix="/yr" value={annualTax} onChange={setAnnualTax} />
                : <Field label="Tax Rate" suffix="%" value={taxRatePct} onChange={setTaxRatePct}
                    hint={homePrice > 0 ? `= ${money(homePrice * taxRatePct / 100)}/yr` : ""} />}
              <Field label="Annual Insurance" prefix="$" suffix="/yr" value={annualInsurance} onChange={setAnnualInsurance} />
            </Sec>
            <Sec title="Monthly Add-ons" open={false}>
              <span style={{ fontSize: 11, color: "#555a63" }}>Pool, utilities, private HOA, etc.</span>
              <DynList items={addons} setItems={setAddons} defaultName="Add-on" addLabel="Add cost" />
            </Sec>
          </>)}

          {/* ── OFFSETS TAB ── */}
          {sideTab === "offsets" && (<>
            <div style={{ padding: "8px 0 4px", fontSize: 12, color: "#6b7080", lineHeight: 1.5 }}>
              Expenses that <strong style={{ color: "#3dd68c" }}>go away</strong> in the new scenario — they reduce your net cost.
            </div>
            <Sec title="Old Mortgage">
              <Field label="Current Mortgage" prefix="$" suffix="/mo" value={oldMortgage} onChange={setOldMortgage}
                hint="Goes away — deducted from new costs" />
            </Sec>
            <Sec title="State Tax Savings">
              <Field label="Current State Tax" prefix="$" suffix="/mo" value={stateTaxSavings} onChange={setStateTaxSavings}
                hint="e.g. NJ withholding → $0 in FL" />
            </Sec>
            <Sec title="FICA Cap Savings">
              <Toggle options={[{ value: "dollar", label: "$/mo" }, { value: "pct", label: "% of salary" }]}
                value={ficaMode} onChange={setFicaMode} />
              {ficaMode === "dollar"
                ? <Field label="Monthly FICA Savings" prefix="$" suffix="/mo" value={ficaDollar} onChange={setFicaDollar}
                    hint="After hitting FICA cap" />
                : <>
                    <Field label="FICA Rate" suffix="%" value={ficaPct} onChange={setFicaPct} hint="Usually 6.2%" />
                    <Field label="Base Salary" prefix="$" suffix="/yr" value={ficaBaseSalary} onChange={setFicaBaseSalary}
                      hint={ficaBaseSalary > 0 ? `= ${money((ficaPct / 100) * ficaBaseSalary / 12)}/mo` : ""} />
                  </>}
            </Sec>
            <Sec title="Car Payoffs">
              <span style={{ fontSize: 11, color: "#555a63" }}>Cars paid off before the move.</span>
              <DynList items={carPayoffs} setItems={setCarPayoffs} defaultName="Car" addLabel="Add car" />
            </Sec>
            <Sec title="Other Offsets">
              <span style={{ fontSize: 11, color: "#555a63" }}>Memberships, landscaping, etc.</span>
              <DynList items={otherOffsets} setItems={setOtherOffsets} defaultName="Offset" addLabel="Add offset" />
            </Sec>
          </>)}

          {/* ── INCOME TAB ── */}
          {sideTab === "income" && (<>
            <Sec title="Household Income">
              <Field label="Combined Monthly Take-Home" prefix="$" suffix="/mo" value={monthlyIncome} onChange={setMonthlyIncome}
                hint="After-tax income hitting your bank each month" />
            </Sec>
          </>)}

          {/* ── EXPENSES TAB ── */}
          {sideTab === "expenses" && (<>
            <div style={{ padding: "8px 0 4px", fontSize: 12, color: "#6b7080", lineHeight: 1.5 }}>
              Ongoing monthly expenses that <strong style={{ color: "#f5c542" }}>persist regardless</strong> of the move.
            </div>
            {CATEGORIES.map(cat => (
              <Sec key={cat.key} title={`${cat.icon} ${cat.label}`} open={false}
                badge={sum(expenses[cat.key] || [])}>
                <DynList items={expenses[cat.key] || []} setItems={(items) => setExpCat(cat.key, items)}
                  defaultName={cat.label} addLabel={`Add ${cat.label.toLowerCase()}`} />
              </Sec>
            ))}
          </>)}
        </div>

        {/* ═══════════════════════════════════════════════════════════════
           MAIN CONTENT
           ═══════════════════════════════════════════════════════════════ */}
        <div className="main" style={{ flex: 1, padding: "28px 36px", overflowY: "auto" }}>

          {/* ══════════ VIEW: MORTGAGE DELTA ══════════ */}
          {view === "delta" && (<>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 24 }}>
              <KPI label="New Housing Cost" value={money(calc.newHousing)} sub="monthly, before offsets" accent="#2c6fef" />
              <KPI label="Total Offsets" value={money(calc.totalOff)} sub="expenses eliminated" accent="#3dd68c" />
              <KPI label="Change in Monthly Outlay" value={`${calc.delta >= 0 ? "" : "-"}${money(calc.delta)}`}
                sub={calc.delta > 0 ? "more per month" : calc.delta < 0 ? "less per month" : "net neutral"}
                accent={deltaColor} />
            </div>

            <div style={{ padding: "12px 18px", borderRadius: 10, marginBottom: 24, fontSize: 13,
              background: calc.delta > 0 ? "#ef444412" : calc.delta < 0 ? "#3dd68c12" : "#8a8f9812",
              color: deltaColor, border: `1px solid ${deltaColor}22` }}>
              {calc.newHousing === 0 ? "Enter your new scenario details to get started."
                : calc.delta > 0 ? `After offsets, your net new monthly cost is ${money(calc.delta)}.`
                : calc.delta < 0 ? `After offsets, you'd free up ${money(calc.delta)}/mo.`
                : "Net neutral."}
              {calc.postIO && calc.newHousing > 0 && (
                <span style={{ display: "block", marginTop: 6, color: "#8a8f98", fontSize: 12 }}>
                  ⚠ Post-IO est. (~23yr amort): ~{money(calc.postIO)}/mo
                </span>)}
            </div>

            <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 260 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: "#c0c4cc" }}>New Costs</span>
                  <span style={{ fontSize: 20, fontFamily: "'Instrument Serif'", color: "#2c6fef" }}>{money(calc.newHousing)}</span>
                </div>
                <Bar items={calc.newBreakdown} total={calc.newHousing} />
                <div style={{ marginTop: 12 }}>
                  {calc.newBreakdown.filter(r => r.amount > 0).map((r, i) => <Row key={i} label={r.label} amount={r.amount} />)}
                  <Row label="Total" amount={calc.newHousing} highlight />
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 260 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: "#c0c4cc" }}>Offsets</span>
                  <span style={{ fontSize: 20, fontFamily: "'Instrument Serif'", color: "#3dd68c" }}>-{money(calc.totalOff)}</span>
                </div>
                <Bar items={calc.offBreakdown} total={calc.totalOff} />
                <div style={{ marginTop: 12 }}>
                  {calc.offBreakdown.filter(r => r.amount > 0).map((r, i) => <Row key={i} label={r.label} amount={r.amount} green />)}
                  <Row label="Total Offsets" amount={calc.totalOff} highlight />
                </div>
              </div>
            </div>

            <div style={{ marginTop: 24, padding: "20px 24px", borderRadius: 12,
              background: "#13151a", border: `1px solid ${deltaColor}33`,
              display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 500, color: "#6b7080", letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: 4 }}>
                  Change in Monthly Baseline Outlay</div>
                <div style={{ fontSize: 12, color: "#555a63" }}>{money(calc.newHousing)} − {money(calc.totalOff)} offsets</div>
              </div>
              <span style={{ fontSize: 36, fontWeight: 700, fontFamily: "'Instrument Serif', serif", color: deltaColor }}>
                {calc.delta >= 0 ? "" : "−"}{money(calc.delta)}<span style={{ fontSize: 14, color: "#555a63", marginLeft: 6 }}>/mo</span>
              </span>
            </div>
          </>)}

          {/* ══════════ VIEW: FULL CASHFLOW ══════════ */}
          {view === "cashflow" && (<>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 24 }}>
              <KPI label="Monthly Income" value={money(calc.monthlyIncome)} accent="#2c6fef" />
              <KPI label="New Housing" value={money(calc.newHousing)} sub="mortgage + tax + ins + HOA" accent="#f5c542" />
              <KPI label="Ongoing Expenses" value={money(calc.totalOngoing)} sub="persist regardless" accent="#a78bfa" />
              <KPI label="Monthly Surplus" value={signedMoney(calc.newCashflow)}
                sub={calc.newCashflow >= 0 ? "remaining each month" : "shortfall"}
                accent={cfColor(calc.newCashflow)} />
            </div>

            {calc.monthlyIncome === 0 && (
              <div style={{ padding: "12px 18px", borderRadius: 10, marginBottom: 24, fontSize: 13,
                background: "#f5c54212", color: "#f5c542", border: "1px solid #f5c54222" }}>
                Add your income in the Income tab to see your full cashflow picture.
              </div>
            )}

            <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
              {/* Income */}
              <div style={{ flex: 1, minWidth: 260 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: "#c0c4cc" }}>Income</span>
                  <span style={{ fontSize: 20, fontFamily: "'Instrument Serif'", color: "#2c6fef" }}>{money(calc.monthlyIncome)}</span>
                </div>
                <Row label="Monthly Take-Home" amount={calc.monthlyIncome} />
              </div>

              {/* All outflows */}
              <div style={{ flex: 1, minWidth: 260 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: "#c0c4cc" }}>Total Outflows</span>
                  <span style={{ fontSize: 20, fontFamily: "'Instrument Serif'", color: "#ef6b4a" }}>{money(calc.newTotalOut)}</span>
                </div>
                <Bar items={[
                  { label: "Housing", amount: calc.newHousing },
                  ...calc.expByCat.filter(c => c.total > 0).map(c => ({ label: c.label, amount: c.total })),
                ]} total={calc.newTotalOut} />
                <div style={{ marginTop: 12 }}>
                  <Row label="New Housing (all-in)" amount={calc.newHousing} />
                  {calc.expByCat.filter(c => c.total > 0).map(c => (
                    <Row key={c.key} label={`${c.icon} ${c.label}`} amount={c.total} />
                  ))}
                  <Row label="Total Outflows" amount={calc.newTotalOut} highlight />
                </div>
              </div>
            </div>

            {/* Bottom result */}
            <div style={{ marginTop: 24, padding: "20px 24px", borderRadius: 12,
              background: "#13151a", border: `1px solid ${cfColor(calc.newCashflow)}33`,
              display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 500, color: "#6b7080", letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: 4 }}>
                  Monthly Surplus / (Shortfall)</div>
                <div style={{ fontSize: 12, color: "#555a63" }}>{money(calc.monthlyIncome)} income − {money(calc.newTotalOut)} outflows</div>
              </div>
              <span style={{ fontSize: 36, fontWeight: 700, fontFamily: "'Instrument Serif', serif", color: cfColor(calc.newCashflow) }}>
                {signedMoney(calc.newCashflow)}<span style={{ fontSize: 14, color: "#555a63", marginLeft: 6 }}>/mo</span>
              </span>
            </div>
          </>)}

          {/* ══════════ VIEW: CURRENT VS NEW ══════════ */}
          {view === "compare" && (<>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 24 }}>
              <KPI label="Current Surplus" value={signedMoney(calc.currentCashflow)}
                sub="income − current expenses" accent={cfColor(calc.currentCashflow)} />
              <KPI label="New Surplus" value={signedMoney(calc.newCashflow)}
                sub="income − new expenses" accent={cfColor(calc.newCashflow)} />
              <KPI label="Change" value={signedMoney(calc.newCashflow - calc.currentCashflow)}
                sub={calc.newCashflow >= calc.currentCashflow ? "improvement" : "reduction"}
                accent={cfColor(calc.newCashflow - calc.currentCashflow)} />
            </div>

            {(calc.monthlyIncome === 0 || (calc.oldMortgage === 0 && calc.newHousing === 0)) && (
              <div style={{ padding: "12px 18px", borderRadius: 10, marginBottom: 24, fontSize: 13,
                background: "#f5c54212", color: "#f5c542", border: "1px solid #f5c54222" }}>
                Fill in your Income, Mortgage, and Offsets (old mortgage + state tax) to see the full comparison.
              </div>
            )}

            <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
              {/* Current */}
              <div style={{ flex: 1, minWidth: 280, background: "#13151a", borderRadius: 12, border: "1px solid #1e2128", padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: "#c0c4cc" }}>Current</span>
                  <span style={{ fontSize: 11, color: "#555a63", textTransform: "uppercase" }}>Before Move</span>
                </div>
                <Row label="Income" amount={calc.monthlyIncome} />
                <div style={{ height: 8 }} />
                <Row label="Current Mortgage" amount={calc.oldMortgage} red />
                <Row label="State Income Tax" amount={calc.stateTaxSavings} red />
                {calc.expByCat.filter(c => c.total > 0).map(c => (
                  <Row key={c.key} label={`${c.icon} ${c.label}`} amount={c.total} red />
                ))}
                <Row label="Total Outflows" amount={calc.currentTotalOut} highlight />
                <div style={{ height: 8 }} />
                <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0",
                  borderTop: "2px solid #2a2e37" }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#e8eaed" }}>Surplus</span>
                  <span style={{ fontSize: 18, fontWeight: 700, fontFamily: "'Instrument Serif'",
                    color: cfColor(calc.currentCashflow) }}>{signedMoney(calc.currentCashflow)}</span>
                </div>
              </div>

              {/* New */}
              <div style={{ flex: 1, minWidth: 280, background: "#13151a", borderRadius: 12, border: "1px solid #1e2128", padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: "#c0c4cc" }}>New</span>
                  <span style={{ fontSize: 11, color: "#555a63", textTransform: "uppercase" }}>After Move</span>
                </div>
                <Row label="Income" amount={calc.monthlyIncome} />
                <div style={{ height: 8 }} />
                {calc.newBreakdown.filter(r => r.amount > 0).map((r, i) => (
                  <Row key={i} label={r.label} amount={r.amount} red />
                ))}
                {calc.expByCat.filter(c => c.total > 0).map(c => (
                  <Row key={c.key} label={`${c.icon} ${c.label}`} amount={c.total} red />
                ))}
                <Row label="Total Outflows" amount={calc.newTotalOut} highlight />
                <div style={{ height: 8 }} />
                <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0",
                  borderTop: "2px solid #2a2e37" }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#e8eaed" }}>Surplus</span>
                  <span style={{ fontSize: 18, fontWeight: 700, fontFamily: "'Instrument Serif'",
                    color: cfColor(calc.newCashflow) }}>{signedMoney(calc.newCashflow)}</span>
                </div>
              </div>
            </div>

            {/* Bottom delta */}
            <div style={{ marginTop: 24, padding: "20px 24px", borderRadius: 12,
              background: "#13151a", border: `1px solid ${cfColor(calc.newCashflow - calc.currentCashflow)}33`,
              display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 500, color: "#6b7080", letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: 4 }}>
                  Change in Monthly Surplus</div>
                <div style={{ fontSize: 12, color: "#555a63" }}>
                  {signedMoney(calc.newCashflow)} new − {signedMoney(calc.currentCashflow)} current
                </div>
              </div>
              <span style={{ fontSize: 36, fontWeight: 700, fontFamily: "'Instrument Serif', serif",
                color: cfColor(calc.newCashflow - calc.currentCashflow) }}>
                {signedMoney(calc.newCashflow - calc.currentCashflow)}
                <span style={{ fontSize: 14, color: "#555a63", marginLeft: 6 }}>/mo</span>
              </span>
            </div>
          </>)}

          {/* Loan summary footer */}
          {calc.loan > 0 && (
            <div style={{ marginTop: 20, padding: "14px 18px", background: "#101218", borderRadius: 10,
              border: "1px solid #1a1d24", display: "flex", flexWrap: "wrap", gap: "6px 28px", fontSize: 12, color: "#6b7080" }}>
              <span>Loan: <strong style={{ color: "#9a9faa" }}>{money(calc.loan)}</strong></span>
              <span>Down: <strong style={{ color: "#9a9faa" }}>{money(downPayment)}</strong> ({homePrice > 0 ? ((downPayment / homePrice) * 100).toFixed(1) : 0}%)</span>
              <span>Rate: <strong style={{ color: "#9a9faa" }}>{pct(rate)}</strong></span>
              <span>Type: <strong style={{ color: "#9a9faa" }}>{mortgageType === "30fixed" ? "30yr Fixed" : "7/1 IO"}</strong></span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
