import type { AvatarClipId } from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import type { AvatarPerformanceCue } from "@/lib/avatarReactions";

export interface AvatarPhysicsSettings {
  enabled: boolean;
  condition: "none" | "bra" | "sports" | "bikini";
  softness: number;
  damping: number;
}

export interface Avatar3DProps {
  avatar: AvatarConfig;
  clip?: AvatarClipId;
  /** Expressive reaction layer (facial blendshapes + procedural gesture/dance). */
  performance?: AvatarPerformanceCue;
  /** Seated table pose using the built-in sit_table_idle clip. */
  seated?: boolean;
  /** False pauses all avatar animation and clears expressive layers. */
  animationsEnabled?: boolean;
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
