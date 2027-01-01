"use client";

import dynamic from "next/dynamic";
import type { AvatarClipId } from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import { AvatarPreview } from "./AvatarPreview";

const AvatarPreview3D = dynamic(() => import("./AvatarPreview3D").then((module) => module.AvatarPreview3D), {
  ssr: false,
  loading: () => null,
});

export interface LiveAvatarPreviewProps {
  avatar: AvatarConfig;
  clip?: AvatarClipId;
  height?: number;
}

/** Studio-sized preview used on the avatar editor and in the lobby avatar sheet. */
export function LiveAvatarPreview({ avatar, clip = "idle", height = 320 }: LiveAvatarPreviewProps) {
  return (
    <div
      className="relative w-full overflow-hidden rounded-2xl border border-line bg-[#e8e1d1]"
      style={{ height }}
    >
      <div className="sr-only">
        <AvatarPreview avatar={avatar} height={232} />
      </div>
      <AvatarPreview3D avatar={avatar} clip={clip} />
    </div>
  );
}
