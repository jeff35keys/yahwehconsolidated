"use client";

import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/ToastProvider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Account = {
  id: string;
  email: string;
  displayName: string | null;
  role: "admin" | "staff";
  createdAt: string;
};

type Notice = {
  kind: "success" | "error";
  text: string;
};

async function getAccessToken() {
  const supabase = createSupabaseBrowserClient();
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw error;
  }
  if (!session) {
    throw new Error("Sign in with an administrator account to continue.");
  }

  return session.access_token;
}

export default function AdminUsersPage() {
  const showToast = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [currentAdminId, setCurrentAdminId] = useState<string | null>(null);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [createAdminNotice, setCreateAdminNotice] = useState<Notice | null>(null);
  const [createAdminPending, setCreateAdminPending] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<Notice | null>(null);
  const [passwordPending, setPasswordPending] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Account | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState("");
  const [deleteNotice, setDeleteNotice] = useState<Notice | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    setAccountsError(null);
    try {
      const token = await getAccessToken();
      const response = await fetch("/api/admin/users", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = (await response.json()) as {
        error?: string;
        users?: Account[];
        currentUserId?: string;
      };

      if (!response.ok) {
        throw new Error(result.error ?? "Could not load user accounts.");
      }

      setAccounts(result.users ?? []);
      setCurrentAdminId(result.currentUserId ?? null);
    } catch (error) {
      setAccountsError(
        error instanceof Error ? error.message : "Could not load user accounts.",
      );
    } finally {
      setLoadingAccounts(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  async function createAdminAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateAdminNotice(null);
    setCreateAdminPending(true);

    const form = event.currentTarget;
    const values = new FormData(form);
    const displayName = String(values.get("displayName") ?? "").trim();
    const email = String(values.get("email") ?? "").trim().toLowerCase();
    const password = String(values.get("password") ?? "");
    const confirmPassword = String(values.get("confirmPassword") ?? "");

    if (password !== confirmPassword) {
      setCreateAdminNotice({
        kind: "error",
        text: "The passwords do not match.",
      });
      setCreateAdminPending(false);
      return;
    }

    try {
      const token = await getAccessToken();
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          displayName,
          email,
          password,
          confirmPassword,
        }),
      });
      const result = (await response.json()) as { error?: string };

      if (!response.ok) {
        throw new Error(result.error ?? "Could not create the admin account.");
      }

      form.reset();
      showToast(`Admin account created for ${email}.`);
      setShowPasswords(false);
      await loadAccounts();
    } catch (error) {
      setCreateAdminNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not create the admin account.",
      });
    } finally {
      setCreateAdminPending(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordNotice(null);

    const form = event.currentTarget;
    const values = new FormData(form);
    const currentPassword = String(values.get("currentPassword") ?? "");
    const newPassword = String(values.get("newPassword") ?? "");
    const confirmPassword = String(values.get("confirmPassword") ?? "");

    if (newPassword !== confirmPassword) {
      setPasswordNotice({
        kind: "error",
        text: "The new passwords do not match.",
      });
      return;
    }
    if (currentPassword === newPassword) {
      setPasswordNotice({
        kind: "error",
        text: "Choose a new password different from your current password.",
      });
      return;
    }

    setPasswordPending(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }
      if (!user?.email) {
        throw new Error("Your signed-in account email could not be verified.");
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
        throw new Error("Only administrators can change a password here.");
      }

      const { error: reauthenticationError } =
        await supabase.auth.signInWithPassword({
          email: user.email,
          password: currentPassword,
        });
      if (reauthenticationError) {
        throw new Error("The current password is incorrect.");
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateError) {
        throw updateError;
      }

      form.reset();
      setShowPasswords(false);
      showToast("Your administrator password has been changed.");
    } catch (error) {
      setPasswordNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Could not change password.",
      });
    } finally {
      setPasswordPending(false);
    }
  }

  async function deleteAccount() {
    if (
      !pendingDelete ||
      confirmationEmail.trim().toLowerCase() !==
        pendingDelete.email.trim().toLowerCase()
    ) {
      return;
    }

    setDeleting(true);
    setDeleteNotice(null);
    try {
      const token = await getAccessToken();
      const response = await fetch("/api/admin/users", {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ userId: pendingDelete.id }),
      });
      const result = (await response.json()) as { error?: string };

      if (!response.ok) {
        throw new Error(result.error ?? "Could not delete the account.");
      }

      showToast(
        `${pendingDelete.role === "admin" ? "Administrator" : "Staff account"} ${pendingDelete.email} was deleted.`,
      );
      setPendingDelete(null);
      setConfirmationEmail("");
      await loadAccounts();
    } catch (error) {
      setDeleteNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Could not delete the account.",
      });
    } finally {
      setDeleting(false);
    }
  }

  const adminCount = accounts.filter((account) => account.role === "admin").length;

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
          <Link className="portal-switch" href="/admin/audit">
            Login audit
          </Link>
          <Link className="portal-switch" href="/admin/login">
            Admin sign in
          </Link>
        </nav>
      </header>

      <section className="management-layout">
        <div className="audit-heading">
          <div>
            <p className="eyebrow">Admin portal</p>
            <h1>Account management</h1>
            <p className="welcome-description">
              Create administrator accounts, manage users, and update your
              password.
            </p>
          </div>
        </div>

        <div className="management-grid">
          <section className="auth-card">
            <div className="card-heading">
              <p className="eyebrow">Your account</p>
              <h2>Change admin password</h2>
              <p>Verify your current password before choosing a new one.</p>
            </div>

            <form className="auth-form" onSubmit={changePassword}>
              <label>
                Current password
                <input
                  autoComplete="current-password"
                  name="currentPassword"
                  required
                  type={showPasswords ? "text" : "password"}
                />
              </label>
              <label>
                New password
                <input
                  autoComplete="new-password"
                  minLength={8}
                  name="newPassword"
                  required
                  type={showPasswords ? "text" : "password"}
                />
              </label>
              <label>
                Confirm new password
                <input
                  autoComplete="new-password"
                  minLength={8}
                  name="confirmPassword"
                  required
                  type={showPasswords ? "text" : "password"}
                />
              </label>
              <label className="show-password-toggle">
                <input
                  checked={showPasswords}
                  onChange={(event) => setShowPasswords(event.target.checked)}
                  type="checkbox"
                />
                Show passwords
              </label>
              {passwordNotice && (
                <p
                  aria-live="polite"
                  className={`notice notice-${passwordNotice.kind}`}
                  role={passwordNotice.kind === "error" ? "alert" : "status"}
                >
                  {passwordNotice.text}
                </p>
              )}
              <button
                className="submit-button"
                disabled={passwordPending}
                type="submit"
              >
                {passwordPending ? "Updating..." : "Change password"}
              </button>
            </form>
          </section>

          <section className="auth-card">
            <div className="card-heading">
              <p className="eyebrow">Admin-only registration</p>
              <h2>Create an administrator</h2>
              <p>
                Create a temporary password directly. No email invitation is
                sent; share the password securely.
              </p>
            </div>

            <form className="auth-form" onSubmit={createAdminAccount}>
              <label>
                Full name
                <input
                  autoComplete="name"
                  name="displayName"
                  minLength={2}
                  required
                  type="text"
                />
              </label>
              <label>
                Email address
                <input
                  autoComplete="email"
                  name="email"
                  required
                  type="email"
                />
              </label>
              <label>
                Temporary password
                <input
                  autoComplete="new-password"
                  minLength={8}
                  name="password"
                  required
                  type={showPasswords ? "text" : "password"}
                />
              </label>
              <label>
                Confirm temporary password
                <input
                  autoComplete="new-password"
                  minLength={8}
                  name="confirmPassword"
                  required
                  type={showPasswords ? "text" : "password"}
                />
              </label>
              <label className="show-password-toggle">
                <input
                  checked={showPasswords}
                  onChange={(event) => setShowPasswords(event.target.checked)}
                  type="checkbox"
                />
                Show passwords
              </label>
              {createAdminNotice && (
                <p
                  aria-live="polite"
                  className={`notice notice-${createAdminNotice.kind}`}
                  role={
                    createAdminNotice.kind === "error" ? "alert" : "status"
                  }
                >
                  {createAdminNotice.text}
                </p>
              )}
              <button
                className="submit-button"
                disabled={createAdminPending}
                type="submit"
              >
                {createAdminPending
                  ? "Creating account..."
                  : "Create admin account"}
              </button>
            </form>
          </section>

          <section className="auth-card account-list-card">
            <div className="card-heading">
              <p className="eyebrow">Admin controls</p>
              <h2>Manage user accounts</h2>
              <p>
                Delete staff or another admin. You cannot delete your own
                account or the last admin.
              </p>
            </div>

            {deleteNotice && (
              <p
                aria-live="polite"
                className={`notice notice-${deleteNotice.kind}`}
                role={deleteNotice.kind === "error" ? "alert" : "status"}
              >
                {deleteNotice.text}
              </p>
            )}

            {pendingDelete ? (
              <div className="delete-confirmation">
                <p>
                  This permanently deletes the {pendingDelete.role} account.
                  Type{" "}
                  <strong>{pendingDelete.email}</strong>.
                </p>
                <label
                  className="confirmation-label"
                  htmlFor="delete-confirm-email"
                >
                  Confirm account email
                </label>
                <input
                  autoComplete="off"
                  className="confirmation-input"
                  id="delete-confirm-email"
                  required
                  onChange={(event) => setConfirmationEmail(event.target.value)}
                  value={confirmationEmail}
                />
                <div className="confirmation-actions">
                  <button
                    className="secondary-button"
                    disabled={deleting}
                    onClick={() => {
                      setPendingDelete(null);
                      setConfirmationEmail("");
                    }}
                    type="button"
                  >
                    Cancel
                  </button>
                  <button
                    className="danger-button"
                    disabled={
                      deleting ||
                      confirmationEmail.trim().toLowerCase() !==
                        pendingDelete.email.trim().toLowerCase() ||
                      pendingDelete.role === "admin" &&
                        (pendingDelete.id === currentAdminId || adminCount <= 1)
                    }
                    onClick={() => void deleteAccount()}
                    type="button"
                  >
                    {deleting
                      ? "Deleting..."
                      : `Delete ${pendingDelete.role} account`}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {loadingAccounts && (
                  <p className="audit-message">Loading user accounts...</p>
                )}
                {accountsError && (
                  <p
                    aria-live="polite"
                    className="notice notice-error"
                    role="alert"
                  >
                    {accountsError}
                  </p>
                )}
                {!loadingAccounts && !accountsError && accounts.length === 0 && (
                  <p className="audit-message">No user accounts were found.</p>
                )}
                {!loadingAccounts &&
                  !accountsError &&
                  (["admin", "staff"] as const).map((role) => {
                    const roleAccounts = accounts.filter(
                      (account) => account.role === role,
                    );

                    return (
                      <section className="account-group" key={role}>
                        <h3>
                          {role === "admin" ? "Administrators" : "Staff"} (
                          {roleAccounts.length})
                        </h3>
                        {roleAccounts.length === 0 ? (
                          <p className="audit-message">
                            No {role === "admin" ? "admin" : "staff"} accounts.
                          </p>
                        ) : (
                          <div className="staff-list">
                            {roleAccounts.map((account) => {
                              const protectedAdmin =
                                role === "admin" &&
                                (account.id === currentAdminId || adminCount <= 1);

                              return (
                                <div className="staff-row" key={account.id}>
                                  <div>
                                    <strong>
                                      {account.displayName ||
                                        (role === "admin"
                                          ? "Administrator"
                                          : "Staff member")}
                                      {account.id === currentAdminId
                                        ? " (you)"
                                        : ""}
                                    </strong>
                                    <span>
                                      {account.email || "No email address"}
                                    </span>
                                  </div>
                                  <button
                                    className="danger-button"
                                    disabled={
                                      !account.email || deleting || protectedAdmin
                                    }
                                    onClick={() => {
                                      setPendingDelete(account);
                                      setConfirmationEmail("");
                                    }}
                                    title={
                                      account.id === currentAdminId
                                        ? "You cannot delete your own account."
                                        : adminCount <= 1 && role === "admin"
                                          ? "The last admin account is protected."
                                          : undefined
                                    }
                                    type="button"
                                  >
                                    {protectedAdmin ? "Protected" : "Delete"}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })}
              </>
            )}
          </section>
        </div>
      </section>

      <footer className="site-footer">
        <span>Yahweh Consolidated Services Limited</span>
        <span>Administrator controls</span>
      </footer>
    </main>
  );
}
