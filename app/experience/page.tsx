"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import WaterMirror from "@/components/WaterMirror";
import { getStream } from "@/lib/streamStore";

export default function ExperiencePage() {
  const router = useRouter();
  const [stream, setStream] = useState<MediaStream | null>(null);

  useEffect(() => {
    const stored = getStream();
    if (!stored) {
      router.replace("/");
      return;
    }
    setStream(stored);
  }, [router]);

  if (!stream) {
    return null;
  }

  return <WaterMirror stream={stream} />;
}

