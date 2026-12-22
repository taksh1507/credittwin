import { Checklist } from "@/components/views/plans/Checklist";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="wrap page">
      <Checklist id={(await params).id} />
    </div>
  );
}
