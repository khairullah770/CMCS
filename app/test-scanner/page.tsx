"use client";

import { useEffect, useState } from "react";

export default function TestScannerPage() {
  const [status, setStatus] = useState("Initializing...");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ loaded: 0, total: 0 });

  useEffect(() => {
    let worker: Worker | null = null;

    const init = async () => {
      try {
        setStatus("Creating worker...");
        worker = new Worker("/document-scanner-worker.js");

        worker.onmessage = (e) => {
          const msg = e.data;
          
          if (msg.type === "progress") {
            setProgress({ loaded: msg.loaded || 0, total: msg.total || 0 });
            const pct = msg.total ? Math.round((msg.loaded / msg.total) * 100) : 0;
            setStatus(`Downloading OpenCV... ${pct}%`);
          } else if (msg.type === "ready") {
            setStatus("✓ Scanner ready!");
          } else if (msg.type === "error") {
            setError(msg.error || "Unknown error");
            setStatus("✗ Failed to load scanner");
          }
        };

        worker.onerror = (err) => {
          setError(err.message || "Worker error");
          setStatus("✗ Worker failed");
        };

        setStatus("Initializing OpenCV...");
        worker.postMessage({ type: "init" });
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setStatus("✗ Failed to create worker");
      }
    };

    init();

    return () => {
      worker?.terminate();
    };
  }, []);

  const progressPct = progress.total ? Math.round((progress.loaded / progress.total) * 100) : 0;
  const loadedMB = (progress.loaded / 1_000_000).toFixed(2);
  const totalMB = (progress.total / 1_000_000).toFixed(2);

  return (
    <div style={{ padding: "20px", fontFamily: "system-ui, sans-serif", maxWidth: "600px", margin: "0 auto" }}>
      <h1>Scanner Engine Test</h1>
      
      <div
        style={{
          marginTop: "20px",
          padding: "20px",
          backgroundColor: error ? "#fee2e2" : status.includes("ready") ? "#dcfce7" : "#fef3c7",
          borderRadius: "8px",
        }}
      >
        <h2 style={{ marginTop: 0 }}>Status</h2>
        <p style={{ fontSize: "18px", fontWeight: "600" }}>{status}</p>
        
        {progress.total > 0 && (
          <div>
            <div
              style={{
                marginTop: "10px",
                height: "20px",
                backgroundColor: "#e5e7eb",
                borderRadius: "10px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  backgroundColor: "#3b82f6",
                  width: `${progressPct}%`,
                  transition: "width 0.3s",
                }}
              />
            </div>
            <p style={{ marginTop: "10px", fontSize: "14px", color: "#666" }}>
              {loadedMB} MB / {totalMB} MB ({progressPct}%)
            </p>
          </div>
        )}

        {error && (
          <div style={{ marginTop: "15px", padding: "10px", backgroundColor: "#fff", borderRadius: "6px" }}>
            <strong style={{ color: "#dc2626" }}>Error:</strong>
            <pre style={{ marginTop: "5px", fontSize: "12px", whiteSpace: "pre-wrap", color: "#991b1b" }}>
              {error}
            </pre>
          </div>
        )}
      </div>

      <div style={{ marginTop: "20px", fontSize: "14px", color: "#666" }}>
        <h3>What's happening?</h3>
        <p>
          The scanner is downloading OpenCV.js (8.3 MB) from docs.opencv.org. This is a one-time download
          that gets cached in your browser.
        </p>
        
        <h3 style={{ marginTop: "15px" }}>Troubleshooting</h3>
        <ul style={{ marginLeft: "20px" }}>
          <li>Make sure you have a stable internet connection</li>
          <li>The download may take 10-30 seconds on mobile networks</li>
          <li>Once cached, it will load instantly next time</li>
          <li>Check browser console (DevTools) for errors</li>
        </ul>
      </div>

      <div style={{ marginTop: "30px" }}>
        <a
          href="/"
          style={{
            display: "inline-block",
            padding: "10px 20px",
            backgroundColor: "#6366f1",
            color: "#fff",
            textDecoration: "none",
            borderRadius: "6px",
          }}
        >
          ← Back to CMCS
        </a>
      </div>
    </div>
  );
}
