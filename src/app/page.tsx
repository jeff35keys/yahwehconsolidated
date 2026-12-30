import Image from "next/image";
import Link from "next/link";
import { getPublicUpdates } from "@/lib/publicUpdates";
import { SelectionNavigation } from "@/components/SelectionNavigation";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { updates, error } = await getPublicUpdates();

  return (
    <main className="home-page section-selection-page">
      <section className="home-card home-directory">
        <header className="selection-header">
          <Link
            aria-label="Yahweh Consolidated Services home"
            className="selection-brand"
            href="/"
          >
            <Image
              alt="Yahweh Consolidated Services Limited"
              className="selection-brand-logo"
              height={281}
              priority
              src="/images/new%20RE-%20YAHWEH%20LOGO.jpg%20(3).jpeg"
              width={1615}
            />
          </Link>
          <SelectionNavigation />
        </header>
        <section aria-label="Choose a service" className="selection-services" id="services">
          <div className="business-card-grid selection-business-grid">
            <Link
              className="business-card business-card-coming-soon"
              href="/international-services"
            >
              <span className="selection-logo-frame">
                <Image
                  alt="International Services globe and logistics emblem"
                  className="business-card-image selection-section-logo"
                  height={256}
                  priority
                  src="/images/Blue%20Globe%20Travel%20Logistics%20Emblem.png"
                  sizes="(max-width: 480px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  width={384}
                />
              </span>
              <div className="business-card-content">
                <h3>International Services</h3>
              </div>
            </Link>
            <Link
              className="business-card business-card-coming-soon"
              href="/projects"
            >
              <span className="selection-logo-frame">
                <Image
                  alt="Projects Services logo"
                  className="business-card-image selection-section-logo"
                  height={256}
                  priority
                  sizes="(max-width: 480px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  src="/images/PROJECT%20LOGO.webp"
                  width={384}
                />
              </span>
              <div className="business-card-content">
                <h3>Projects Services</h3>
              </div>
            </Link>
            <Link
              className="business-card"
              href="/staff/login?business=emc-shopping-mart"
            >
              <span className="selection-logo-frame">
                <Image
                  alt="EMC Shopping Hub promotional banner"
                  className="business-card-image selection-section-logo"
                  height={941}
                  priority
                  sizes="(max-width: 480px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  src="/images/EMC%20Shopping%20Hub%20Promotional%20Banner.png"
                  width={1672}
                />
              </span>
              <div className="business-card-content">
                <h3>Shopping Hub</h3>
              </div>
            </Link>
          </div>
        </section>
        <section aria-labelledby="about-title" className="selection-copy-section" id="about-us">
          <p className="eyebrow">About us</p>
          <h1 id="about-title">Yahweh Consolidated Services Limited</h1>
          <p>
            We bring our service areas together in one place. Explore
            International Services, Projects Services, and the EMC Shopping Hub
            by choosing a section above.
          </p>
        </section>
        <section
          aria-labelledby="updates-title"
          className="selection-copy-section selection-updates"
          id="new-updates"
        >
          <p className="eyebrow">New updates</p>
          <h2 id="updates-title">What&apos;s new</h2>
          {error && (
            <p className="notice notice-error" role="alert">
              {error}
            </p>
          )}
          {updates.length > 0 ? (
            <div className="public-updates-list">
              {updates.map((update) => (
                <article className="public-update-card" key={update.id}>
                  <p className="public-update-date">
                    <time dateTime={update.date}>
                      {new Date(update.date).toLocaleDateString()}
                    </time>
                    <span>
                      {update.source === "service"
                        ? "Service update"
                        : "Announcement"}
                    </span>
                  </p>
                  <h3>
                    {update.href ? (
                      <Link href={update.href}>{update.title}</Link>
                    ) : (
                      update.title
                    )}
                  </h3>
                  <p>{update.description}</p>
                </article>
              ))}
            </div>
          ) : (
            !error && (
              <p>
                There are no new announcements or service updates right now.
                Check back soon.
              </p>
            )
          )}
        </section>
        <footer className="selection-footer">
          <span>© 2026 Yahweh</span>
        </footer>
      </section>
    </main>
  );
}
