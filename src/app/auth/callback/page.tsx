"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getBusinessLandingPath,
  getBusinessLoginPath,
} from "@/lib/businesses";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type PortalRole = "admin" | "staff";

export default function AuthCallbackPage() {
  const router = useRouter();
  const [role, setRole] = useState<PortalRole>("staff");
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function finishGoogleSignIn() {
      const params = new URLSearchParams(window.location.search);
      const requestedRole = params.get("role");
      const requestedBusiness = params.get("business");
      if (requestedRole === "admin" || requestedRole === "staff") {
        setRole(requestedRole);
      }
      if (requestedBusiness) {
        setBusinessId(requestedBusiness);
      }

      try {
        const providerError = params.get("error_description");
        if (providerError) {
          throw new Error(providerError);
        }
        if (requestedRole !== "admin" && requestedRole !== "staff") {
          throw new Error("The requested portal could not be verified.");
        }
        const supabase = createSupabaseBrowserClient();
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();
        if (sessionError) {
          throw sessionError;
        }
        if (!session) {
          throw new Error("Google sign-in did not return an active session.");
        }

        const businessDestination = getBusinessLandingPath(requestedBusiness);
        if (!businessDestination) {
          const { error: signOutError } = await supabase.auth.signOut();
          if (signOutError) {
            throw new Error(
              "The selected business could not be verified and sign-out failed. Please sign out manually.",
            );
          }
          throw new Error("Select a business before signing in.");
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", session.user.id)
          .maybeSingle();

        if (profileError || !profile) {
          const { error: signOutError } = await supabase.auth.signOut();
          if (signOutError) {
            throw new Error(
              "Your account profile could not be verified and sign-out failed. Please sign out manually and contact the project owner.",
            );
          }
          throw new Error(
            "Your account profile could not be verified. Ask the project owner to check the Supabase profile setup.",
          );
        }

        const accountRole =
          profile.role === "admin"
            ? "admin"
            : profile.role === "staff"
              ? "staff"
              : null;
        if (!accountRole) {
          const { error: signOutError } = await supabase.auth.signOut();
          if (signOutError) {
            throw new Error(
              "The Google account's portal role could not be verified and sign-out failed. Please sign out manually.",
            );
          }
          throw new Error(
            "This Google account has an invalid portal role. Ask the project owner to review its profile.",
          );
        }

        if (accountRole !== requestedRole) {
          const { error: signOutError } = await supabase.auth.signOut();
          if (signOutError) {
            throw new Error(
              "This Google account does not have the requested portal access, and sign-out failed. Please sign out manually.",
            );
          }
          throw new Error(
            requestedRole === "admin"
              ? "This Google account does not have administrator access. Contact the project owner."
              : "This Google account is not registered as staff. Use the administrator sign-in page or contact the project owner.",
          );
        }

        setRole(accountRole);
        router.replace(businessDestination);
        router.refresh();
      } catch (error) {
        if (active) {
          setMessage(
            error instanceof Error
              ? error.message
              : "Google sign-in could not be completed. Please try again.",
          );
        }
      }
    }

    void finishGoogleSignIn();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main className="auth-page">
      <section aria-live="polite" className="auth-callback-card">
        <p className="eyebrow">Google authentication</p>
        <h1>{message ? "Sign-in could not be completed" : "Signing you in..."}</h1>
        {message ? (
          <>
            <p className="notice notice-error" role="alert">
              {message}
            </p>
            <Link
              className="submit-button"
              href={getBusinessLoginPath(role, businessId)}
            >
              Return to {role === "admin" ? "admin" : "staff"} sign in
            </Link>
          </>
        ) : (
          <p className="welcome-description">
            Verifying your account and portal access.
          </p>
        )}
      </section>
    </main>
  );
}
