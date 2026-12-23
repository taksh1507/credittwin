"use client";

import Link from "next/link";
import { CalendarClock, GitCompareArrows, SlidersHorizontal, Target } from "lucide-react";
import type { ReactNode } from "react";
import { OutArrow, PageHead, Tabs } from "@/components/ui/ui";

const TABS = [
  { href: "/simulator", label: "Compare", icon: <GitCompareArrows size={17} aria-hidden="true" /> },
  { href: "/simulator/split", label: "Split", icon: <SlidersHorizontal size={17} aria-hidden="true" /> },
  { href: "/simulator/timing", label: "Timing", icon: <CalendarClock size={17} aria-hidden="true" /> },
  { href: "/simulator/goal", label: "Goal", icon: <Target size={17} aria-hidden="true" /> },
];

export function SimulatorFrame(props: { title: string; sub: string; back?: boolean; children: ReactNode }) {
  return (
    <>
      <PageHead title={props.title} sub={props.sub} action={<Link href="/plan" className="btn out">{props.back ? "Back to plan" : "View plan"} <OutArrow /></Link>} />
      <Tabs label="Simulator tools" items={TABS} />
      {props.children}
    </>
  );
}
