"use client";

import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type AuditEntry = {
  event_id: string;
  occurred_at: string;
  account_email: string | null;
  user_id: string | null;
  result: string;
};

export default function AdminAuditPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadAudit() {
      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) {
          throw userError;
        }
        if (!user) {
          throw new Error("Sign in with an administrator account to view this page.");
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .single();

        if (profileError) {
          throw profileError;
        }
        if (profile.role !== "admin") {
          throw new Error("Only administrators can view login audit records.");
        }

        const { data, error: auditError } = await supabase.rpc(
          "get_admin_login_audit",
        );
        if (auditError) {
          throw auditError;
        }

        if (active) {
          setEntries((data ?? []) as AuditEntry[]);
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load login audit records.",
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadAudit();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="auth-page">
      <header className="site-header">
        <Link className="brand" href="/">
          <BrandLogo />
        </Link>
        <nav className="admin-nav" aria-label="Admin pages">
          <Link className="portal-switch" href="/dashboard">
            Operations
          </Link>
          <Link className="portal-switch" href="/admin/assistant">
            Market insight
          </Link>
          <Link className="portal-switch" href="/admin/products/new">
            Add product
          </Link>
          <Link className="portal-switch" href="/admin/stock">
            Receive stock
          </Link>
          <Link className="portal-switch" href="/notifications">
            Notifications
          </Link>
          <Link className="portal-switch" href="/admin/users">
            Manage users
          </Link>
          <Link className="portal-switch" href="/admin/login">
            Admin sign in
          </Link>
        </nav>
      </header>

      <section className="audit-layout">
        <div className="audit-heading">
          <div>
            <p className="eyebrow">Admin portal</p>
            <h1>Login audit</h1>
            <p className="welcome-description">
              Recent sign-in attempts across staff and admin accounts.
            </p>
          </div>
          <span className="audit-count">{entries.length} records</span>
        </div>

        {loading && <p className="audit-message">Loading audit records...</p>}
        {error && (
          <p aria-live="polite" className="notice notice-error" role="alert">
            {error}
          </p>
        )}
        {!loading && !error && entries.length === 0 && (
          <p className="audit-message">
            No login records found. Enable database audit logging in your
            Supabase Auth settings, then try again.
          </p>
        )}
        {!loading && !error && entries.length > 0 && (
          <div className="audit-table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th scope="col">Date and time</th>
                  <th scope="col">Account</th>
                  <th scope="col">User ID</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.event_id}>
                    <td>{new Date(entry.occurred_at).toLocaleString()}</td>
                    <td>{entry.account_email || "Unknown account"}</td>
                    <td>{entry.user_id || "Not available"}</td>
                    <td>
                      <span
                        className={`audit-result audit-result-${entry.result.toLowerCase()}`}
                      >
                        {entry.result}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer className="site-footer">
        <span>Yahweh Consolidated Services Limited</span>
        <span>Visible to administrators only</span>
      </footer>
    </main>
  );
}
