"use client";

import { useCallback, useEffect, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useInventoryRefresh } from "@/lib/useInventoryRefresh";

type InventoryNotification = {
  notification_key: string;
  notification_type: "expired" | "expiring" | "low_stock";
  severity: "critical" | "warning" | "notice";
  product_id: string;
  product_name: string;
  event_date: string;
  quantity: number;
  message: string;
};

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<InventoryNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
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
        throw new Error("Sign in to view inventory notifications.");
      }

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }
      if (!user) {
        throw new Error("Sign in to view inventory notifications.");
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (profileError) {
        throw profileError;
      }
      if (profile.role !== "admin" && profile.role !== "staff") {
        throw new Error("Your account is not permitted to view notifications.");
      }

      const { data, error: notificationError } = await supabase
        .from("inventory_notifications")
        .select(
          "notification_key, notification_type, severity, product_id, product_name, event_date, quantity, message",
        )
        .order("event_date", { ascending: true });

      if (notificationError) {
        throw notificationError;
      }

      const severityOrder = { critical: 0, warning: 1, notice: 2 };
      setNotifications(
        ((data ?? []) as InventoryNotification[]).sort(
          (left, right) =>
            severityOrder[left.severity] - severityOrder[right.severity],
        ),
      );
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load inventory notifications.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useInventoryRefresh(() => {
    void loadNotifications();
  });

  return (
    <PortalShell
      title="Inventory notifications"
      description="Live alerts for expired items, upcoming expiry dates, and stock at or below its reorder level."
    >
      <div className="portal-toolbar">
        <span className="audit-count">{notifications.length} alerts</span>
        <button
          className="secondary-button"
          disabled={loading}
          onClick={() => void loadNotifications()}
          type="button"
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>
      {loading && <p className="audit-message">Loading notifications...</p>}
      {error && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {!loading && !error && notifications.length === 0 && (
        <p className="audit-message">
          No inventory alerts right now. Alerts refresh from current stock and
          expiry records.
        </p>
      )}
      {!loading && !error && notifications.length > 0 && (
        <div className="notification-list">
          {notifications.map((notification) => (
            <article
              className={`notification-card notification-${notification.severity}`}
              key={notification.notification_key}
            >
              <div className="notification-heading">
                <span className="notification-type">
                  {notification.notification_type.replace("_", " ")}
                </span>
                <time dateTime={notification.event_date}>
                  {notification.notification_type === "low_stock"
                    ? "Stock level"
                    : new Date(
                        `${notification.event_date}T00:00:00`,
                      ).toLocaleDateString()}
                </time>
              </div>
              <h2>{notification.product_name}</h2>
              <p>{notification.message}</p>
              <span className="notification-quantity">
                Quantity: {notification.quantity}
              </span>
            </article>
          ))}
        </div>
      )}
    </PortalShell>
  );
}
