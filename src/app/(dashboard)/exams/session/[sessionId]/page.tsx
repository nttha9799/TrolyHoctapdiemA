"use client";

import React from "react";
import { useParams } from "next/navigation";
import { ExamRunner } from "@/components/exam/ExamRunner";

export default function ExamSessionPage() {
  const params = useParams<{ sessionId: string }>();
  const sessionId = params?.sessionId ?? "";

  if (!sessionId) {
    return null;
  }

  return <ExamRunner sessionId={sessionId} />;
}
