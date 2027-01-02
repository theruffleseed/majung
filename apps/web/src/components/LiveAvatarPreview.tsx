"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import type { AvatarClipId } from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import type { AvatarPerformanceCue } from "@/lib/avatarReactions";
import type { AvatarCameraView } from "./AvatarPreview3D";
import { AvatarPreview } from "./AvatarPreview";

const AvatarPreview3D = dynamic(() => import("./AvatarPreview3D").then((module) => module.AvatarPreview3D), {
  ssr: false,
  loading: () => null,
});

export interface LiveAvatarPreviewProps {
  avatar: AvatarConfig;
  clip?: AvatarClipId;
  height?: number;
  /** Fill a parent-sized container instead of using a fixed pixel height. */
  fill?: boolean;
  className?: string;
  performance?: AvatarPerformanceCue;
  seated?: boolean;
  cameraView?: AvatarCameraView;
}

/** Studio-sized preview used on the avatar editor and in the lobby avatar sheet. */
export function LiveAvatarPreview({
  avatar,
  clip = "idle",
  height = 320,
  fill = false,
  className = "",
  performance,
  seated = false,
  cameraView,
}: LiveAvatarPreviewProps) {
  const [ready, setReady] = useState(false);
  const handleReady = useCallback(() => setReady(true), []);

  // Show the thumbnail again while a different mesh loads.
  useEffect(() => {
    setReady(false);
  }, [avatar.model]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-line bg-[#e8e1d1] ${fill ? "h-full" : ""} ${className}`}
      style={fill ? undefined : { height }}
    >
      <div
        aria-hidden={ready}
        className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 transition-opacity duration-200 ${
          ready ? "opacity-0" : "opacity-100"
        }`}
      >
        <AvatarPreview avatar={avatar} height={fill ? 224 : height >= 300 ? 224 : Math.max(140, height - 42)} />
        <span className="text-[11px] text-muted">Loading 3D preview...</span>
      </div>
      <div className="relative z-10 h-full w-full">
        <AvatarPreview3D
          avatar={avatar}
          clip={clip}
          performance={performance}
          seated={seated}
          cameraView={cameraView}
          onReady={handleReady}
        />
      </div>
      <span
        aria-hidden={!ready}
        className={`pointer-events-none absolute inset-x-0 bottom-2 z-20 text-center text-[11px] text-muted transition-opacity duration-200 ${
          ready ? "opacity-100" : "opacity-0"
        }`}
      >
        Drag to rotate. Pinch to zoom. Two-finger drag to pan.
      </span>
    </div>
  );
}
