"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100svh", display: "grid", placeItems: "center", padding: "1rem", background: "#0a0a0c", color: "#f4f4f5", fontFamily: "Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
        <main style={{ width: "min(100%, 28rem)", border: "1px solid rgba(255,255,255,.1)", borderRadius: ".75rem", padding: "1.5rem", background: "#121215", textAlign: "center" }} role="alert">
          <p style={{ margin: 0, color: "#60a5fa", fontSize: ".75rem", fontWeight: 600 }}>TCC</p>
          <h1 style={{ margin: ".5rem 0 0", fontSize: "1.25rem", fontWeight: 600 }}>TCC could not load</h1>
          <p style={{ margin: ".75rem 0 0", color: "rgba(244,244,245,.72)", lineHeight: 1.5 }}>Try again. If this continues, return to TCC later.</p>
          <button type="button" onClick={reset} style={{ minHeight: "2.75rem", marginTop: "1.25rem", border: 0, borderRadius: ".5rem", padding: "0 1.25rem", background: "#3b82f6", color: "#ffffff", fontWeight: 600 }}>Try again</button>
        </main>
      </body>
    </html>
  );
}
