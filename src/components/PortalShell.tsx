"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useCallback, useEffect, useState } from "react";
import { ShoppingHubLogo } from "@/components/ShoppingHubLogo";
import { getErrorMessage } from "@/lib/errors";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useInventoryRefresh } from "@/lib/useInventoryRefresh";

type PortalRole = "admin" | "staff";

type PortalIdentity = {
  id: string;
  displayName: string | null;
  email: string;
  role: PortalRole;
};

type PortalNotification = {
  notification_key: string;
  notification_type: "expired" | "expiring" | "low_stock";
  product_name: string;
  quantity: number;
};

type PortalShellProps = {
  children: ReactNode;
  title: string;
  description?: string;
  requiredRole?: PortalRole;
};

const primaryLinks = [
  { href: "/", label: "Home / Services" },
  { href: "/emc-shopping-mart/overview", label: "Overview" },
  { href: "/sales/new", label: "Sales" },
  { href: "/products", label: "Inventory" },
  { href: "/sales", label: "Transaction History" },
  { href: "/ledger", label: "Inventory ledger" },
  { href: "/notifications", label: "Notifications" },
  { href: "/reports", label: "Reports & Charts" },
  { href: "/admin/assistant", label: "Market insight" },
];

const adminLinks = [
  { href: "/admin/products/new", label: "Add product" },
  { href: "/admin/stock", label: "Re-stock" },
  { href: "/admin/announcements", label: "Public announcements" },
  { href: "/admin/messages", label: "Contact messages" },
  { href: "/admin/users", label: "Manage accounts" },
  { href: "/admin/audit", label: "Login audit" },
];

function getReadNotificationStorageKey(userId: string) {
  return `yahweh:read-notifications:${userId}`;
}

export function PortalShell({
  children,
  title,
  description,
  requiredRole,
}: PortalShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [identity, setIdentity] = useState<PortalIdentity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<PortalNotification[]>([]);
  const [readNotificationKeys, setReadNotificationKeys] = useState<string[]>(
    [],
  );
  const [notificationsLoaded, setNotificationsLoaded] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  useEffect(() => {
    let active = true;

    async function verifyPortalAccess() {
      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) {
          throw sessionError;
        }
        if (!session) {
          router.replace("/");
          return;
        }

        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser(session.access_token);

        if (userError) {
          throw userError;
        }
        if (!user) {
          router.replace("/");
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("display_name, role")
          .eq("id", user.id)
          .single();

        if (profileError) {
          throw profileError;
        }
        if (profile.role !== "admin" && profile.role !== "staff") {
          throw new Error("This account does not have access to the portal.");
        }
        if (requiredRole && profile.role !== requiredRole) {
          router.replace("/dashboard");
          return;
        }

        if (active) {
          setIdentity({
            id: user.id,
            displayName: profile.display_name,
            email: user.email ?? "",
            role: profile.role,
          });
        }
      } catch (accessError) {
        if (active) {
          setError(
            getErrorMessage(accessError, "Could not verify portal access."),
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void verifyPortalAccess();
    return () => {
      active = false;
    };
  }, [pathname, requiredRole, router]);

  const loadNotifications = useCallback(async () => {
    if (!identity) {
      return;
    }

    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: queryError } = await supabase
        .from("inventory_notifications")
        .select("notification_key, notification_type, product_name, quantity")
        .order("event_date", { ascending: true });

      if (queryError) {
        throw queryError;
      }
      const currentNotifications = (data ?? []) as PortalNotification[];
      const activeKeys = new Set(
        currentNotifications.map((notification) => notification.notification_key),
      );
      const storageKey = getReadNotificationStorageKey(identity.id);
      const storedValue = window.localStorage.getItem(storageKey);
      const storedKeys: unknown = storedValue ? JSON.parse(storedValue) : [];
      if (
        !Array.isArray(storedKeys) ||
        storedKeys.some((key) => typeof key !== "string")
      ) {
        throw new Error("Saved notification read status is invalid.");
      }

      const currentReadKeys = [...new Set(storedKeys as string[])].filter(
        (key) => activeKeys.has(key),
      );
      window.localStorage.setItem(storageKey, JSON.stringify(currentReadKeys));
      setNotifications(currentNotifications);
      setReadNotificationKeys(currentReadKeys);
      setNotificationsLoaded(true);
      setNotificationError(null);
    } catch (loadError) {
      setNotificationError(
        getErrorMessage(
          loadError,
          "Could not load inventory notification status.",
        ),
      );
    }
  }, [identity]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (pathname !== "/notifications" || !identity || !notificationsLoaded) {
      return;
    }

    const newlyReadKeys = notifications
      .map((notification) => notification.notification_key)
      .filter((key) => !readNotificationKeys.includes(key));
    if (newlyReadKeys.length === 0) {
      return;
    }

    const nextReadKeys = [...new Set([...readNotificationKeys, ...newlyReadKeys])];
    try {
      window.localStorage.setItem(
        getReadNotificationStorageKey(identity.id),
        JSON.stringify(nextReadKeys),
      );
      setReadNotificationKeys(nextReadKeys);
    } catch (readError) {
      setNotificationError(
        getErrorMessage(readError, "Could not save notification read status."),
      );
    }
  }, [
    identity,
    notifications,
    notificationsLoaded,
    pathname,
    readNotificationKeys,
  ]);

  useEffect(() => {
    if (!identity) {
      return;
    }

    const storageKey = getReadNotificationStorageKey(identity.id);
    function syncReadNotifications(event: StorageEvent) {
      if (event.key !== storageKey) {
        return;
      }
      try {
        const storedKeys: unknown = event.newValue ? JSON.parse(event.newValue) : [];
        if (
          !Array.isArray(storedKeys) ||
          storedKeys.some((key) => typeof key !== "string")
        ) {
          throw new Error("Saved notification read status is invalid.");
        }
        setReadNotificationKeys(storedKeys as string[]);
        setNotificationError(null);
      } catch (readError) {
        setNotificationError(
          getErrorMessage(readError, "Could not sync notification read status."),
        );
      }
    }

    window.addEventListener("storage", syncReadNotifications);
    return () => window.removeEventListener("storage", syncReadNotifications);
  }, [identity]);

  useInventoryRefresh(() => {
    void loadNotifications();
  });

  async function signOut() {
    setSigningOut(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        throw signOutError;
      }
      router.replace("/");
      router.refresh();
    } catch (signOutError) {
      setError(getErrorMessage(signOutError, "Could not sign out."));
    } finally {
      setSigningOut(false);
    }
  }

  const navLink = (link: { href: string; label: string }) => {
    const active =
      pathname === link.href ||
      (link.href !== "/dashboard" &&
        link.href !== "/sales" &&
        pathname.startsWith(`${link.href}/`)) ||
      (link.href === "/emc-shopping-mart" &&
        [
          "/emc-shopping-mart",
          "/products",
          "/sales",
          "/ledger",
          "/reports",
          "/notifications",
          "/admin/assistant",
          "/admin/products",
          "/admin/stock",
        ].some(
          (sectionPath) =>
            pathname === sectionPath || pathname.startsWith(`${sectionPath}/`),
        ));

    return (
      <Link
        aria-label={
          link.href === "/notifications" && unreadNotifications.length > 0
            ? `${link.label}, ${unreadNotifications.length} unread alerts`
            : undefined
        }
        aria-current={active ? "page" : undefined}
        className={`portal-nav-link${active ? " portal-nav-link-active" : ""}`}
        href={link.href}
        key={link.href}
        onClick={() => setMenuOpen(false)}
      >
        <span>{link.label}</span>
        {link.href === "/notifications" && unreadNotifications.length > 0 && (
          <span aria-hidden="true" className="portal-nav-count">
            {unreadNotifications.length > 99
              ? "99+"
              : unreadNotifications.length}
          </span>
        )}
      </Link>
    );
  };

  const unreadNotifications = notifications.filter(
    (notification) => !readNotificationKeys.includes(notification.notification_key),
  );
  const expiredNotifications = unreadNotifications.filter(
    (notification) => notification.notification_type === "expired",
  );
  const expiredTickerText = expiredNotifications
    .map(
      (notification) =>
        `${notification.product_name}: ${Number(notification.quantity).toLocaleString()} expired`,
    )
    .join("  •  ");

  if (loading) {
    return (
      <main className="portal-loading">
        <div className="portal-loading-brand">
          <ShoppingHubLogo />
          <strong>EMC Shopping Hub</strong>
        </div>
        <p aria-live="polite" className="portal-loading-message" role="status">
          Loading your workspace...
        </p>
      </main>
    );
  }

  if (error || !identity) {
    return (
      <main className="portal-loading">
        <div className="portal-loading-brand">
          <ShoppingHubLogo />
          <strong>EMC Shopping Hub</strong>
        </div>
        <p aria-live="polite" className="notice notice-error" role="alert">
          {error ?? "Sign in to continue."}
        </p>
        <Link className="portal-switch" href="/">
          Return to Home / Services
        </Link>
      </main>
    );
  }

  return (
    <main className="portal-page">
      <header className="portal-header">
        <Link className="brand" href="/emc-shopping-mart/overview">
          <ShoppingHubLogo />
          <span>EMC Shopping Hub</span>
        </Link>
        <Link
          aria-label={
            unreadNotifications.length > 0
              ? `Notifications, ${unreadNotifications.length} unread alerts`
              : "Notifications"
          }
          className="portal-alert-link"
          href="/notifications"
        >
          <svg
            aria-hidden="true"
            fill="none"
            height="19"
            viewBox="0 0 24 24"
            width="19"
          >
            <path
              d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.8"
            />
          </svg>
          <span className="portal-alert-link-label">Alerts</span>
          {unreadNotifications.length > 0 && (
            <span aria-hidden="true" className="portal-alert-count">
              {unreadNotifications.length > 99
                ? "99+"
                : unreadNotifications.length}
            </span>
          )}
        </Link>
        <button
          aria-controls="portal-navigation"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          className="portal-menu-toggle"
          onClick={() => setMenuOpen((open) => !open)}
          type="button"
        >
          <span />
          <span />
          <span />
        </button>
        <div className="portal-user">
          <span>
            {identity.displayName || identity.email}
            <small>{identity.role === "admin" ? "Administrator" : "Staff"}</small>
          </span>
          <button
            className="portal-signout"
            disabled={signingOut}
            onClick={() => void signOut()}
            type="button"
          >
            {signingOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      </header>

      {expiredNotifications.length > 0 && (
        <Link
          aria-label={`Expired stock alert. ${expiredTickerText}. Open notifications for details.`}
          className="expired-stock-ticker"
          href="/notifications"
        >
          <span className="expired-stock-label">Expired stock</span>
          <span aria-hidden="true" className="expired-stock-window">
            <span className="expired-stock-track">
              <span>{expiredTickerText}</span>
              <span>{expiredTickerText}</span>
            </span>
          </span>
        </Link>
      )}

      <div className="portal-frame">
        {menuOpen && (
          <button
            aria-label="Close navigation menu"
            className="portal-nav-backdrop"
            onClick={() => setMenuOpen(false)}
            type="button"
          />
        )}
        <aside
          className={`portal-sidebar${menuOpen ? " portal-sidebar-open" : ""}`}
          id="portal-navigation"
        >
          <p className="portal-nav-heading">Workspace</p>
          <nav aria-label="Software pages" className="portal-nav">
            {primaryLinks.map(navLink)}
          </nav>
          {identity.role === "admin" && (
            <>
              <p className="portal-nav-heading portal-admin-heading">
                Admin tools
              </p>
              <nav aria-label="Admin tools" className="portal-nav">
                {adminLinks.map(navLink)}
              </nav>
            </>
          )}
        </aside>

        <section className="portal-main">
          {notificationError && (
            <p
              aria-live="polite"
              className="notice notice-error portal-notification-error"
              role="status"
            >
              Notification status could not be loaded: {notificationError}
            </p>
          )}
          <div className="portal-page-heading">
            <div>
              <p className="eyebrow">{identity.role} workspace</p>
              <h1>{title}</h1>
              {description && <p>{description}</p>}
            </div>
          </div>
          {error && (
            <p aria-live="polite" className="notice notice-error" role="alert">
              {error}
            </p>
          )}
          {children}
        </section>
      </div>
    </main>
  );
}
