"use client";

import { useEffect, useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import type { AvatarClipId } from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import { useGameStore } from "@/lib/store";
import { hasWebGL } from "@/lib/webgl";
import { Avatar3D } from "./Avatar3D";
import { AvatarPreview } from "./AvatarPreview";

export interface AvatarPreview3DProps {
  avatar: AvatarConfig;
  clip?: AvatarClipId;
}

/**
 * Live 3D avatar on a neutral studio backdrop. Re-renders immediately as the
 * avatar options change, plays the selected animation clip, and runs the local
 * 18+ soft-body preview only when the player has enabled it in Settings.
 */
export function AvatarPreview3D({ avatar, clip = "idle" }: AvatarPreview3DProps) {
  const settings = useGameStore((state) => state.settings);
  const [webgl, setWebgl] = useState<boolean | null>(null);

  useEffect(() => {
    setWebgl(hasWebGL());
  }, []);

  const physics = useMemo(
    () => ({
      enabled: settings.adultConfirmed && settings.adultPhysics && !settings.reducedMotion,
      condition: settings.physicsCondition,
      softness: settings.physicsSoftness,
      damping: settings.physicsDamping,
    }),
    [
      settings.adultConfirmed,
      settings.adultPhysics,
      settings.reducedMotion,
      settings.physicsCondition,
      settings.physicsSoftness,
      settings.physicsDamping,
    ],
  );

  if (webgl !== true) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <AvatarPreview avatar={avatar} height={webgl === false ? 232 : 220} />
      </div>
    );
  }

  const dpr: number | [number, number] = settings.quality === "low" ? 1 : settings.quality === "high" ? [1, 2] : [1, 1.7];

  return (
    <div className="relative h-full w-full">
      <Canvas
        dpr={dpr}
        camera={{ position: [0, 0.02, 3.3], fov: 34, near: 0.05, far: 20 }}
        gl={{
          antialias: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        style={{ touchAction: "pan-y" }}
      >
        <color attach="background" args={["#e8e1d1"]} />
        <ambientLight intensity={0.34} />
        <hemisphereLight args={["#fff3dd", "#7f918b", 0.82]} />
        <directionalLight position={[-2.2, 3.4, 3.2]} intensity={2.0} color="#fff2dd" />
        <directionalLight position={[2.4, 1.6, 1.8]} intensity={0.62} color="#cfe6e0" />
        <directionalLight position={[0, 2.2, -3.0]} intensity={0.5} color="#f3dcc4" />
        <group position={[0, -0.85, 0]}>
          <Avatar3D
            avatar={avatar}
            clip={clip}
            physics={physics}
            reducedMotion={settings.reducedMotion}
            detail={settings.quality}
          />
        </group>
      </Canvas>
    </div>
  );
}
