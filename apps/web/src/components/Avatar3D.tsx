"use client";

import type { AvatarClipId } from "@maju-ng/avatar-system";
import { avatarModel } from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import type { Avatar3DProps, AvatarPhysicsSettings } from "./Avatar3DTypes";
import { RocketboxAvatar3D } from "./RocketboxAvatar3D";

export type { AvatarPhysicsSettings, Avatar3DProps };

/** Renders the selected self-hosted realistic Rocketbox avatar. */
export function Avatar3D(props: Avatar3DProps) {
  const model = avatarModel(props.avatar.model);
  return <RocketboxAvatar3D {...props} modelId={model.id} />;
}

export type { AvatarClipId, AvatarConfig };
