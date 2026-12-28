"use client";

import { useCallback, useEffect, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ContactMessage = {
  id: string;
  name: string;
  email: string;
  message: string;
  created_at: string;
  read_at: string | null;
};

export default function ContactMessagesPage() {
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMessages = useCallback(async () => {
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
        throw new Error("Sign in with an administrator account.");
      }

      const response = await fetch("/api/contact", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const result = (await response.json()) as {
        messages?: ContactMessage[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not load contact messages.");
      }
      setMessages(result.messages ?? []);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load contact messages.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  return (
    <PortalShell
      title="Contact messages"
      description="Messages submitted through the public contact page."
      requiredRole="admin"
    >
      <div className="portal-toolbar">
        <span className="audit-count">{messages.length} messages</span>
        <button
          className="secondary-button"
          disabled={loading}
          onClick={() => void loadMessages()}
          type="button"
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>
      {loading && <p className="audit-message">Loading messages...</p>}
      {error && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {!loading && !error && messages.length === 0 && (
        <p className="audit-message">No contact messages have been submitted.</p>
      )}
      {!loading && !error && messages.length > 0 && (
        <div className="notification-list">
          {messages.map((message) => (
            <article className="notification-card" key={message.id}>
              <div className="notification-heading">
                <span className="notification-type">{message.name}</span>
                <time dateTime={message.created_at}>
                  {new Date(message.created_at).toLocaleString()}
                </time>
              </div>
              <h2>
                <a href={`mailto:${message.email}`}>{message.email}</a>
              </h2>
              <p>{message.message}</p>
            </article>
          ))}
        </div>
      )}
    </PortalShell>
  );
}
