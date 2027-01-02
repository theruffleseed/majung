import type { AvatarClipId } from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";

export interface AvatarPhysicsSettings {
  enabled: boolean;
  condition: "none" | "bra" | "sports" | "bikini";
  softness: number;
  damping: number;
}

export interface Avatar3DProps {
  avatar: AvatarConfig;
  clip?: AvatarClipId;
  physics?: AvatarPhysicsSettings;
  reducedMotion?: boolean;
  /** Phase offset so three avatars do not bob in sync. */
  seed?: number;
  /** Raise arms / lean for the winner. */
  highlight?: boolean;
  /** Geometry tessellation tier. */
  detail?: "low" | "medium" | "high";
  /** Called once the first frame of the avatar is ready to show. */
  onReady?: () => void;
  /** Called when the avatar cannot be drawn at all. */
  onError?: (message: string) => void;
}
