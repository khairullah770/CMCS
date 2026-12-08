"use client";

import { useEffect, useState } from "react";

interface SecurityCheck {
  isSecureContext: boolean;
  protocol: string;
  hostname: string;
  port: string;
  hasMediaDevices: boolean;
  hasGetUserMedia: boolean;
  userAgent: string;
}

export default function TestCameraPage() {
  const [check, setCheck] = useState<SecurityCheck | null>(null);
  const [cameraTest, setCameraTest] = useState<"idle" | "requesting" | "granted" | "denied">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    setCheck({
      isSecureContext: window.isSecureContext,
      protocol: window.location.protocol,
      hostname: window.location.hostname,
      port: window.location.port || "(default)",
      hasMediaDevices: !!navigator.mediaDevices,
      hasGetUserMedia: !!navigator.mediaDevices?.getUserMedia,
      userAgent: navigator.userAgent,
    });
  }, []);

  const testCamera = async () => {
    setCameraTest("requesting");
    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });

      setCameraTest("granted");
      
      // Stop the stream immediately
      stream.getTracks().forEach((track) => track.stop());
    } catch (err) {
      setCameraTest("denied");
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(String(err));
      }
    }
  };

  if (!check) {
    return (
      <div style={{ padding: "20px", fontFamily: "system-ui, sans-serif" }}>
        <h1>Loading...</h1>
      </div>
    );
  }

  const allGood = check.isSecureContext && check.hasMediaDevices && check.hasGetUserMedia;

  return (
    <div style={{ padding: "20px", fontFamily: "system-ui, sans-serif", maxWidth: "800px", margin: "0 auto" }}>
      <h1 style={{ color: "#333" }}>CMCS Camera HTTPS Test</h1>
      <p style={{ color: "#666", fontSize: "14px" }}>
        This page verifies that your HTTPS setup is working correctly for camera access.
      </p>

      <div
        style={{
          marginTop: "30px",
          padding: "20px",
          backgroundColor: allGood ? "#dcfce7" : "#fee2e2",
          borderRadius: "8px",
          border: `2px solid ${allGood ? "#22c55e" : "#ef4444"}`,
        }}
      >
        <h2 style={{ marginTop: 0, color: allGood ? "#16a34a" : "#dc2626" }}>
          {allGood ? "✓ All Checks Passed" : "✗ Issues Detected"}
        </h2>
      </div>

      <div style={{ marginTop: "30px" }}>
        <h3 style={{ color: "#333" }}>Security Context</h3>
        <table className="camera-test-table" style={{ width: "100%", borderCollapse: "collapse" }}>
          <tbody>
            <tr style={{ borderBottom: "1px solid #e5e7eb" }}>
              <td style={{ padding: "12px 8px", fontWeight: "600" }}>Secure Context</td>
              <td style={{ padding: "12px 8px", color: check.isSecureContext ? "#16a34a" : "#dc2626" }}>
                {check.isSecureContext ? "✓ Yes (HTTPS or localhost)" : "✗ No (HTTP)"}
              </td>
            </tr>
            <tr style={{ borderBottom: "1px solid #e5e7eb" }}>
              <td style={{ padding: "12px 8px", fontWeight: "600" }}>Protocol</td>
              <td style={{ padding: "12px 8px" }}>{check.protocol}</td>
            </tr>
            <tr style={{ borderBottom: "1px solid #e5e7eb" }}>
              <td style={{ padding: "12px 8px", fontWeight: "600" }}>Hostname</td>
              <td style={{ padding: "12px 8px" }}>{check.hostname}</td>
            </tr>
            <tr style={{ borderBottom: "1px solid #e5e7eb" }}>
              <td style={{ padding: "12px 8px", fontWeight: "600" }}>Port</td>
              <td style={{ padding: "12px 8px" }}>{check.port}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div style={{ marginTop: "30px" }}>
        <h3 style={{ color: "#333" }}>Camera API Availability</h3>
        <table className="camera-test-table" style={{ width: "100%", borderCollapse: "collapse" }}>
          <tbody>
            <tr style={{ borderBottom: "1px solid #e5e7eb" }}>
              <td style={{ padding: "12px 8px", fontWeight: "600" }}>navigator.mediaDevices</td>
              <td style={{ padding: "12px 8px", color: check.hasMediaDevices ? "#16a34a" : "#dc2626" }}>
                {check.hasMediaDevices ? "✓ Available" : "✗ Not Available"}
              </td>
            </tr>
            <tr style={{ borderBottom: "1px solid #e5e7eb" }}>
              <td style={{ padding: "12px 8px", fontWeight: "600" }}>getUserMedia</td>
              <td style={{ padding: "12px 8px", color: check.hasGetUserMedia ? "#16a34a" : "#dc2626" }}>
                {check.hasGetUserMedia ? "✓ Available" : "✗ Not Available"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div style={{ marginTop: "30px" }}>
        <h3 style={{ color: "#333" }}>Camera Permission Test</h3>
        <p style={{ color: "#666", fontSize: "14px", marginBottom: "15px" }}>
          Click the button below to test camera access. This will request camera permission.
        </p>

        <button
          onClick={testCamera}
          disabled={cameraTest === "requesting" || !check.hasGetUserMedia}
          style={{
            padding: "12px 24px",
            fontSize: "16px",
            fontWeight: "600",
            color: "#fff",
            backgroundColor: check.hasGetUserMedia ? "#3b82f6" : "#9ca3af",
            border: "none",
            borderRadius: "6px",
            cursor: check.hasGetUserMedia ? "pointer" : "not-allowed",
            opacity: cameraTest === "requesting" ? 0.7 : 1,
          }}
        >
          {cameraTest === "requesting" ? "Testing..." : "Test Camera Access"}
        </button>

        {cameraTest === "granted" && (
          <div
            style={{
              marginTop: "15px",
              padding: "15px",
              backgroundColor: "#dcfce7",
              borderRadius: "6px",
              color: "#166534",
            }}
          >
            ✓ Camera access granted! The scanner will work correctly.
          </div>
        )}

        {cameraTest === "denied" && (
          <div
            style={{
              marginTop: "15px",
              padding: "15px",
              backgroundColor: "#fee2e2",
              borderRadius: "6px",
              color: "#991b1b",
            }}
          >
            <strong>✗ Camera access denied</strong>
            <p style={{ marginTop: "10px", marginBottom: 0, fontSize: "14px" }}>
              {error || "Camera permission was denied. Grant permission in site settings and try again."}
            </p>
          </div>
        )}
      </div>

      <div style={{ marginTop: "30px" }}>
        <h3 style={{ color: "#333" }}>Device Information</h3>
        <div
          style={{
            padding: "12px",
            backgroundColor: "#f3f4f6",
            borderRadius: "6px",
            fontSize: "12px",
            fontFamily: "monospace",
            wordBreak: "break-all",
          }}
        >
          {check.userAgent}
        </div>
      </div>

      {!check.isSecureContext && (
        <div
          style={{
            marginTop: "30px",
            padding: "20px",
            backgroundColor: "#fef3c7",
            borderRadius: "8px",
            borderLeft: "4px solid #f59e0b",
          }}
        >
          <h3 style={{ marginTop: 0, color: "#92400e" }}>Action Required</h3>
          <p style={{ color: "#78350f", marginBottom: "10px" }}>
            You are accessing this page over HTTP. Camera access requires HTTPS.
          </p>
          <ol style={{ color: "#78350f", marginBottom: "15px" }}>
            <li>On your Windows machine, run: <code>npm run dev:https</code></li>
            <li>
              Open: <code>https://{check.hostname}:3000/test-camera</code>
            </li>
          </ol>
          <a
            href={`https://${check.hostname}:3000/test-camera`}
            style={{
              display: "inline-block",
              padding: "10px 20px",
              backgroundColor: "#f59e0b",
              color: "#fff",
              textDecoration: "none",
              borderRadius: "6px",
              fontWeight: "600",
            }}
          >
            Switch to HTTPS →
          </a>
        </div>
      )}

      <div style={{ marginTop: "40px", paddingTop: "20px", borderTop: "1px solid #e5e7eb" }}>
        <a
          href="/"
          style={{
            display: "inline-block",
            padding: "10px 20px",
            backgroundColor: "#6366f1",
            color: "#fff",
            textDecoration: "none",
            borderRadius: "6px",
            fontWeight: "600",
          }}
        >
          ← Back to CMCS
        </a>
      </div>
    </div>
  );
}
