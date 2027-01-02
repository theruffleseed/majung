"use client";

import { Component, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { AvatarClipId } from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import { useGameStore } from "@/lib/store";
import { hasWebGL } from "@/lib/webgl";
import type { AvatarPerformanceCue } from "@/lib/avatarReactions";
import { Avatar3D } from "./Avatar3D";
import { AvatarPreview } from "./AvatarPreview";
import { StudioEnvironment } from "./StudioEnvironment";

export type AvatarCameraViewName = "front" | "threeQuarter" | "side" | "back";

export interface AvatarCameraView {
  name: AvatarCameraViewName;
  nonce: number;
}

export interface AvatarPreview3DProps {
  avatar: AvatarConfig;
  clip?: AvatarClipId;
  /** Fired once the scene has something visible (or a fallback is shown). */
  onReady?: () => void;
  performance?: AvatarPerformanceCue;
  seated?: boolean;
  cameraView?: AvatarCameraView;
}

class PreviewErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode; onError: (message: string) => void },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    console.warn("[avatar] 3D preview failed:", error);
    this.props.onError("The 3D preview hit an error on this device.");
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function FallbackPreview({
  avatar,
  message,
  onRetry,
}: {
  avatar: AvatarConfig;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#e8e1d1] p-3 text-center">
      <AvatarPreview avatar={avatar} height={210} />
      {message ? (
        <>
          <p className="max-w-xs text-xs leading-relaxed text-muted">{message}</p>
          {onRetry ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
              Reload 3D
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function CameraViewSync({ view }: { view?: AvatarCameraView }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as unknown as
    | { target: THREE.Vector3; update?: () => void }
    | null;
  useEffect(() => {
    if (!view || !(camera instanceof THREE.PerspectiveCamera)) return;
    const target = new THREE.Vector3(0, 0.02, 0);
    const distance = 3.25;
    if (view.name === "front") camera.position.set(0, 0.05, distance);
    else if (view.name === "threeQuarter") camera.position.set(1.95, 0.16, 2.55);
    else if (view.name === "side") camera.position.set(distance, 0.05, 0);
    else camera.position.set(0, 0.05, -distance);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    if (controls?.target) {
      controls.target.copy(target);
      controls.update?.();
    }
  }, [camera, controls, view?.name, view?.nonce]);
  return null;
}

/**
 * Live 3D avatar on a neutral studio backdrop. Re-renders immediately as the
 * avatar options change, plays the selected animation clip, and runs the local
 * 18+ soft-body preview only when the player has enabled it in Settings.
 * Transparent canvas lets LiveAvatarPreview show its thumbnail until the first
 * model is ready, and WebGL failures fall back to the same visual.
 */
export function AvatarPreview3D({ avatar, clip = "idle", onReady, performance, seated = false, cameraView }: AvatarPreview3DProps) {
  const settings = useGameStore((state) => state.settings);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);

  useEffect(() => {
    setWebgl(hasWebGL());
  }, [retryKey]);

  useEffect(() => {
    if (webgl === false) onReady?.();
  }, [webgl, onReady]);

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

  const handleError = useCallback(
    (message: string) => {
      setError(message);
      onReady?.();
    },
    [onReady],
  );

  const retry = useCallback(() => {
    setError(null);
    setContextLost(false);
    setWebgl(null);
    setRetryKey((key) => key + 1);
  }, []);

  if (webgl === null) return null;

  if (webgl !== true) {
    return <FallbackPreview avatar={avatar} />;
  }

  if (error || contextLost) {
    return (
      <FallbackPreview
        avatar={avatar}
        message={contextLost ? "The 3D view paused on this device." : error ?? undefined}
        onRetry={retry}
      />
    );
  }

  const dpr: number | [number, number] = settings.quality === "low" ? 1 : [1, 2];
  const fallback = <FallbackPreview avatar={avatar} message="The 3D view could not start on this device." onRetry={retry} />;

  return (
    <div className="relative h-full w-full">
      <PreviewErrorBoundary key={retryKey} fallback={fallback} onError={handleError}>
        <Canvas
          dpr={dpr}
          camera={{ position: [0, 0.01, 3.3], fov: 32, near: 0.05, far: 20 }}
          gl={{
            alpha: true,
            antialias: true,
            powerPreference: "high-performance",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.05,
          }}
          style={{ touchAction: "none" }}
          onCreated={({ gl }) => {
            const canvas = gl.domElement;
            canvas.addEventListener("webglcontextlost", (event) => {
              event.preventDefault();
              setContextLost(true);
              onReady?.();
            });
            canvas.addEventListener("webglcontextrestored", () => {
              setContextLost(false);
            });
          }}
        >
          <StudioEnvironment intensity={0.55} />
          <ambientLight intensity={0.12} />
          <hemisphereLight args={["#fff4e2", "#667873", 0.4]} />
          <directionalLight position={[-2.4, 3.6, 3.2]} intensity={2.35} color="#fff0dc" />
          <directionalLight position={[2.8, 1.5, 2.2]} intensity={0.55} color="#d6e9f0" />
          <directionalLight position={[0.4, 2.6, -3.2]} intensity={1.15} color="#ffe3c8" />
          <mesh position={[0, -0.829, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.42, 40]} />
            <meshBasicMaterial color="#4f4638" transparent opacity={0.12} depthWrite={false} />
          </mesh>
          <group position={[0, -0.83, 0]}>
            <Avatar3D
              avatar={avatar}
              clip={clip}
              performance={performance}
              seated={seated}
              animationsEnabled={settings.avatarAnimations}
              physics={physics}
              reducedMotion={settings.reducedMotion}
              detail={settings.quality}
              onReady={onReady}
              onError={handleError}
            />
          </group>
          <OrbitControls
            ref={controlsRef}
            makeDefault
            target={[0, 0, 0]}
            enablePan
            screenSpacePanning
            panSpeed={0.85}
            enableDamping
            dampingFactor={0.08}
            rotateSpeed={0.8}
            zoomSpeed={0.85}
            minDistance={1.05}
            maxDistance={5}
            minPolarAngle={Math.PI * 0.22}
            maxPolarAngle={Math.PI * 0.6}
            onChange={() => {
              const controls = controlsRef.current;
              if (!controls) return;
              const target = controls.target;
              const maxPan = 0.75;
              const length = target.length();
              if (length <= maxPan) return;
              const scale = maxPan / length;
              const dx = target.x * (scale - 1);
              const dy = target.y * (scale - 1);
              const dz = target.z * (scale - 1);
              target.set(target.x + dx, target.y + dy, target.z + dz);
              controls.object.position.x += dx;
              controls.object.position.y += dy;
              controls.object.position.z += dz;
            }}
          />
          <CameraViewSync view={cameraView} />
        </Canvas>
      </PreviewErrorBoundary>
    </div>
  );
}
