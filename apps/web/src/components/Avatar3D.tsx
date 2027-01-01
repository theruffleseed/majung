"use client";

import type { AvatarClipId } from "@maju-ng/avatar-system";
import { avatarModel } from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import { ProceduralAvatar3D, type AvatarPhysicsSettings, type Avatar3DProps } from "./ProceduralAvatar3D";
import { RocketboxAvatar3D } from "./RocketboxAvatar3D";

export type { AvatarPhysicsSettings, Avatar3DProps };

/** Switches between the self-hosted realistic Rocketbox mesh and the procedural rig. */
export function Avatar3D(props: Avatar3DProps) {
  const model = avatarModel(props.avatar.model);
  if (model.realistic) return <RocketboxAvatar3D {...props} modelId={model.id} />;
  return <ProceduralAvatar3D {...props} />;
}

export type { AvatarClipId, AvatarConfig };
