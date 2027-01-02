"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/**
 * Small procedural studio environment (IBL) so skin, hair and fabric pick up
 * soft fill and realistic specular highlights without external HDR files.
 */
export function StudioEnvironment({ intensity = 0.55 }: { intensity?: number }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04);
    const previousEnv = scene.environment;
    const previousIntensity = scene.environmentIntensity;
    scene.environment = env.texture;
    scene.environmentIntensity = intensity;
    pmrem.dispose();
    return () => {
      scene.environment = previousEnv;
      scene.environmentIntensity = previousIntensity;
      env.dispose();
    };
  }, [gl, scene, intensity]);

  return null;
}
