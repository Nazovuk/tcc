"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100svh", display: "grid", placeItems: "center", padding: "1rem", background: "#07100d", color: "#f4f7f2", fontFamily: "Arial, Helvetica, sans-serif" }}>
        <main style={{ width: "min(100%, 28rem)", border: "1px solid rgba(255,255,255,.1)", borderRadius: ".5rem", padding: "1.5rem", background: "#101916", textAlign: "center" }} role="alert">
          <p style={{ margin: 0, color: "#55d6be", fontSize: ".75rem", fontWeight: 700 }}>TCC</p>
          <h1 style={{ margin: ".5rem 0 0", fontSize: "1.25rem" }}>TCC could not load</h1>
          <p style={{ margin: ".75rem 0 0", color: "rgba(244,247,242,.72)", lineHeight: 1.5 }}>Try again. If this continues, return to TCC later.</p>
          <button type="button" onClick={reset} style={{ minHeight: "2.75rem", marginTop: "1.25rem", border: 0, borderRadius: ".375rem", padding: "0 1rem", background: "#55d6be", color: "#07100d", fontWeight: 700 }}>Try again</button>
        </main>
      </body>
    </html>
  );
}
