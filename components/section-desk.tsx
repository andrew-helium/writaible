"use client";

import { useParams } from "next/navigation";
import { Workspace } from "@/components/workspace";

export function SectionDesk() {
  const params = useParams<{ sectionId: string }>();
  const sectionId = Array.isArray(params.sectionId) ? params.sectionId[0] : params.sectionId;
  return <Workspace desk={{ kind: "section", sectionId }} />;
}
