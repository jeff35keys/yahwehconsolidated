 "use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";

export default function ContactUsPage() {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setNotice(null);

    const form = event.currentTarget;
    const values = new FormData(form);
    const name = String(values.get("name") ?? "").trim();
    const email = String(values.get("email") ?? "").trim();
    const message = String(values.get("message") ?? "").trim();

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, message }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not send your message.");
      }

      form.reset();
      setNotice({ kind: "success", text: "Your message has been sent. Thank you." });
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Could not send your message.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="home-page section-selection-page">
      <section className="home-card contact-page-card">
        <Link className="brand" href="/">
          <BrandLogo />
        </Link>
        <Link className="business-back-link" href="/">
          ← All sections
        </Link>
        <p className="eyebrow">We&apos;re here to help</p>
        <h1>Contact us</h1>
        <p className="welcome-description">
          Get in touch with Yahweh Consolidated Services Limited.
        </p>

        <div aria-label="Contact details" className="contact-details">
          <p>
            <strong>Email</strong>
            <a href="mailto:info@yahwehconsolidated.com">
              info@yahwehconsolidated.com
            </a>
          </p>
          <p>
            <strong>WhatsApp</strong>
            <span>09112691424</span>
          </p>
        </div>

        <form className="contact-form" onSubmit={submitMessage}>
          <h2>Send us a message</h2>
          <label>
            Your name
            <input autoComplete="name" name="name" placeholder="Name" required />
          </label>
          <label>
            Your email
            <input
              autoComplete="email"
              name="email"
              placeholder="you@example.com"
              type="email"
              required
            />
          </label>
          <label>
            Message
            <textarea
              name="message"
              placeholder="How can we help?"
              rows={4}
              required
              minLength={10}
              maxLength={5000}
            />
          </label>
          {notice && (
            <p
              aria-live="polite"
              className={`notice notice-${notice.kind}`}
              role={notice.kind === "error" ? "alert" : "status"}
            >
              {notice.text}
            </p>
          )}
          <button className="submit-button" disabled={pending} type="submit">
            {pending ? "Sending..." : "Send message"}
          </button>
        </form>
      </section>
    </main>
  );
}
