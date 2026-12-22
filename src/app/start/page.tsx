import { Suspense } from "react";
import { Wizard } from "@/components/start/Wizard";

export default function Page() {
  return (
    <Suspense>
      <Wizard />
    </Suspense>
  );
}
