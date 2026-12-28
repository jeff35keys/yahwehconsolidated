"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BrandLogo } from "@/components/BrandLogo";
import { ShoppingHubLogo } from "@/components/ShoppingHubLogo";
import { useToast } from "@/components/ToastProvider";
import {
  EMC_SHOPPING_MART_ID,
  getBusinessLandingPath,
  getBusinessLoginPath,
} from "@/lib/businesses";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type AuthFormProps = {
  role: "admin" | "staff";
  mode: "login" | "register";
};

type Notice = {
  kind: "success" | "error";
  text: string;
};

export function AuthForm({ role, mode }: AuthFormProps) {
  const isRegister = mode === "register";
  const router = useRouter();
  const showToast = useToast();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [showPasswords, setShowPasswords] = useState(false);
  const [showGoogleOptions, setShowGoogleOptions] = useState(false);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [businessChecked, setBusinessChecked] = useState(false);

  useEffect(() => {
    const selectedBusiness = new URLSearchParams(
      window.location.search,
    ).get("business");
    if (selectedBusiness && getBusinessLandingPath(selectedBusiness)) {
      setBusinessId(selectedBusiness);
      setBusinessChecked(true);
      return;
    }

    router.replace("/");
  }, [router]);

  useEffect(() => {
    if (isRegister) {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const registration = params.get("registered");
    if (registration !== "ready" && registration !== "confirm") {
      return;
    }

    showToast(
      registration === "confirm"
        ? "Your account has been created. Check your email and confirm your address before signing in."
        : `Your account has been created. Sign in with the credentials you registered.${role === "admin" ? " Admin access must still be enabled by the project owner." : ""}`,
    );
    const businessId = params.get("business");
    const businessQuery = businessId
      ? `?business=${encodeURIComponent(businessId)}`
      : "";
    router.replace(`${window.location.pathname}${businessQuery}`, {
      scroll: false,
    });
  }, [isRegister, role, router, showToast]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    setPending(true);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const password = String(form.get("password") ?? "");

    try {
      const supabase = createSupabaseBrowserClient();
      const businessId = new URLSearchParams(window.location.search).get(
        "business",
      );
      if (businessId && !getBusinessLandingPath(businessId)) {
        throw new Error("The selected business could not be verified.");
      }

      if (isRegister) {
        const name = String(form.get("name") ?? "").trim();
        const confirmPassword = String(form.get("confirmPassword") ?? "");

        if (password !== confirmPassword) {
          setNotice({ kind: "error", text: "The passwords do not match." });
          return;
        }

        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: name },
            emailRedirectTo: `${window.location.origin}${getBusinessLoginPath(role, businessId)}`,
          },
        });

        if (error) {
          throw error;
        }

        const loginUrl = new URL(
          getBusinessLoginPath(role, businessId),
          window.location.origin,
        );
        loginUrl.searchParams.set(
          "registered",
          data.session ? "ready" : "confirm",
        );
        router.replace(`${loginUrl.pathname}${loginUrl.search}`);
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        throw error;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", data.user.id)
        .single();

      if (profileError) {
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
          throw new Error(
            "Your account profile could not be verified, and your session could not be cleared. Sign out manually and ask the project owner to check the Supabase schema setup.",
          );
        }
        throw new Error(
          "Your account profile could not be verified. Ask the project owner to check the Supabase schema setup.",
        );
      }

      if (profile.role !== role) {
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
          throw new Error(
            "This account does not have access to this portal, and its session could not be cleared. Sign out manually.",
          );
        }
        setNotice({
          kind: "error",
          text:
            role === "admin"
              ? "This account does not have administrator access. Contact the project owner."
              : "This account is not registered as staff. Use the administrator sign-in page or contact the project owner.",
        });
        return;
      }

      const businessDestination = getBusinessLandingPath(
        new URLSearchParams(window.location.search).get("business"),
      );
      if (!businessDestination) {
        throw new Error("Select a business before signing in.");
      }
      router.replace(businessDestination);
      router.refresh();
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
      });
    } finally {
      setPending(false);
    }
  }

  function handleGoogleAuth() {
    setNotice(null);
    if (isRegister) {
      void startGoogleAuth();
      return;
    }

    setShowGoogleOptions(true);
  }

  async function startGoogleAuth() {
    setNotice(null);
    setShowGoogleOptions(false);
    setPending(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const params = new URLSearchParams(window.location.search);
      const businessId = params.get("business");
      if (businessId && !getBusinessLandingPath(businessId)) {
        throw new Error("The selected business could not be verified.");
      }
      const callbackParams = new URLSearchParams({ role });
      if (businessId) {
        callbackParams.set("business", businessId);
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?${callbackParams}`,
          queryParams: {
            prompt: "select_account",
          },
        },
      });

      if (error) {
        throw error;
      }
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not start Google sign-in. Please try again.",
      });
      setPending(false);
    }
  }

  const otherRole = role === "admin" ? "staff" : "admin";
  const selectedBusinessName =
    businessId === EMC_SHOPPING_MART_ID
      ? "EMC Shopping Hub"
      : null;
  const otherRoleHref = getBusinessLoginPath(otherRole, businessId);
  const isShoppingHub = businessId === EMC_SHOPPING_MART_ID;
  const switchHref = isRegister
    ? getBusinessLoginPath(role, businessId)
    : `/${role}/register${businessId ? `?business=${encodeURIComponent(businessId)}` : ""}`;

  if (!businessChecked) {
    return (
      <main className={`auth-page${isShoppingHub ? " auth-page-shopping" : ""}`}>
        <section aria-live="polite" className="auth-callback-card">
          <p className="eyebrow">Business portal</p>
          <p className="welcome-description">
            Returning to business selection...
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className={`auth-page${isShoppingHub ? " auth-page-shopping" : ""}`}>
      <header className="site-header">
        <Link className="brand" href="/">
          {isShoppingHub ? <ShoppingHubLogo /> : <BrandLogo />}
          {isShoppingHub && <span>EMC Shopping Hub</span>}
        </Link>
        <Link className="portal-switch" href={otherRoleHref}>
          {otherRole === "admin" ? "Admin sign in" : "Staff sign in"}
        </Link>
      </header>

      <section className="auth-layout">
        <div className="welcome-copy">
          <Link className="business-back-link auth-home-link" href="/">
            ← Home / Services
          </Link>
          <p className="eyebrow">{role} portal</p>
          {selectedBusinessName && (
            <p className="auth-business-name">{selectedBusinessName}</p>
          )}
          <h1>
            {isRegister ? "Create your account." : "Welcome back."}
          </h1>
          <p className="welcome-description">
            Secure access for {role === "admin" ? "administrators" : "staff"}.
            Sign in with your email and password to continue.
          </p>
          {role === "admin" && (
            <p className="admin-note">
              Administrator accounts are created by an existing administrator.
            </p>
          )}
        </div>

        <div className="auth-card">
          <div className="card-heading">
            <p className="eyebrow">{role === "admin" ? "Admin access" : "Team access"}</p>
            <h2>{isRegister ? "Create account" : "Sign in"}</h2>
            <p>
              {isRegister
                ? "Enter your details to get started."
                : "Enter your account details below."}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            {isRegister && (
              <label>
                Full name
                <input
                  autoComplete="name"
                  name="name"
                  placeholder="Your full name"
                  required
                  type="text"
                />
              </label>
            )}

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

            <label>
              Password
              <input
                autoComplete={isRegister ? "new-password" : "current-password"}
                minLength={isRegister ? 8 : undefined}
                name="password"
                placeholder={isRegister ? "At least 8 characters" : "Your password"}
                required
                type={showPasswords ? "text" : "password"}
              />
            </label>

            {isRegister && (
              <label>
                Confirm password
                <input
                  autoComplete="new-password"
                  minLength={8}
                  name="confirmPassword"
                  placeholder="Enter your password again"
                  required
                  type={showPasswords ? "text" : "password"}
                />
              </label>
            )}

            <label className="show-password-toggle">
              <input
                checked={showPasswords}
                onChange={(event) => setShowPasswords(event.target.checked)}
                type="checkbox"
              />
              Show password{isRegister ? "s" : ""}
            </label>

            {notice && (
              <p
                aria-live="polite"
                className={`notice notice-${notice.kind}`}
                role={notice.kind === "error" ? "alert" : "status"}
              >
                {notice.text}
              </p>
            )}

            {role === "admin" &&
              !isRegister &&
              notice?.kind === "success" && (
                <nav className="admin-nav" aria-label="Admin pages">
                  <Link className="portal-switch" href="/admin/audit">
                    View login audit
                  </Link>
                  <Link className="portal-switch" href="/admin/users">
                    Manage users
                  </Link>
                </nav>
              )}

            <button className="submit-button" disabled={pending} type="submit">
              {pending
                ? "Please wait..."
                : isRegister
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>

          {!isRegister && (
            <p className="form-footer">
              <Link
                href={`/auth/reset-password?role=${role}${businessId ? `&business=${encodeURIComponent(businessId)}` : ""}`}
              >
                Forgot your password?
              </Link>
            </p>
          )}

          <div className="oauth-divider" aria-hidden="true">
            <span>or</span>
          </div>
          <button
            className="google-auth-button"
            disabled={pending}
            onClick={() => void handleGoogleAuth()}
            type="button"
          >
            {pending
              ? "Connecting to Google..."
              : isRegister
                ? "Create account with Google"
                : "Continue with Google"}
          </button>
          <p className="google-auth-help">
            {isRegister
              ? "Google will create your account and sign you in."
              : role === "admin"
                ? "Google sign-in is for existing administrators. New Google accounts receive staff access only."
                : "Choose Continue with Google to sign in or create a staff account."}
          </p>

          {showGoogleOptions && (
            <section
              aria-label="Google account options"
              className="google-account-prompt"
            >
              <h3>
                {role === "admin"
                  ? "Continue to administrator sign-in?"
                  : "Continue with Google?"}
              </h3>
              <p>
                {role === "admin"
                  ? "Only existing administrator accounts receive admin access. A new Google account will be registered as staff."
                  : "If you already have an account, Google will sign you in. If this is your first time, continuing will create a staff account."}
              </p>
              <button
                className="google-auth-button"
                disabled={pending}
                onClick={() => void startGoogleAuth()}
                type="button"
              >
                {role === "admin"
                  ? "Continue with Google"
                  : "Create or sign in with Google"}
              </button>
              {role === "staff" && (
                <Link className="google-create-account-link" href={switchHref}>
                  Create account with email
                </Link>
              )}
              <button
                className="google-prompt-cancel"
                onClick={() => setShowGoogleOptions(false)}
                type="button"
              >
                Cancel
              </button>
            </section>
          )}

          {(role === "staff" || isRegister) && !showGoogleOptions && (
            <p className="form-footer">
              {isRegister ? "Already have an account?" : "New to the portal?"}{" "}
              <Link href={switchHref}>
                {isRegister ? "Sign in" : "Create an account"}
              </Link>
            </p>
          )}
        </div>
      </section>

      <footer className="site-footer">
        <span>
          {isShoppingHub
            ? "EMC Shopping Hub"
            : "Yahweh Consolidated Services Limited"}
        </span>
        <span>Shared business access</span>
      </footer>
    </main>
  );
}
