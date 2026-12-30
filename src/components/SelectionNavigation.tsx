"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export function SelectionNavigation() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isOpen]);

  function closeMenu() {
    setIsOpen(false);
  }

  return (
    <>
      <button
        aria-controls="selection-navigation-links"
        aria-expanded={isOpen}
        aria-label={isOpen ? "Close navigation" : "Open navigation"}
        className="selection-menu-toggle"
        onClick={() => setIsOpen((open) => !open)}
        type="button"
      >
        <span />
        <span />
        <span />
      </button>
      <nav
        aria-label="Main navigation"
        className={`selection-nav${isOpen ? " is-open" : ""}`}
        id="selection-navigation-links"
      >
        <div className="selection-nav-primary">
          <Link href="#about-us" onClick={closeMenu}>About us</Link>
          <Link href="#services" onClick={closeMenu}>Services</Link>
          <Link href="#new-updates" onClick={closeMenu}>New updates</Link>
          <Link href="/contact-us" onClick={closeMenu}>Contact us</Link>
        </div>
      </nav>
    </>
  );
}
