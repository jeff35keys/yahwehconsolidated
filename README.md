# Yahweh Consolidated Services Limited

This project is the shared Yahweh business portal. EMC Shopping Mart is the first business workspace, with separate administrator/staff access, product and stock records, expiry alerts, and sales reporting.

## Routes

- Staff sign in: `/staff/login`
- Staff registration: `/staff/register`
- Admin sign in: `/admin/login`
- Public section directory: `/`
- International Services: `/international-services`
- Projects: `/projects`
- EMC Shopping Hub role selection: `/emc-shopping-mart/access`
- Consolidated business landing page (after sign-in): `/dashboard`
- EMC Shopping Hub workspace: `/emc-shopping-mart`
- EMC Shopping Hub operations overview: `/emc-shopping-mart/overview`
- Inventory: `/products`
- Sales: `/sales/new`
- Transaction History: `/sales`
- Inventory ledger: `/ledger`
- Sales charts and exports: `/reports`
- Market insight (staff/admin): `/admin/assistant`
- Notifications: `/notifications`
- Add product: `/admin/products/new`
- Admin re-stock: `/admin/stock`
- Admin public announcements: `/admin/announcements`
- Admin login audit: `/admin/audit`
- Admin account management: `/admin/users`

Visitors must choose one of three options at `/` before reaching sign-in or registration: International Services, Projects, or EMC Shopping Hub. The International Services and Projects pages display content from the public-read-only `service_pages` Supabase table. EMC Shopping Hub opens its access page with staff/admin sign-in and staff registration. Direct visits to login or registration without a valid selected business return to `/`. After authentication, users enter the EMC Shopping Hub workspace. Admin accounts cannot self-register: an existing admin creates them from `/admin/users` with a temporary password. The first admin must be promoted by the project owner in Supabase. If email confirmation is enabled in Supabase, staff must confirm their email before signing in.

## Multi-business structure

`/` is the public directory of International Services, Projects, and EMC Shopping Hub. The service pages are populated from Supabase; `/emc-shopping-mart/access` is the Hub's entry point, where a user chooses staff or admin access. A validated business context is preserved through email/password or Google authentication, then login opens `/emc-shopping-mart/overview`. `/dashboard` is the consolidated portal directory after sign-in. More workflows and businesses can be added later. Existing supermarket feature routes remain unchanged for compatibility. The old `/shopping` path redirects to the EMC Shopping Hub access page.

The app remains a single Next.js deployment, including its server-side API routes under `src/app/api`. Render hosts the complete app, so InfinityFree is not required. Render distributes requests across instances when the web service is scaled; configure instance scaling in the Render dashboard when needed. This uses Render's managed routing/load distribution rather than adding a custom balancer service. A `server` folder by itself would not provide load balancing; API extraction is only needed if the system later requires independently deployed services.

### Deploy on Render with a Namecheap domain

1. Push the project to a Git provider supported by Render, then create a Render **Blueprint** for this repository. [`render.yaml`](./render.yaml) defines the Node web service, build/start commands, health check, and required environment variables.
2. Enter the Supabase URL and public anon key plus the server-only service role key in Render. AI provider keys are optional; add them if you want AI features. Never expose the service role or AI keys in frontend code.
3. Deploy and confirm the generated `onrender.com` address loads the public business directory and the APIs.
4. In Render, add the custom domain you purchased through Namecheap. Copy the DNS records Render provides into the domain's DNS settings at Namecheap, then wait for DNS verification and HTTPS provisioning.
5. Update Supabase **Authentication → URL Configuration** and Google OAuth authorized origins/redirect URLs to use the final HTTPS domain. Keep the local development URLs if you still need them.
6. When traffic justifies scaling, increase the Render web service's instance count in the service's scaling settings. Render handles distributing incoming requests; check Render's current plan and pricing before increasing instances.

## Supabase setup

1. Create a Supabase project on the [Supabase website](https://supabase.com/). Its free plan includes a managed PostgreSQL database and Supabase Auth, subject to Supabase's current plan limits.
2. In the Supabase dashboard, open **Authentication → Audit Logs** and enable writing audit logs to the database.
3. Open **SQL Editor**, create a query, paste in [`supabase/schema.sql`](./supabase/schema.sql), and run it. This creates the profiles, catalog, inventory batches/ledger, sales tables, reporting views, optional product-image bucket, access policies, and login-audit function. If you already ran an earlier version, run the updated file again to enable staff sales and history access.
4. In **Project Settings → API** (or **API Keys**, depending on the dashboard), copy the project URL and a publishable/anon key. Do not use or expose the `service_role` secret in this browser app.
5. Copy `.env.local.example` to `.env.local` and fill in the Supabase values. Add at least one AI provider key to enable AI features:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-publishable-or-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-server-only-service-role-key
   GEMINI_API_KEY=your-gemini-api-key
   GROQ_API_KEY=your-groq-api-key
   GEMINI_MODEL=gemini-3.5-flash-lite
   GROQ_MODEL=openai/gpt-oss-20b
   ```

   Keep all API/service keys server-only: never add the `NEXT_PUBLIC_` prefix to them or use them in browser code. Gemini is tried first; Groq is used if Gemini fails. Model variables are optional overrides; use model IDs enabled for your provider account. The non-AI product and notification features do not require an AI key.
   AI requests send the entered product name for categorization and aggregated sales/top-product/alert metrics for summaries to the configured provider. Do not include customer or payment details in product names or notes.
6. In **Authentication → Providers**, enable email/password sign-in. Configure email confirmation to match your needs. If confirmation is enabled, new users must confirm their email before signing in. To enable Google sign-in, follow the Google OAuth setup below.
7. Install dependencies and start the app:

   ```bash
   npm install
   npm run dev
   ```

   Then open `http://localhost:3000`.

The same schema seeds the public service-page text, five carousel images per page, and a distinct credited photo in each service section into `service_pages`. Both pages read this table with the public Supabase key; row-level security allows reads only and does not permit public edits. The images are stored locally in `public/images/services/` so page rendering does not rely on third-party image hosting. The five-image carousels advance every two seconds, pause while hovered, and display each image's creator, source, and CC BY 2.0 license. Service pages include a desktop dropdown for their own service-section headings and a mobile menu with Home page, Contact us, and links to all section headings. The selection page menu contains its general navigation without service-category entries; page copy uses a consistent reading width.

Yahweh-branded pages use `public/images/new RE- YAHWEH LOGO.jpg (3).jpeg` as their wordmark; the browser icon and selection-page header use the same asset. The responsive landing page includes About Us and New Updates information and presents the three section logos in centered cards without a carousel. The optional login/registration background remains `public/images/auth-background.jpg`.

Every application route includes the shared `© 2026 Yahweh` footer.

The public landing page's New Updates feed combines the latest published announcements with the latest service-page content updates. Administrators can create, publish, unpublish, and delete announcements at `/admin/announcements`; drafts are visible only to administrators. Re-run `supabase/schema.sql` to create the announcements table and its public-read/admin-write row-level security policies.

## Google sign-in setup

Google sign-in is available on the staff login, staff registration, and admin login pages. Login pages explain that continuing with a first-time Google account creates a staff profile and ask the user to confirm before redirecting to Google. Admin access is never granted by Google sign-up; an existing administrator must assign the admin role.

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Open **Google Auth Platform** and configure **Branding**, **Audience**, and **Data Access**. For a public staff portal, choose the external audience. While the app is in testing mode, add each test account under **Audience → Test users**. Ensure the `openid`, `email`, and `profile` scopes are enabled.
3. Under **Clients**, create an OAuth client ID with application type **Web application**.
4. Add authorized JavaScript origins for local development and your production frontend origin (no path), for example:

   ```text
   http://localhost:3000
   https://your-frontend-domain.example
   ```

5. Add the Supabase callback URL as an authorized redirect URI. Copy the exact URL shown in **Supabase → Authentication → Providers → Google**; it normally looks like:

   ```text
   https://<project-ref>.supabase.co/auth/v1/callback
   ```

   This Google redirect URI is Supabase's callback, not the app callback. Save the Google OAuth **Client ID** and **Client secret**.
6. In **Supabase → Authentication → Providers → Google**, enable Google and paste in the Client ID and Client secret. Save the provider settings.
7. In **Supabase → Authentication → URL Configuration**, set **Site URL** to your production frontend origin. Add these app redirect URLs to the allowed redirect URLs:

   ```text
   http://localhost:3000/auth/callback?role=staff&business=emc-shopping-mart
   http://localhost:3000/auth/callback?role=admin&business=emc-shopping-mart
   http://localhost:3000/staff/login?business=emc-shopping-mart
   https://your-domain.example/auth/callback?role=staff&business=emc-shopping-mart
   https://your-domain.example/auth/callback?role=admin&business=emc-shopping-mart
   https://your-domain.example/staff/login?business=emc-shopping-mart
   ```

   Replace the example production domain with the actual domain used to open the app. Add each development, preview, or production callback URL you will use. If you also use login pages without a selected business, add their callback/login URLs too.
8. Re-run [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor so new Google accounts receive their display name in the staff profile. Test with a staff account first; for admin sign-in, use an existing Google-authenticated profile that an administrator has already promoted to `admin`.

## Creating an administrator

1. The project owner creates the first account at `/staff/register?business=emc-shopping-mart`, then runs the promotion statement at the bottom of `supabase/schema.sql` for that account.
2. After signing in, that admin opens `/admin/users` and creates additional admin accounts with a temporary password.
3. Share the temporary password securely; the new admin can change it after signing in at `/admin/login`.
4. Admins can remove other admins, but cannot delete their own account or the last remaining admin.

The browser key is intentionally restricted by row-level security: users can read only their own profile, and they cannot change their role. Admin account creation and role assignment happen on the server after verifying the current admin.

## Login audit

After an administrator signs in, use **View login audit** or open `/admin/audit`. The page shows up to 200 recent Supabase Auth `login` events across staff and admin accounts. Audit reads are guarded by a database function that checks the caller's `profiles.role`; non-admin users cannot read the records. Supabase Auth audit payloads may omit an explicit success/failure outcome, in which case the page labels the record as an attempt.

## Admin account management

After an administrator signs in, open `/admin/users` or select **Manage users**. Administrators can change their own password after confirming the current password, create admin accounts with a temporary password, and delete staff or other admin accounts by typing the account email to confirm. Self-deletion and deleting the last admin are blocked.

The user-management API verifies the caller's Supabase access token and admin role on the server before using the service role key. The key must remain in `.env.local` on the server and must never be exposed in client code.

## Supermarket workflow

1. **Sign in:** Admins and staff use their separate login pages and land on `/dashboard`. Both roles can record sales, view inventory, transaction history, the ledger, reports, market insight, and notifications. Only admins can add catalog products, re-stock, and manage accounts.
2. **Add a product:** An admin adds a newly purchased product to the catalog at `/admin/products/new` with its SKU/barcode, unit, cost price, selling price, and low-stock alert threshold. Adding a product creates its catalog record with zero stock; it does not change inventory. Allowed categories are Drugs, Provisions, Body care, Drinks, Food Items, Stationaries, Kitchen Utensils, Clothings, House hold items, and Electricals. Re-run [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor to migrate an existing project to these categories; existing products are retained and assigned to the closest matching category. The AI can suggest a category from this list; the admin can override it. Product images are optional and stored in the private `product-images` Storage bucket. Catalog, overview, and sale-entry pages refresh after product/stock changes, when returning to the tab, and every 30 seconds; sale entry also shows products with zero sellable stock as unavailable.
3. **Re-stock existing products:** An admin uses `/admin/stock` or calls `record_stock_receipt` with an existing product, quantity to add, unit cost, and optional expiry date. This creates a stock batch and a positive `stock_in` ledger entry. Every batch can have its own expiry date and cost.
4. **Record a sale:** Staff or an admin uses `/sales/new` to search for catalog products and add them to checkout. Catalog items use the current database price, require available non-expired stock, and create linked negative ledger entries. The page also supports manual pharmacy/other items that are not in the catalog; enter their name, quantity, and unit selling price. These manual lines share the same numbered receipt and are included in daily/monthly revenue and units sold, but they do not change inventory and have no cost recorded. As a result, gross profit can be overstated for sales containing manual items. Both item types are saved atomically by `record_sale`. Re-run [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor to enable manual items on an existing project.
5. **Monitor stock and expiry:** The `/notifications` page shows database-derived alerts to admins and staff for expired items, items expiring within 30 days, and stock at or below its reorder level. `product_inventory` reports added, sold, available, sellable, expired, cost-value, retail-value, and next-expiry figures.
6. **Show performance:** `/reports` displays daily/monthly totals and trends, a daily wave chart, a monthly bar chart, and inventory valuation. Market insight displays SQL-calculated sales and gross-profit totals plus frequently purchased products for the last 30 days. Gemini (with Groq fallback) summarizes metrics and alerts; it does not calculate financial totals or decide whether an item is expired.
7. **Download history and reports:** Print an individual receipt from its sale-history row, or download branded landscape PDF or DOCX files from `/sales` for transaction history and `/ledger` for stock movements. Exported report headings and text in record rows/columns are uppercase. The combined sales and inventory summaries from `/reports` include calculated sales, cost of goods, gross profit/margin, daily and monthly comparisons, and per-product current inventory valuations and expiry dates.

Transaction History exports include a stable `SALE-` reference derived from each receipt number and include the current search results from the latest 200 loaded transactions. Manual sale lines are labeled as not inventory-tracked; their unrecorded cost can overstate gross profit. Ledger exports include a stable `LED-` reference for every movement and the related `SALE-` reference for sale deductions; they include up to the latest 500 movements and can be filtered by movement type. The combined report includes the latest 30 daily summaries, 12 monthly summaries, and all active products in current inventory. SQL functions enforce that staff can record sales, while catalog and re-stock mutations remain admin-only.
