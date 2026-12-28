import Link from "next/link";
import { ShoppingHubLogo } from "@/components/ShoppingHubLogo";

export default function EmcShoppingMartAccessPage() {
  return (
    <main className="home-page">
      <section className="home-card business-access-card">
        <Link className="brand" href="/">
          <ShoppingHubLogo />
          <span>EMC Shopping Hub</span>
        </Link>
        <Link className="business-back-link" href="/">
          ← Home / Services
        </Link>
        <p className="eyebrow">Selected shopping workspace</p>
        <h1>EMC Shopping Hub</h1>
        <p className="welcome-description">
          Choose your account type to sign in or register for the supermarket
          workspace.
        </p>
        <div className="home-links">
          <Link
            className="submit-button"
            href="/staff/login?business=emc-shopping-mart"
          >
            Staff sign in
          </Link>
          <Link
            className="secondary-button"
            href="/admin/login?business=emc-shopping-mart"
          >
            Admin sign in
          </Link>
          <Link
            className="business-register-link"
            href="/staff/register?business=emc-shopping-mart"
          >
            Create a staff account
          </Link>
        </div>
      </section>
    </main>
  );
}
