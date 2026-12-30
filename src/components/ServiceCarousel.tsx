"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { ServicePageImage } from "@/lib/servicePages";

export function ServiceCarousel({ images }: { images: ServicePageImage[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (
      hovered ||
      images.length < 2 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % images.length);
    }, 2000);

    return () => window.clearInterval(timer);
  }, [hovered, images.length]);

  function showPrevious() {
    setActiveIndex((index) => (index - 1 + images.length) % images.length);
  }

  function showNext() {
    setActiveIndex((index) => (index + 1) % images.length);
  }

  return (
    <div
      className="service-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label="Service photos"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="service-carousel-window">
        <div
          className="service-carousel-track"
          style={{ transform: `translateX(-${activeIndex * 100}%)` }}
        >
          {images.map((image, index) => (
            <figure className="service-carousel-slide" key={image.path}>
              <Image
                src={image.path}
                alt={image.alt}
                fill
                priority={index === 0}
                sizes="(max-width: 760px) 100vw, 42vw"
              />
              <figcaption>
                <span>{image.credit}</span>
                <span>
                  <a href={image.license_url} target="_blank" rel="noreferrer">
                    {image.license}
                  </a>
                  {" · "}
                  <a href={image.source_url} target="_blank" rel="noreferrer">
                    Source
                  </a>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
        <button
          className="service-carousel-arrow service-carousel-previous"
          type="button"
          onClick={showPrevious}
          aria-label="Show previous service photo"
        >
          ‹
        </button>
        <button
          className="service-carousel-arrow service-carousel-next"
          type="button"
          onClick={showNext}
          aria-label="Show next service photo"
        >
          ›
        </button>
      </div>
      <div className="service-carousel-controls">
        <div
          className="service-carousel-dots"
          role="group"
          aria-label="Choose a service photo"
        >
          {images.map((image, index) => (
            <button
              aria-label={`Show photo ${index + 1}`}
              aria-current={index === activeIndex ? "true" : undefined}
              className={index === activeIndex ? "is-active" : ""}
              key={image.path}
              onClick={() => setActiveIndex(index)}
              type="button"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
