import Link from "next/link";
import { PortalShell } from "@/components/PortalShell";

const emcWorkspaces = [
  {
    href: "/emc-shopping-mart/overview",
    title: "Operations overview",
    description: "See current sales, stock, and important inventory alerts.",
  },
  {
    href: "/products",
    title: "Products & stock",
    description: "Browse products and check their sellable quantities.",
  },
  {
    href: "/sales/new",
    title: "Record a sale",
    description: "Create a sale using catalog or manual sale items.",
  },
  {
    href: "/sales",
    title: "Sales history",
    description: "Review transactions, print receipts, and export history.",
  },
  {
    href: "/ledger",
    title: "Inventory ledger",
    description: "Review stock receipts and sale-related movements.",
  },
  {
    href: "/reports",
    title: "Reports & charts",
    description: "Review sales performance and current inventory valuation.",
  },
  {
    href: "/notifications",
    title: "Notifications",
    description: "Review expiry and low-stock alerts.",
  },
  {
    href: "/admin/assistant",
    title: "Market insight",
    description: "View sales summaries and supermarket insights.",
  },
];

export default function EmcShoppingMartPage() {
  return (
    <PortalShell
      title="EMC Shopping Hub"
      description="Supermarket operations within Yahweh Consolidated Services Limited."
    >
      <section
        aria-label="Shopping Hub workspaces"
        className="portal-card"
      >
        <div className="portal-card-heading">
          <div>
            <p className="eyebrow">Business workspace</p>
            <h2>Choose a work area</h2>
          </div>
        </div>
        <div className="business-workspace-grid">
          {emcWorkspaces.map((workspace) => (
            <Link
              className="business-workspace-card"
              href={workspace.href}
              key={workspace.href}
            >
              <strong>{workspace.title}</strong>
              <span>{workspace.description}</span>
              <span className="business-card-action">Open work area</span>
            </Link>
          ))}
        </div>
      </section>
    </PortalShell>
  );
}
