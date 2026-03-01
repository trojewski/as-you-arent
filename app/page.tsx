"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import LandingScreen from "@/components/LandingScreen";
import { setStream } from "@/lib/streamStore";

export default function HomePage() {
  const router = useRouter();
  const [, setLocalStream] = useState<MediaStream | null>(null);

  const handlePermissionGranted = (stream: MediaStream) => {
    setLocalStream(stream);
    setStream(stream);
    router.push("/experience");
  };

  return <LandingScreen onPermissionGranted={handlePermissionGranted} />;
}
