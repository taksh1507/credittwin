import { PlanDetail } from "@/components/PlanDetail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <PlanDetail id={(await params).id} />;
}
