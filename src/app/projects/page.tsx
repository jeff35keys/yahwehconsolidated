import { ServicePage } from "@/components/ServicePage";
import { getServicePageContent } from "@/lib/servicePages";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const content = await getServicePageContent("projects");
  return <ServicePage content={content} />;
}
