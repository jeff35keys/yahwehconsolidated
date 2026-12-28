import Image from "next/image";
import Link from "next/link";

export default function HomePage() {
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
              height={308}
              priority
              src="/images/RE-%20YAHWEH%20LOGO.jpg%20(2).jpeg"
              width={1477}
            />
          </Link>
          <nav aria-label="Main navigation" className="selection-nav">
            <Link href="#about-us">About us</Link>
            <Link href="#services">Services</Link>
            <Link href="#new-updates">New updates</Link>
            <Link href="/contact-us">Contact us</Link>
          </nav>
        </header>
        <section aria-labelledby="services-title" className="selection-services" id="services">
          <div className="selection-section-heading">
            <p className="eyebrow">Our services</p>
            <h2 id="services-title">Choose a section</h2>
          </div>
          <div className="business-card-grid selection-business-grid">
            <Link
              className="business-card business-card-coming-soon"
              href="/international-services"
            >
              <Image
                alt="International Services globe and logistics emblem"
                className="business-card-image selection-section-logo"
                height={256}
                priority
                src="/images/Blue%20Globe%20Travel%20Logistics%20Emblem.png"
                sizes="(max-width: 480px) 100vw, (max-width: 1024px) 50vw, 33vw"
                width={384}
              />
              <div className="business-card-content">
                <h3>International Services</h3>
              </div>
            </Link>
            <Link
              className="business-card business-card-coming-soon"
              href="/projects"
            >
              <Image
                alt="Projects Services logo"
                className="business-card-image selection-section-logo"
                height={256}
                priority
                sizes="(max-width: 480px) 100vw, (max-width: 1024px) 50vw, 33vw"
                src="/images/PROJECT%20LOGO.webp"
                width={384}
              />
              <div className="business-card-content">
                <h3>Projects Services</h3>
              </div>
            </Link>
            <Link
              className="business-card"
              href="/staff/login?business=emc-shopping-mart"
            >
              <Image
                alt="EMC Shopping Hub promotional banner"
                className="business-card-image selection-section-logo"
                height={941}
                priority
                sizes="(max-width: 480px) 100vw, (max-width: 1024px) 50vw, 33vw"
                src="/images/EMC%20Shopping%20Hub%20Promotional%20Banner.png"
                width={1672}
              />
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
          <p>
            We&apos;re preparing more information for our service areas. Check
            back here for new announcements and updates from Yahweh.
          </p>
        </section>
        <footer className="selection-footer">
          <span>© 2026 Yahweh</span>
        </footer>
      </section>
    </main>
  );
}
