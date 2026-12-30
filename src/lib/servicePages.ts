import { createClient } from "@supabase/supabase-js";

export type ServiceSection = {
  heading: string;
  intro: string;
  items: string[];
  image?: ServicePageImage;
};

export type ServicePageImage = {
  path: string;
  alt: string;
  credit: string;
  license: string;
  license_url: string;
  source_url: string;
};

export type ServicePageContent = {
  slug: string;
  title: string;
  eyebrow: string;
  intro: string;
  sections: ServiceSection[];
  carousel_images: ServicePageImage[];
  commitment_title: string;
  commitment: string;
  highlights_title: string;
  highlights: string[];
  tagline: string;
  cta_title: string;
  cta: string;
};

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isServicePageImage(value: unknown): value is ServicePageImage {
  if (!value || typeof value !== "object") {
    return false;
  }

  const image = value as Record<string, unknown>;
  return (
    isString(image.path) &&
    isString(image.alt) &&
    isString(image.credit) &&
    isString(image.license) &&
    isString(image.license_url) &&
    isString(image.source_url)
  );
}

function isServiceSection(value: unknown): value is ServiceSection {
  if (!value || typeof value !== "object") {
    return false;
  }

  const section = value as Record<string, unknown>;
  return (
    isString(section.heading) &&
    isString(section.intro) &&
    Array.isArray(section.items) &&
    section.items.every(isString) &&
    (section.image === undefined || isServicePageImage(section.image))
  );
}

function isServicePageContent(value: unknown): value is ServicePageContent {
  if (!value || typeof value !== "object") {
    return false;
  }

  const page = value as Record<string, unknown>;
  return (
    isString(page.slug) &&
    isString(page.title) &&
    isString(page.eyebrow) &&
    isString(page.intro) &&
    Array.isArray(page.sections) &&
    page.sections.every(isServiceSection) &&
    Array.isArray(page.carousel_images) &&
    page.carousel_images.length === 5 &&
    page.carousel_images.every(isServicePageImage) &&
    isString(page.commitment_title) &&
    isString(page.commitment) &&
    isString(page.highlights_title) &&
    Array.isArray(page.highlights) &&
    page.highlights.every(isString) &&
    isString(page.tagline) &&
    isString(page.cta_title) &&
    isString(page.cta)
  );
}

export async function getServicePageContent(
  slug: string,
): Promise<ServicePageContent> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      "Service page content requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  const supabase = createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
  const { data, error } = await supabase
    .from("service_pages")
    .select(
      "slug, title, eyebrow, intro, sections, carousel_images, commitment_title, commitment, highlights_title, highlights, tagline, cta_title, cta",
    )
    .eq("slug", slug)
    .single();

  if (error) {
    throw new Error(
      `Could not load the ${slug} service page: ${error.message}. Apply the latest supabase/schema.sql.`,
    );
  }

  if (!isServicePageContent(data)) {
    throw new Error(
      `The ${slug} service page content is outdated or invalid. Apply the latest supabase/schema.sql to seed its five carousel images.`,
    );
  }

  const sectionImageIndexes =
    slug === "projects" ? [0, 3, 4, 1, 2] : [0];

  return {
    ...data,
    sections: data.sections.map((section, index) => ({
      ...section,
      image:
        section.image ??
        (sectionImageIndexes[index] === undefined
          ? undefined
          : data.carousel_images[sectionImageIndexes[index]]),
    })),
  };
}
