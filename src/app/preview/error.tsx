"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Btn } from "@/components/ui";

export default function PreviewError({ reset }: { reset: () => void }) {
  const { projectId } = useParams<{ projectId?: string }>();
  return (
    <main className="m-auto p-6 max-w-lg">
      <h1 className="text-lg font-semibold">The preview couldn’t open</h1>
      <p className="my-4 text-sm text-muted">Check your recent jobs in Classic before submitting again.</p>
      <div className="flex items-center gap-4">
        <Link className="text-accent" href={projectId ? `/p/${projectId}` : "/"}>Open Classic</Link>
        <Btn variant="ghost" onClick={reset}>Try again</Btn>
      </div>
    </main>
  );
}
