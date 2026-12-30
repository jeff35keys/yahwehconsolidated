import Image from "next/image";
import { ServiceCarousel } from "@/components/ServiceCarousel";
import { ServiceNavigation } from "@/components/ServiceNavigation";
import type { ServicePageContent } from "@/lib/servicePages";
import { getServiceSectionAnchor } from "@/lib/serviceSectionAnchor";

export function ServicePage({ content }: { content: ServicePageContent }) {
  return (
    <main className="home-page service-content-page">
      <article className="home-card service-page-card">
        <ServiceNavigation content={content} />

        <div className="service-intro-layout">
          <header className="service-page-header">
            <p className="eyebrow">{content.eyebrow}</p>
            <h1>{content.title}</h1>
            <p className="welcome-description">{content.intro}</p>
          </header>
          <ServiceCarousel images={content.carousel_images} />
        </div>

        <div className="service-sections">
          {content.sections.map((section, index) => (
            <section
              className={`service-section${section.image ? "" : " service-section-no-image"}`}
              id={getServiceSectionAnchor(content.slug, index)}
              key={section.heading}
            >
              {section.image ? (
                <figure className="service-section-image">
                  <Image
                    src={section.image.path}
                    alt={section.image.alt}
                    fill
                    sizes="(max-width: 760px) 100vw, 30vw"
                  />
                  <figcaption>
                    <span>{section.image.credit}</span>
                    <span>
                      <a
                        href={section.image.license_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {section.image.license}
                      </a>
                      {" · "}
                      <a
                        href={section.image.source_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Source
                      </a>
                    </span>
                  </figcaption>
                </figure>
              ) : null}
              <div className="service-section-copy">
                <h2>{section.heading}</h2>
                {section.intro ? <p>{section.intro}</p> : null}
                {section.items.length > 0 ? (
                  <ul>
                    {section.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </section>
          ))}
        </div>

        <section className="service-commitment">
          <h2>{content.commitment_title}</h2>
          <p>{content.commitment}</p>
          {content.highlights.length > 0 ? (
            <>
              <h3>{content.highlights_title}</h3>
              <ul>
                {content.highlights.map((highlight) => (
                  <li key={highlight}>{highlight}</li>
                ))}
              </ul>
            </>
          ) : null}
        </section>

        <footer className="service-page-footer">
          <p className="service-tagline">{content.tagline}</p>
          <h2>{content.cta_title}</h2>
          <p>{content.cta}</p>
        </footer>
      </article>
    </main>
  );
}
