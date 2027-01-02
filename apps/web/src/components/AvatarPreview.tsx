import type { ReactElement } from "react";
import type { AvatarConfig } from "@maju-ng/shared-types";
import { avatarModel } from "@maju-ng/avatar-system";

export interface AvatarPreviewProps {
  avatar: AvatarConfig;
  height?: number;
  className?: string;
  /** Dim the figure when a seat is offline. */
  muted?: boolean;
}

/**
 * Compact avatar preview. Every avatar model uses its self-hosted Rocketbox
 * WebP thumbnail, shared by the home screen, lobby seats, 2D table and HUD.
 */
export function AvatarPreview({ avatar, height = 120, className, muted = false }: AvatarPreviewProps): ReactElement {
  const model = avatarModel(avatar.model);
  return (
    <span
      className={className}
      style={{
        width: height * 0.75,
        maxWidth: "100%",
        aspectRatio: "3 / 4",
        height,
        overflow: "hidden",
        display: "block",
        flex: "none",
        opacity: muted ? 0.55 : 1,
        filter: muted ? "grayscale(0.75)" : undefined,
      }}
    >
      {model.thumbnail ? (
        <img
          src={model.thumbnail}
          alt={`${model.label} avatar`}
          width={256}
          height={144}
          loading="lazy"
          decoding="async"
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center", display: "block" }}
        />
      ) : null}
    </span>
  );
}
