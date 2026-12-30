"use client";

import Link from "next/link";
import { useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import type { ServicePageContent } from "@/lib/servicePages";
import { getServiceSectionAnchor } from "@/lib/serviceSectionAnchor";

export function ServiceNavigation({
  content,
}: {
  content: Pick<ServicePageContent, "slug" | "sections">;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const serviceLabel =
    content.slug === "projects" ? "Project Services" : "International Services";

  function closeMenu() {
    setIsOpen(false);
  }

  return (
    <nav className="service-navigation" aria-label="Service page navigation">
      <Link
        className="service-navigation-brand"
        href="/"
        aria-label="Yahweh home"
        onClick={closeMenu}
      >
        <BrandLogo />
      </Link>
      <button
        className="service-menu-toggle"
        type="button"
        aria-expanded={isOpen}
        aria-controls="service-navigation-links"
        aria-label={isOpen ? "Close navigation" : "Open navigation"}
        onClick={() => setIsOpen((open) => !open)}
      >
        <span />
        <span />
        <span />
      </button>
      <div
        className={`service-navigation-links${isOpen ? " is-open" : ""}`}
        id="service-navigation-links"
      >
        <Link className="service-navigation-home" href="/" onClick={closeMenu}>
          Home page
        </Link>
        <details className="service-navigation-dropdown">
          <summary>{serviceLabel}</summary>
          <div className="service-navigation-dropdown-links">
            {content.sections.map((section, index) => (
              <Link
                href={`#${getServiceSectionAnchor(content.slug, index)}`}
                key={`${content.slug}-${index}`}
                onClick={closeMenu}
              >
                {section.heading}
              </Link>
            ))}
          </div>
        </details>
        <Link
          className="service-navigation-contact"
          href="/contact-us"
          onClick={closeMenu}
        >
          Contact us
        </Link>
        <div className="service-navigation-mobile-sections">
          {content.sections.map((section, index) => (
            <Link
              href={`#${getServiceSectionAnchor(content.slug, index)}`}
              key={`${content.slug}-${index}`}
              onClick={closeMenu}
            >
              {section.heading}
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}
