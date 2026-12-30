"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Announcement = {
  id: string;
  title: string;
  body: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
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

export default function AdminAnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadAnnouncements = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await getAccessToken();
      const { data, error: queryError } = await createSupabaseBrowserClient()
        .from("public_announcements")
        .select("id, title, body, is_published, created_at, updated_at")
        .order("updated_at", { ascending: false });

      if (queryError) {
        throw queryError;
      }

      setAnnouncements(data ?? []);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load announcements.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnnouncements();
  }, [loadAnnouncements]);

  async function createAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const title = String(values.get("title") ?? "").trim();
    const body = String(values.get("body") ?? "").trim();
    const isPublished = values.get("isPublished") === "on";

    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await getAccessToken();
      const { error: insertError } = await createSupabaseBrowserClient()
        .from("public_announcements")
        .insert({ title, body, is_published: isPublished });

      if (insertError) {
        throw insertError;
      }

      form.reset();
      setSuccess(
        isPublished
          ? "Announcement published on the public landing page."
          : "Announcement saved as a draft.",
      );
      await loadAnnouncements();
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Could not save the announcement.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function togglePublished(announcement: Announcement) {
    setPendingId(announcement.id);
    setError(null);
    setSuccess(null);
    try {
      await getAccessToken();
      const { error: updateError } = await createSupabaseBrowserClient()
        .from("public_announcements")
        .update({
          is_published: !announcement.is_published,
          updated_at: new Date().toISOString(),
        })
        .eq("id", announcement.id);

      if (updateError) {
        throw updateError;
      }

      setSuccess(
        announcement.is_published
          ? "Announcement unpublished."
          : "Announcement published.",
      );
      await loadAnnouncements();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Could not update the announcement.",
      );
    } finally {
      setPendingId(null);
    }
  }

  async function deleteAnnouncement(announcement: Announcement) {
    if (!window.confirm(`Delete "${announcement.title}" permanently?`)) {
      return;
    }

    setPendingId(announcement.id);
    setError(null);
    setSuccess(null);
    try {
      await getAccessToken();
      const { error: deleteError } = await createSupabaseBrowserClient()
        .from("public_announcements")
        .delete()
        .eq("id", announcement.id);

      if (deleteError) {
        throw deleteError;
      }

      setSuccess("Announcement deleted.");
      await loadAnnouncements();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Could not delete the announcement.",
      );
    } finally {
      setPendingId(null);
    }
  }

  return (
    <PortalShell
      title="Public announcements"
      description="Publish updates that appear on the public Yahweh landing page."
      requiredRole="admin"
    >
      <section aria-labelledby="announcement-create-title" className="portal-card">
        <div className="portal-card-heading">
          <div>
            <p className="eyebrow">New update</p>
            <h2 id="announcement-create-title">Create announcement</h2>
          </div>
        </div>
        <form className="portal-form" onSubmit={createAnnouncement}>
          <label className="portal-form-label">
            Title
            <input
              maxLength={120}
              minLength={5}
              name="title"
              required
              type="text"
            />
          </label>
          <label className="portal-form-label">
            Announcement
            <textarea
              maxLength={5000}
              minLength={10}
              name="body"
              required
              rows={5}
            />
          </label>
          <label className="announcement-publish-toggle">
            <input defaultChecked name="isPublished" type="checkbox" />
            Publish immediately on the public landing page
          </label>
          <button className="submit-button portal-action-button" disabled={saving}>
            {saving ? "Saving..." : "Save announcement"}
          </button>
        </form>
      </section>

      <section
        aria-labelledby="announcement-list-title"
        className="portal-card announcement-management"
      >
        <div className="portal-card-heading">
          <div>
            <p className="eyebrow">Manage updates</p>
            <h2 id="announcement-list-title">Announcements</h2>
          </div>
          <button
            className="secondary-button"
            disabled={loading}
            onClick={() => void loadAnnouncements()}
            type="button"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {error && (
          <p aria-live="polite" className="notice notice-error" role="alert">
            {error}
          </p>
        )}
        {success && (
          <p aria-live="polite" className="notice notice-success" role="status">
            {success}
          </p>
        )}
        {loading && <p className="portal-loading-message">Loading announcements...</p>}
        {!loading && !error && announcements.length === 0 && (
          <p className="audit-message">No announcements have been created.</p>
        )}
        {!loading && announcements.length > 0 && (
          <div className="announcement-management-list">
            {announcements.map((announcement) => (
              <article className="announcement-management-card" key={announcement.id}>
                <div className="announcement-management-heading">
                  <div>
                    <span
                      className={`announcement-status${announcement.is_published ? " is-published" : ""}`}
                    >
                      {announcement.is_published ? "Published" : "Draft"}
                    </span>
                    <time dateTime={announcement.updated_at}>
                      Updated {new Date(announcement.updated_at).toLocaleString()}
                    </time>
                  </div>
                  <h3>{announcement.title}</h3>
                </div>
                <p>{announcement.body}</p>
                <div className="announcement-management-actions">
                  <button
                    className="secondary-button"
                    disabled={pendingId === announcement.id}
                    onClick={() => void togglePublished(announcement)}
                    type="button"
                  >
                    {pendingId === announcement.id
                      ? "Saving..."
                      : announcement.is_published
                        ? "Unpublish"
                        : "Publish"}
                  </button>
                  <button
                    className="danger-button"
                    disabled={pendingId === announcement.id}
                    onClick={() => void deleteAnnouncement(announcement)}
                    type="button"
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </PortalShell>
  );
}
