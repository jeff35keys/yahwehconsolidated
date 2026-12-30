import { createClient } from "@supabase/supabase-js";

export type PublicUpdate = {
  id: string;
  title: string;
  description: string;
  date: string;
  href?: string;
  source: "announcement" | "service";
};

type ServicePageUpdate = {
  slug: string;
  title: string;
  updated_at: string;
};

type Announcement = {
  id: string;
  title: string;
  body: string;
  updated_at: string;
};

export async function getPublicUpdates(): Promise<{
  updates: PublicUpdate[];
  error: string | null;
}> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    return {
      updates: [],
      error:
        "Public updates are unavailable because Supabase is not configured.",
    };
  }

  const supabase = createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });

  try {
    const [announcementResult, servicePageResult] = await Promise.all([
      supabase
        .from("public_announcements")
        .select("id, title, body, updated_at")
        .eq("is_published", true)
        .order("updated_at", { ascending: false })
        .limit(6),
      supabase
        .from("service_pages")
        .select("slug, title, updated_at")
        .order("updated_at", { ascending: false })
        .limit(6),
    ]);

    const updates: PublicUpdate[] = [
      ...(announcementResult.data ?? []).map((announcement: Announcement) => ({
        id: `announcement-${announcement.id}`,
        title: announcement.title,
        description: announcement.body,
        date: announcement.updated_at,
        source: "announcement" as const,
      })),
      ...(servicePageResult.data ?? []).map((service: ServicePageUpdate) => ({
        id: `service-${service.slug}`,
        title: `${service.title} updated`,
        description: `Explore the latest information about ${service.title}.`,
        date: service.updated_at,
        href:
          service.slug === "projects"
            ? "/projects"
            : "/international-services",
        source: "service" as const,
      })),
    ]
      .sort((left, right) => Date.parse(right.date) - Date.parse(left.date))
      .slice(0, 6);

    const errors = [
      announcementResult.error
        ? "Public announcements could not be loaded."
        : null,
      servicePageResult.error
        ? "Service page updates could not be loaded."
        : null,
    ].filter((message): message is string => message !== null);

    return {
      updates,
      error: errors.length > 0 ? errors.join(" ") : null,
    };
  } catch {
    return {
      updates: [],
      error: "Public updates could not be loaded. Please try again later.",
    };
  }
}
