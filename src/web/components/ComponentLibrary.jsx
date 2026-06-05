import React, { useState, useEffect, useRef, useId, useCallback, createContext, useContext } from "react";

/* ============================================================================
   COD Autopilot — Production UI Component Library
   Dark logistics-ops console. Signal-green accent (cash in motion).
   Every component ships loading / empty / error states, full keyboard a11y,
   ARIA semantics, and responsive behaviour. Single-file showcase.
   ============================================================================ */

/* ----------------------------- Design tokens ----------------------------- */
const T = {
  ink: "#0b0d12", panel: "#12151e", panel2: "#191d29", line: "#262c3b",
  muted: "#838ba3", text: "#e7eaf2", accent: "#3df2b3", warn: "#ffb454",
  danger: "#ff5d6c", info: "#5db4ff",
};

/* Inject fonts + base + keyframes once. */
function Foundation() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,800&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap');
      * { box-sizing: border-box; }
      .cod-root {
        --ink:${T.ink};--panel:${T.panel};--panel2:${T.panel2};--line:${T.line};
        --muted:${T.muted};--text:${T.text};--accent:${T.accent};--warn:${T.warn};
        --danger:${T.danger};--info:${T.info};
        font-family:'IBM Plex Sans',system-ui,sans-serif; color:var(--text);
        background:
          radial-gradient(1100px 500px at 85% -10%, rgba(61,242,179,.07), transparent 60%),
          radial-gradient(800px 400px at -10% 10%, rgba(93,180,255,.05), transparent 55%),
          ${T.ink};
        min-height:100vh; -webkit-font-smoothing:antialiased;
      }
      .cod-root .num { font-family:'IBM Plex Mono',monospace; font-variant-numeric:tabular-nums; }
      .cod-root .display { font-family:'Bricolage Grotesque',sans-serif; }
      .grid-tex {
        background-image:linear-gradient(rgba(255,255,255,.018) 1px,transparent 1px),
                         linear-gradient(90deg,rgba(255,255,255,.018) 1px,transparent 1px);
        background-size:28px 28px;
      }
      /* Visible focus ring for every interactive element — keyboard-first */
      .cod-root :focus-visible { outline:2px solid var(--accent); outline-offset:2px; border-radius:6px; }
      .cod-root :focus:not(:focus-visible) { outline:none; }
      @keyframes shimmer { 0%{background-position:-400px 0} 100%{background-position:400px 0} }
      @keyframes spin { to { transform:rotate(360deg) } }
      @keyframes rise { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:none} }
      @keyframes fadein { from{opacity:0} to{opacity:1} }
      .rise { animation:rise .45s cubic-bezier(.2,.7,.2,1) both; }
      .sr-only {
        position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;
        clip:rect(0,0,0,0);white-space:nowrap;border:0;
      }
      @media (prefers-reduced-motion: reduce) {
        .cod-root *, .cod-root *::before, .cod-root *::after {
          animation-duration:.001ms !important; animation-iteration-count:1 !important;
          transition-duration:.001ms !important;
        }
      }
    `}</style>
  );
}

/* ============================== PRIMITIVES ================================= */

/* --- Spinner: accessible busy indicator --- */
function Spinner({ size = 16, label = "Loading" }) {
  return (
    <span role="status" aria-live="polite" style={{ display: "inline-flex", alignItems: "center" }}>
      <span aria-hidden="true" style={{
        width: size, height: size, borderRadius: "50%",
        border: `2px solid ${T.line}`, borderTopColor: T.accent,
        display: "inline-block", animation: "spin .7s linear infinite",
      }} />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/* --- Skeleton: layout-stable loading placeholder --- */
function Skeleton({ w = "100%", h = 14, r = 6, style }) {
  return (
    <span aria-hidden="true" style={{
      display: "block", width: w, height: h, borderRadius: r,
      background: `linear-gradient(90deg, ${T.panel2} 0px, ${T.line} 200px, ${T.panel2} 400px)`,
      backgroundSize: "800px 100%", animation: "shimmer 1.4s infinite linear", ...style,
    }} />
  );
}

/* --- Button: variants, sizes, loading, full a11y --- */
function Button({
  children, variant = "primary", size = "md", loading = false, disabled = false,
  iconLeft, fullWidth = false, type = "button", onClick, ...rest
}) {
  const variants = {
    primary: { background: T.accent, color: T.ink, border: "1px solid transparent" },
    ghost: { background: "transparent", color: T.text, border: `1px solid ${T.line}` },
    danger: { background: T.danger, color: "#fff", border: "1px solid transparent" },
    subtle: { background: T.panel2, color: T.text, border: `1px solid ${T.line}` },
  };
  const sizes = { sm: { padding: "6px 12px", fontSize: 13 }, md: { padding: "9px 16px", fontSize: 14 }, lg: { padding: "12px 22px", fontSize: 15 } };
  const isDisabled = disabled || loading;
  return (
    <button
      type={type} onClick={onClick} disabled={isDisabled} aria-busy={loading || undefined}
      style={{
        ...variants[variant], ...sizes[size],
        width: fullWidth ? "100%" : undefined,
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
        borderRadius: 10, fontWeight: 600, cursor: isDisabled ? "not-allowed" : "pointer",
        opacity: isDisabled ? 0.55 : 1, transition: "filter .15s, opacity .15s",
        fontFamily: "inherit",
      }}
      onMouseEnter={(e) => !isDisabled && (e.currentTarget.style.filter = "brightness(1.1)")}
      onMouseLeave={(e) => (e.currentTarget.style.filter = "none")}
      {...rest}
    >
      {loading ? <Spinner size={14} label="Working" /> : iconLeft}
      <span>{children}</span>
    </button>
  );
}

/* --- Badge / status pill --- */
const STATUS_TONE = {
  delivered: "accent", out_for_delivery: "accent", matched: "accent",
  in_transit: "info", booked: "info", picked_up: "info",
  failed_attempt: "warn", over: "warn", pending: "muted", new: "muted",
  rto_initiated: "danger", rto_received: "danger", short: "danger", delivered_unremitted: "danger",
};
function Badge({ children, tone = "muted" }) {
  const tones = {
    accent: [T.accent, "rgba(61,242,179,.12)", "rgba(61,242,179,.3)"],
    info: [T.info, "rgba(93,180,255,.12)", "rgba(93,180,255,.3)"],
    warn: [T.warn, "rgba(255,180,84,.12)", "rgba(255,180,84,.3)"],
    danger: [T.danger, "rgba(255,93,108,.12)", "rgba(255,93,108,.3)"],
    muted: [T.muted, "rgba(255,255,255,.05)", T.line],
  };
  const [c, bg, bd] = tones[tone] ?? tones.muted;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5, padding: "2px 9px",
      borderRadius: 7, fontSize: 12, fontWeight: 600, color: c, background: bg,
      border: `1px solid ${bd}`, whiteSpace: "nowrap",
    }}>
      <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: "50%", background: c }} />
      {children}
    </span>
  );
}
function StatusBadge({ status }) {
  const key = String(status).toLowerCase();
  return <Badge tone={STATUS_TONE[key] ?? "muted"}>{key.replace(/_/g, " ")}</Badge>;
}

/* --- Card --- */
function Card({ children, style, as: As = "div", ...rest }) {
  return (
    <As style={{
      borderRadius: 14, border: `1px solid ${T.line}`,
      background: "rgba(18,21,30,.8)", backdropFilter: "blur(6px)", ...style,
    }} {...rest}>{children}</As>
  );
}

/* --- Field: label + input + error/help, properly associated --- */
function Field({ label, error, help, id, required, type = "text", ...rest }) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const errId = `${fieldId}-err`, helpId = `${fieldId}-help`;
  return (
    <div style={{ display: "block" }}>
      <label htmlFor={fieldId} style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 500, color: T.muted }}>
        {label}{required && <span style={{ color: T.danger }} aria-hidden="true"> *</span>}
      </label>
      <input
        id={fieldId} type={type} required={required}
        aria-invalid={!!error} aria-required={required || undefined}
        aria-describedby={[error ? errId : null, help ? helpId : null].filter(Boolean).join(" ") || undefined}
        style={{
          width: "100%", padding: "10px 12px", fontSize: 14, color: T.text,
          background: T.ink, border: `1px solid ${error ? T.danger : T.line}`,
          borderRadius: 10, outline: "none", fontFamily: "inherit",
          transition: "border-color .15s",
        }}
        onFocus={(e) => !error && (e.currentTarget.style.borderColor = "rgba(61,242,179,.6)")}
        onBlur={(e) => !error && (e.currentTarget.style.borderColor = T.line)}
        {...rest}
      />
      {help && !error && <p id={helpId} style={{ margin: "6px 0 0", fontSize: 12, color: T.muted }}>{help}</p>}
      {error && <p id={errId} role="alert" style={{ margin: "6px 0 0", fontSize: 12, color: T.danger }}>{error}</p>}
    </div>
  );
}

/* --- Toast system: context + ARIA live region --- */
const ToastCtx = createContext(null);
function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}
function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((t) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev, { id, ...t }]);
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), t.duration ?? 4000);
  }, []);
  const tones = { success: T.accent, error: T.danger, info: T.info };
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      {/* polite for success/info; the role=alert items announce assertively */}
      <div aria-live="polite" style={{ position: "fixed", bottom: 16, right: 16, display: "flex", flexDirection: "column", gap: 8, zIndex: 50, maxWidth: "calc(100vw - 32px)" }}>
        {toasts.map((t) => (
          <div key={t.id} role={t.type === "error" ? "alert" : "status"}
            style={{
              display: "flex", alignItems: "center", gap: 10, padding: "11px 14px",
              background: T.panel2, border: `1px solid ${T.line}`, borderLeft: `3px solid ${tones[t.type] ?? T.info}`,
              borderRadius: 10, fontSize: 14, animation: "rise .3s ease both", boxShadow: "0 10px 30px rgba(0,0,0,.4)",
            }}>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* --- Modal: focus trap, Escape, scroll lock, ARIA dialog --- */
function Modal({ open, onClose, title, children, footer }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement;
    const node = ref.current;
    const focusables = () => node.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])');
    const first = focusables()[0]; first && first.focus();
    function onKey(e) {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const f = Array.from(focusables()); if (!f.length) return;
        const [a, z] = [f[0], f[f.length - 1]];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); prev && prev.focus && prev.focus(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.6)", display: "grid", placeItems: "center", padding: 16, zIndex: 40, animation: "fadein .2s" }}>
      <Card ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}
        style={{ width: "min(520px,100%)", padding: 0, animation: "rise .3s ease both", background: T.panel }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 20px", borderBottom: `1px solid ${T.line}` }}>
          <h2 id={titleId} className="display" style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{title}</h2>
          <button onClick={onClose} aria-label="Close dialog" style={{ background: "none", border: "none", color: T.muted, fontSize: 22, cursor: "pointer", lineHeight: 1 }}>×</button>
        </div>
        <div style={{ padding: 20 }}>{children}</div>
        {footer && <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "14px 20px", borderTop: `1px solid ${T.line}` }}>{footer}</div>}
      </Card>
    </div>
  );
}

/* --- KPI stat card with loading + delta --- */
function StatCard({ label, value, delta, tone = "text", loading }) {
  const colors = { text: T.text, accent: T.accent, danger: T.danger, info: T.info, warn: T.warn };
  return (
    <Card style={{ padding: 18 }}>
      <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".06em", color: T.muted }}>{label}</div>
      {loading
        ? <div style={{ marginTop: 12 }}><Skeleton w="60%" h={28} /></div>
        : <div className="num" style={{ marginTop: 8, fontSize: 28, fontWeight: 600, color: colors[tone] }}>{value}</div>}
      {!loading && delta != null && (
        <div className="num" style={{ marginTop: 4, fontSize: 12, color: delta >= 0 ? T.accent : T.danger }}>
          {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}%
        </div>
      )}
    </Card>
  );
}

/* --- DataTable: the workhorse. loading / empty / error states, responsive
       (cards on mobile), scoped headers, caption for screen readers --- */
function DataTable({ columns, rows, loading, error, onRetry, caption, emptyTitle = "Nothing here yet", emptyHint, rowKey }) {
  const isMobile = useIsMobile();

  if (error) {
    return (
      <Card style={{ padding: 32, textAlign: "center" }} role="alert">
        <div style={{ fontSize: 26, marginBottom: 8 }} aria-hidden="true">⚠️</div>
        <p className="display" style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700 }}>Couldn't load data</p>
        <p style={{ margin: "0 0 16px", fontSize: 13, color: T.muted }}>{error}</p>
        {onRetry && <Button variant="ghost" size="sm" onClick={onRetry}>Try again</Button>}
      </Card>
    );
  }

  if (loading) {
    return (
      <Card style={{ overflow: "hidden" }} aria-busy="true">
        <div className="sr-only" role="status">Loading table data</div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} style={{ display: "flex", gap: 12 }}>
              {columns.map((c, j) => <Skeleton key={j} w={`${100 / columns.length}%`} />)}
            </div>
          ))}
        </div>
      </Card>
    );
  }

  if (!rows.length) {
    return (
      <Card style={{ padding: 40, textAlign: "center" }}>
        <div style={{ fontSize: 26, marginBottom: 8 }} aria-hidden="true">📭</div>
        <p className="display" style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700 }}>{emptyTitle}</p>
        {emptyHint && <p style={{ margin: 0, fontSize: 13, color: T.muted }}>{emptyHint}</p>}
      </Card>
    );
  }

  // Mobile: render each row as a stacked card (no horizontal scroll).
  if (isMobile) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span className="sr-only">{caption}</span>
        {rows.map((row) => (
          <Card key={rowKey(row)} style={{ padding: 14 }}>
            {columns.map((c) => (
              <div key={c.key} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "4px 0" }}>
                <span style={{ fontSize: 12, color: T.muted }}>{c.header}</span>
                <span style={{ fontSize: 13, textAlign: "right" }}>{c.render ? c.render(row) : row[c.key]}</span>
              </div>
            ))}
          </Card>
        ))}
      </div>
    );
  }

  return (
    <Card style={{ overflow: "hidden" }}>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr style={{ borderBottom: `1px solid ${T.line}` }}>
              {columns.map((c) => (
                <th key={c.key} scope="col" style={{
                  textAlign: c.align ?? "left", padding: "12px 16px", fontSize: 11,
                  textTransform: "uppercase", letterSpacing: ".05em", color: T.muted, fontWeight: 600,
                }}>{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} style={{ borderBottom: `1px solid rgba(38,44,59,.6)` }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,.02)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                {columns.map((c) => (
                  <td key={c.key} style={{ padding: "12px 16px", textAlign: c.align ?? "left" }}>
                    {c.render ? c.render(row) : row[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/* --- responsive hook --- */
function useIsMobile(bp = 640) {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width:${bp}px)`);
    const on = () => setM(mq.matches); on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [bp]);
  return m;
}

/* ============================== SHOWCASE =================================== */

const SAMPLE = [
  { id: "1", ref: "A-1001", customer: "Ayesha Khan", city: "Lahore", cod: 3200, courier: "PostEx", cn: "PE0098121", status: "DELIVERED" },
  { id: "2", ref: "A-1002", customer: "Bilal Ahmed", city: "Karachi", cod: 1800, courier: "Leopards", cn: "LE5521093", status: "OUT_FOR_DELIVERY" },
  { id: "3", ref: "A-1003", customer: "Sana Tariq", city: "Islamabad", cod: 5400, courier: "PostEx", cn: "PE0098144", status: "RTO_INITIATED" },
  { id: "4", ref: "A-1004", customer: "Usman Sheikh", city: "Lahore", cod: 2100, courier: "Leopards", cn: "LE5521120", status: "IN_TRANSIT" },
];
const PKR = (n) => "PKR " + n.toLocaleString("en-US");

function Section({ title, subtitle, children }) {
  return (
    <section style={{ marginBottom: 40 }}>
      <h2 className="display" style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: ".1em", color: T.accent, margin: "0 0 2px" }}>{title}</h2>
      {subtitle && <p style={{ margin: "0 0 16px", fontSize: 13, color: T.muted }}>{subtitle}</p>}
      {children}
    </section>
  );
}

function DemoInner() {
  const { push } = useToast();
  const [tableState, setTableState] = useState("data"); // data | loading | empty | error
  const [modal, setModal] = useState(false);
  const [fieldErr, setFieldErr] = useState("");

  const columns = [
    { key: "ref", header: "Ref", render: (r) => <span className="num" style={{ color: T.accent }}>{r.ref}</span> },
    { key: "customer", header: "Customer" },
    { key: "city", header: "City", render: (r) => <span style={{ color: T.muted }}>{r.city}</span> },
    { key: "cod", header: "COD", align: "right", render: (r) => <span className="num">{PKR(r.cod)}</span> },
    { key: "courier", header: "Courier", render: (r) => <span style={{ color: T.muted }}>{r.courier}</span> },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
  ];
  const rows = tableState === "data" ? SAMPLE : [];

  return (
    <div className="cod-root grid-tex">
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "40px 20px 80px" }}>
        {/* Header */}
        <header className="rise" style={{ marginBottom: 40 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, background: T.accent }} aria-hidden="true" />
            <span className="display" style={{ fontSize: 20, fontWeight: 800 }}>COD Autopilot</span>
            <Badge tone="muted">UI Kit</Badge>
          </div>
          <h1 className="display" style={{ fontSize: 32, fontWeight: 800, margin: "0 0 6px", lineHeight: 1.1 }}>
            Production component library
          </h1>
          <p style={{ fontSize: 15, color: T.muted, margin: 0, maxWidth: 560 }}>
            Accessible, responsive, state-complete building blocks. Every component handles loading,
            empty, and error states — and is fully keyboard navigable. Try tabbing through.
          </p>
        </header>

        {/* KPI cards */}
        <Section title="Stat cards" subtitle="KPIs with loading + delta. Resize the window — they reflow.">
          <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
            <StatCard label="In transit" value="142" tone="info" delta={8} />
            <StatCard label="Delivered" value="1,038" tone="accent" delta={12} />
            <StatCard label="RTO rate" value="17%" tone="accent" delta={-4} />
            <StatCard label="Cash leakage" value="PKR 8,400" tone="danger" delta={3} />
            <StatCard label="Loading…" loading />
          </div>
        </Section>

        {/* Buttons */}
        <Section title="Buttons" subtitle="Variants, sizes, loading & disabled. Real focus rings.">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            <Button onClick={() => push({ type: "success", message: "Order booked with courier ✓" })}>Book order</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="subtle">Subtle</Button>
            <Button variant="danger" onClick={() => push({ type: "error", message: "Reconciliation failed — retrying" })}>Danger</Button>
            <Button loading>Saving</Button>
            <Button disabled>Disabled</Button>
            <Button size="sm">Small</Button>
            <Button size="lg">Large</Button>
          </div>
        </Section>

        {/* Badges */}
        <Section title="Status badges" subtitle="Semantic colour mapping across the order lifecycle.">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {["NEW", "BOOKED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "FAILED_ATTEMPT", "RTO_INITIATED", "MATCHED", "SHORT", "DELIVERED_UNREMITTED"]
              .map((s) => <StatusBadge key={s} status={s} />)}
          </div>
        </Section>

        {/* Form */}
        <Section title="Form fields" subtitle="Labels, help text, and inline errors are programmatically associated (try submitting empty).">
          <Card style={{ padding: 20, maxWidth: 420 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Field label="Consignment number" placeholder="PE0098121" help="As printed on the courier slip." required />
              <Field label="COD amount" type="number" placeholder="0" error={fieldErr} required />
              <Button fullWidth onClick={() => {
                setFieldErr(fieldErr ? "" : "Amount must be greater than zero.");
              }}>{fieldErr ? "Clear error" : "Validate (demo)"}</Button>
            </div>
          </Card>
        </Section>

        {/* DataTable with switchable states */}
        <Section title="Data table" subtitle="The workhorse. Switch states below; shrink the window to see it become cards on mobile.">
          <div role="tablist" aria-label="Table state" style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
            {["data", "loading", "empty", "error"].map((s) => (
              <button key={s} role="tab" aria-selected={tableState === s} onClick={() => setTableState(s)}
                style={{
                  padding: "6px 12px", fontSize: 13, borderRadius: 8, cursor: "pointer",
                  fontFamily: "inherit", textTransform: "capitalize",
                  background: tableState === s ? "rgba(61,242,179,.12)" : "transparent",
                  color: tableState === s ? T.accent : T.muted,
                  border: `1px solid ${tableState === s ? "rgba(61,242,179,.3)" : T.line}`,
                }}>{s}</button>
            ))}
          </div>
          <DataTable
            columns={columns} rows={rows} rowKey={(r) => r.id}
            loading={tableState === "loading"}
            error={tableState === "error" ? "The reconciliation service timed out." : null}
            onRetry={() => setTableState("data")}
            caption="Recent orders with courier and COD status"
            emptyTitle="No orders yet" emptyHint="Create your first order to see it here."
          />
        </Section>

        {/* Modal + Toast */}
        <Section title="Modal & toasts" subtitle="Focus-trapped dialog (Esc to close, Tab cycles inside). Toasts announce via ARIA live regions.">
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Button onClick={() => setModal(true)}>Open dialog</Button>
            <Button variant="ghost" onClick={() => push({ type: "info", message: "12 parcels out for delivery today" })}>Info toast</Button>
          </div>
        </Section>

        <Modal open={modal} onClose={() => setModal(false)} title="Confirm booking"
          footer={<>
            <Button variant="ghost" onClick={() => setModal(false)}>Cancel</Button>
            <Button onClick={() => { setModal(false); push({ type: "success", message: "Booked ✓" }); }}>Confirm</Button>
          </>}>
          <p style={{ margin: 0, fontSize: 14, color: T.muted, lineHeight: 1.6 }}>
            Book order <span className="num" style={{ color: T.accent }}>A-1001</span> with PostEx for{" "}
            <span className="num">{PKR(3200)}</span> COD? The customer will get a WhatsApp confirmation.
          </p>
        </Modal>

        <footer style={{ marginTop: 56, paddingTop: 20, borderTop: `1px solid ${T.line}`, fontSize: 12, color: T.muted }}>
          Keyboard: <kbd>Tab</kbd> to navigate · <kbd>Esc</kbd> closes the dialog · all interactive elements show a focus ring.
          Respects <span className="num">prefers-reduced-motion</span>.
        </footer>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <>
      <Foundation />
      <ToastProvider><DemoInner /></ToastProvider>
    </>
  );
}
