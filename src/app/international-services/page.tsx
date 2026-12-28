import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";

export default function InternationalServicesPage() {
  return (
    <main className="home-page">
      <section className="home-card business-access-card">
        <Link className="brand" href="/">
          <BrandLogo />
        </Link>
        <Link className="business-back-link" href="/">
          ← Home / Services
        </Link>
        <p className="eyebrow">Yahweh business section</p>
        <h1>International Services</h1>
        <p className="welcome-description">
          This section is reserved for Yahweh&apos;s international services.
          Its service details and workflows will be added when they are ready.
        </p>
        <p className="section-status">International Services · Coming soon</p>
      </section>
    </main>
  );
}
