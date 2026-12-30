import { ServicePage } from "@/components/ServicePage";
import { getServicePageContent } from "@/lib/servicePages";

export const dynamic = "force-dynamic";

export default async function InternationalServicesPage() {
  const content = await getServicePageContent("international-services");
  return <ServicePage content={content} />;
}
