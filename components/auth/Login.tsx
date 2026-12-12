"use client";

import React, { FormEvent, useState } from "react";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import { useAuth } from "../../lib/context/AuthContext";

const demoAccounts = [
  { role: "CEO", email: "ceo@demo.chinar.tv", pass: "ChinarCEO@2026" },
  { role: "Operations", email: "hoo@demo.chinar.tv", pass: "ChinarOps@2026" },
  { role: "Finance", email: "finance@demo.chinar.tv", pass: "ChinarFinance@2026" },
  { role: "Technical", email: "technical@demo.chinar.tv", pass: "ChinarTech@2026" },
  { role: "Production", email: "production@demo.chinar.tv", pass: "ChinarProd@2026" },
  { role: "Admin", email: "admin@demo.chinar.tv", pass: "ChinarAdmin@2026" },
];

export function Login({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      await login(email, password);
      onLogin(); // Navigate to dashboard
    } catch (err: any) {
      setError(err.message || "Login failed. Please check your credentials.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section className="auth-screen">
      <div className="auth-hero">
        <img
          src="/assets/chinar-logo.png"
          alt="Chinar Media Consulting Services"
        />
        <div>
          <span>CMCS internal workspace</span>
          <h1>Production work, coordinated at Chinar</h1>
          <p>
            Coordinate projects, people, finance, and field operations in one
            shared CMCS workspace
          </p>
          <div className="auth-hero-highlights">
            <span><CheckCircle2 size={15} /> Project &amp; crew scheduling</span>
            <span><CheckCircle2 size={15} /> Quotations, invoices &amp; payments</span>
            <span><CheckCircle2 size={15} /> Role-based approvals</span>
          </div>
        </div>
        <div className="auth-hero-foot">
          <span>Chinar Media Consulting Services</span>
        </div>
      </div>
      <div className="auth-form-panel">
        <div className="auth-form-wrap">
          <div className="auth-form-head">
            <span className="eyebrow">Employee sign-in</span>
            <h2>Sign in to CMCS</h2>
            <p>Use your CMCS employee account</p>
          </div>
          <form className="auth-form" onSubmit={submit}>
            <label>
              Email address
              <input
                required
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                }}
                placeholder="you@chinar.tv"
                disabled={isLoading}
                autoFocus
              />
              <span className="auth-field-help">
                Use your CMCS employee email address
              </span>
            </label>
            <label>
              Password
              <div className="password-field">
                <input
                  required
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                  placeholder="Enter password"
                  disabled={isLoading}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShow(!show)}
                  disabled={isLoading}
                >
                  {show ? "Hide" : "Show"}
                </button>
              </div>
            </label>
            {error && <p className="auth-error">{error}</p>}
            <button className="auth-submit" type="submit" disabled={isLoading}>
              {isLoading ? "Signing in..." : "Sign in"} <ArrowUpRight size={16} />
            </button>
          </form>
          <details className="auth-demo-hint">
            <summary>Demo credentials</summary>
            <div className="auth-demo-accounts">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="auth-demo-account-btn"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.pass);
                    setError("");
                  }}
                >
                  <strong>{acc.role}</strong>
                  <span>{acc.email} / {acc.pass}</span>
                </button>
              ))}
            </div>
          </details>
          <p className="auth-authorized">For CMCS employees</p>
        </div>
      </div>
    </section>
  );
}
