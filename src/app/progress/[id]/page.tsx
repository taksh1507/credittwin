import { redirect } from "next/navigation";

/** Saved plans moved to /plans. Old links keep working. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/plans/${encodeURIComponent((await params).id)}`);
}
