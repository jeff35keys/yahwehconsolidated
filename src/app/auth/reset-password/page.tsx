"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { ShoppingHubLogo } from "@/components/ShoppingHubLogo";
import { EMC_SHOPPING_MART_ID } from "@/lib/businesses";
import {
  getBusinessLandingPath,
  getBusinessLoginPath,
} from "@/lib/businesses";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type PortalRole = "admin" | "staff";
type Notice = { kind: "success" | "error"; text: string };

export default function ResetPasswordPage() {
  const [role, setRole] = useState<PortalRole>("staff");
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [recoverySession, setRecoverySession] = useState(false);
  const [checkingLink, setCheckingLink] = useState(true);
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const hasRecoveryCode =
      params.has("code") || hashParams.get("type") === "recovery";
    const requestedRole = params.get("role");
    const requestedBusiness = params.get("business");

    if (requestedRole === "admin" || requestedRole === "staff") {
      setRole(requestedRole);
    }
    if (requestedBusiness && getBusinessLandingPath(requestedBusiness)) {
      setBusinessId(requestedBusiness);
    }

    const authError = params.get("error_description");
    if (authError) {
      setNotice({ kind: "error", text: authError });
      setCheckingLink(false);
      return () => {
        active = false;
      };
    }

    let supabase;
    try {
      supabase = createSupabaseBrowserClient();
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Password reset is not configured.",
      });
      setCheckingLink(false);
      return () => {
        active = false;
      };
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && event === "PASSWORD_RECOVERY" && session) {
        setRecoverySession(true);
      }
    });

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) {
          return;
        }
        if (error) {
          throw error;
        }
        if (data.session && hasRecoveryCode) {
          setRecoverySession(true);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setNotice({
            kind: "error",
            text:
              error instanceof Error
                ? error.message
                : "This password reset link is invalid or expired. Request a new one.",
          });
        }
      })
      .finally(() => {
        if (active) {
          setCheckingLink(false);
        }
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function requestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setNotice(null);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim().toLowerCase();

    try {
      const supabase = createSupabaseBrowserClient();
      const redirectParams = new URLSearchParams({ role });
      if (businessId) {
        redirectParams.set("business", businessId);
      }
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/reset-password?${redirectParams.toString()}`,
      });
      if (error) {
        throw error;
      }
      setNotice({
        kind: "success",
        text: "If an account exists for that email, a password reset link will be sent shortly. Check your inbox and spam folder.",
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not send a password reset email. Please try again.",
      });
    } finally {
      setPending(false);
    }
  }

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setNotice(null);

    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirmPassword = String(form.get("confirmPassword") ?? "");
    if (password !== confirmPassword) {
      setNotice({ kind: "error", text: "The passwords do not match." });
      setPending(false);
      return;
    }

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        throw error;
      }
      setComplete(true);
      setNotice({
        kind: "success",
        text: "Your password has been updated. You can now sign in with it.",
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not update your password. Request a new reset link and try again.",
      });
    } finally {
      setPending(false);
    }
  }

  const loginHref = getBusinessLoginPath(role, businessId);
  const isShoppingHub = businessId === EMC_SHOPPING_MART_ID;

  return (
    <main className={`auth-page${isShoppingHub ? " auth-page-shopping" : ""}`}>
      <header className="site-header">
        <Link className="brand" href="/">
          {isShoppingHub ? <ShoppingHubLogo /> : <BrandLogo />}
          {isShoppingHub && <span>EMC Shopping Hub</span>}
        </Link>
      </header>
      <section className="auth-layout">
        <div className="welcome-copy">
          <p className="eyebrow">{role} portal</p>
          <h1>Reset your password.</h1>
          <p className="welcome-description">
            {recoverySession
              ? "Choose a new password for your account."
              : "We’ll email you a secure link to choose a new password."}
          </p>
        </div>
        <div className="auth-card">
          <div className="card-heading">
            <p className="eyebrow">Account recovery</p>
            <h2>{recoverySession ? "Choose a new password" : "Forgot password"}</h2>
            {!recoverySession && (
              <p>Enter the email address associated with your account.</p>
            )}
          </div>

          {checkingLink ? (
            <p aria-live="polite" className="welcome-description" role="status">
              Checking your password reset link...
            </p>
          ) : !complete ? (
            <form
              className="auth-form"
              onSubmit={recoverySession ? updatePassword : requestReset}
            >
              {recoverySession ? (
                <>
                  <label>
                    New password
                    <input
                      autoComplete="new-password"
                      minLength={8}
                      name="password"
                      placeholder="At least 8 characters"
                      required
                      type="password"
                    />
                  </label>
                  <label>
                    Confirm new password
                    <input
                      autoComplete="new-password"
                      minLength={8}
                      name="confirmPassword"
                      placeholder="Enter your new password again"
                      required
                      type="password"
                    />
                  </label>
                </>
              ) : (
                <label>
                  Email address
                  <input
                    autoComplete="email"
                    name="email"
                    placeholder="you@example.com"
                    required
                    type="email"
                  />
                </label>
              )}
              {notice && (
                <p
                  aria-live="polite"
                  className={`notice notice-${notice.kind}`}
                  role={notice.kind === "error" ? "alert" : "status"}
                >
                  {notice.text}
                </p>
              )}
              <button className="submit-button" disabled={pending} type="submit">
                {pending
                  ? "Please wait..."
                  : recoverySession
                    ? "Update password"
                    : "Send reset link"}
              </button>
            </form>
          ) : (
            <p
              aria-live="polite"
              className="notice notice-success"
              role="status"
            >
              {notice?.text}
            </p>
          )}

          {notice?.kind === "error" && !checkingLink && (
            <p className="form-footer">
              <Link href={`/auth/reset-password?role=${role}${businessId ? `&business=${encodeURIComponent(businessId)}` : ""}`}>
                Request another reset link
              </Link>
            </p>
          )}
          <p className="form-footer">
            <Link href={loginHref}>Return to {role} sign in</Link>
          </p>
        </div>
      </section>
      <footer className="site-footer">
        <span>
          {isShoppingHub
            ? "EMC Shopping Hub"
            : "Yahweh Consolidated Services Limited"}
        </span>
        <span>Account recovery</span>
      </footer>
    </main>
  );
}
