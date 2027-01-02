"use client";

import { useEffect } from "react";
import * as THREE from "three";
import type { Avatar as RocketboxAvatar } from "rocketbox-threejs";

interface BoneRest {
  pos: THREE.Vector3;
}

function modelBone(avatar: RocketboxAvatar, name: string): BoneRest | null {
  const bone = avatar.getBone(name);
  if (!bone) return null;
  const p = new THREE.Vector3();
  bone.getWorldPosition(p);
  avatar.scene.worldToLocal(p);
  return { pos: p };
}

function attachAtModelPoint(
  avatar: RocketboxAvatar,
  boneName: string,
  object: THREE.Object3D,
  modelPosition: THREE.Vector3,
  modelQuaternion?: THREE.Quaternion,
): void {
  const bone = avatar.getBone(boneName);
  if (!bone) return;
  avatar.scene.updateMatrixWorld(true);
  const worldPosition = avatar.scene.localToWorld(modelPosition.clone());
  const localPosition = bone.worldToLocal(worldPosition.clone());
  object.position.copy(localPosition);
  if (modelQuaternion) {
    const boneWorldQuat = new THREE.Quaternion();
    bone.getWorldQuaternion(boneWorldQuat);
    const sceneWorldQuat = new THREE.Quaternion();
    avatar.scene.getWorldQuaternion(sceneWorldQuat);
    // Cancel the parent's world rotation, then apply the desired model-space orientation.
    object.quaternion.copy(boneWorldQuat).invert().multiply(sceneWorldQuat).multiply(modelQuaternion);
  } else {
    const boneWorldQuat = new THREE.Quaternion();
    bone.getWorldQuaternion(boneWorldQuat);
    const sceneWorldQuat = new THREE.Quaternion();
    avatar.scene.getWorldQuaternion(sceneWorldQuat);
    object.quaternion.copy(boneWorldQuat).invert().multiply(sceneWorldQuat);
  }
  bone.add(object);
}

function headBounds(avatar: RocketboxAvatar): { min: THREE.Vector3; max: THREE.Vector3; center: THREE.Vector3; width: number; height: number; depth: number } | null {
  const head = avatar.skinnedMeshes.find((mesh) => {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    return materials.some((material) => /head/i.test(material?.name ?? ""));
  });
  if (!head) return null;
  avatar.scene.updateMatrixWorld(true);
  head.skeleton?.update();
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const v = new THREE.Vector3();
  const count = head.geometry.attributes.position.count;
  for (let i = 0; i < count; i++) {
    head.getVertexPosition(i, v);
    min.min(v);
    max.max(v);
  }
  const center = min.clone().add(max).multiplyScalar(0.5);
  return { min, max, center, width: max.x - min.x, height: max.y - min.y, depth: max.z - min.z };
}

function metal(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, metalness: 0.72, roughness: 0.3 });
}

function matte(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, metalness: 0.02, roughness: 0.78 });
}

function makeGlasses(bounds: NonNullable<ReturnType<typeof headBounds>>): THREE.Group {
  const group = new THREE.Group();
  const frame = metal("#1c2226");
  const lens = new THREE.MeshPhysicalMaterial({
    color: "#9fc5d4",
    transparent: true,
    opacity: 0.28,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 0.8,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const width = Math.min(0.145, bounds.width * 0.68);
  const lensR = width * 0.215;
  const templeLength = Math.max(0.08, bounds.max.z - bounds.center.z + 0.06);
  for (const side of [-1, 1] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(lensR, 0.0034, 8, 24), frame);
    ring.scale.set(1.12, 0.86, 1);
    ring.position.set(side * width * 0.255, 0, 0);
    group.add(ring);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(lensR * 0.95, 20), lens);
    glass.scale.set(1.12, 0.86, 1);
    glass.position.set(side * width * 0.255, 0, 0.0004);
    group.add(glass);
    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.0042, templeLength), frame);
    temple.position.set(side * width * 0.51, 0.004, -templeLength / 2);
    group.add(temple);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(width * 0.14, 0.0036, 0.0036), frame);
  bridge.position.set(0, 0.005, 0);
  group.add(bridge);
  return group;
}

function makeEarrings(bounds: NonNullable<ReturnType<typeof headBounds>>): THREE.Group {
  const group = new THREE.Group();
  const gold = metal("#d2ab45");
  const earX = bounds.width * 0.48;
  for (const side of [-1, 1] as const) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.0105, 0.0022, 6, 18), gold);
    hoop.position.set(side * earX, -0.014, 0);
    group.add(hoop);
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 8, 8), gold);
    drop.position.set(side * earX, -0.026, 0);
    group.add(drop);
  }
  return group;
}

function makeNecklace(): THREE.Group {
  const group = new THREE.Group();
  const gold = metal("#d2ab45");
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.0028, 8, 36), gold);
  ring.rotation.x = Math.PI / 2;
  ring.scale.set(1.12, 0.82, 1);
  group.add(ring);
  const pendant = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 10), gold);
  pendant.position.set(0, -0.045, 0.075);
  group.add(pendant);
  return group;
}

function makeWristItem(
  avatar: RocketboxAvatar,
  kind: "bracelet" | "watch",
): { group: THREE.Group; position: THREE.Vector3; quaternion: THREE.Quaternion } | null {
  const hand = modelBone(avatar, "Bip01 L Hand");
  const forearm = modelBone(avatar, "Bip01 L Forearm");
  if (!hand || !forearm) return null;
  const group = new THREE.Group();
  const metalColor = kind === "watch" ? "#b9c0c7" : "#d2ab45";
  const bandMaterial = metal(metalColor);
  const bandRadius = 0.024;
  const band = new THREE.Mesh(new THREE.TorusGeometry(bandRadius, kind === "watch" ? 0.0065 : 0.0045, 8, 24), bandMaterial);
  group.add(band);
  if (kind === "watch") {
    const caseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.008, 20), metal("#20252b"));
    caseMesh.position.set(0, bandRadius + 0.004, 0);
    group.add(caseMesh);
    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(0.012, 20),
      new THREE.MeshStandardMaterial({ color: "#f2f4f2", roughness: 0.35 }),
    );
    dial.rotation.x = -Math.PI / 2;
    dial.position.set(0, bandRadius + 0.0085, 0);
    group.add(dial);
  }
  const axis = hand.pos.clone().sub(forearm.pos).normalize();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
  return { group, position: hand.pos.clone(), quaternion };
}

function makeHairClip(): THREE.Group {
  const group = new THREE.Group();
  const rose = metal("#d06a86");
  const left = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.032, 8), rose);
  left.rotation.z = Math.PI / 2;
  left.position.set(-0.016, 0, 0);
  group.add(left);
  const right = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.032, 8), rose);
  right.rotation.z = -Math.PI / 2;
  right.position.set(0.016, 0, 0);
  group.add(right);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.010, 10, 10), matte("#f0c1cf"));
  knot.position.set(0, 0, 0.004);
  group.add(knot);
  return group;
}

function makeHeadband(bounds: NonNullable<ReturnType<typeof headBounds>>): THREE.Group {
  const group = new THREE.Group();
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(bounds.width * 0.49, 0.006, 8, 32, Math.PI * 1.1),
    matte("#2e8b6f"),
  );
  band.rotation.set(0.22, 0, Math.PI * 0.45);
  group.add(band);
  return group;
}

function makeCap(bounds: NonNullable<ReturnType<typeof headBounds>>): THREE.Group {
  const group = new THREE.Group();
  const cloth = matte("#1f5a52");
  const r = bounds.width * 0.47;
  const crown = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), cloth);
  crown.scale.set(1.05, 0.85, 1.12);
  crown.position.set(0, -r * 0.08, 0.008);
  group.add(crown);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.08, 0.012, 28, 1, false, 0, Math.PI), cloth);
  brim.position.set(0, -r * 0.12, r * 0.52);
  brim.rotation.x = Math.PI / 2;
  group.add(brim);
  const button = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 8), metal("#c9a227"));
  button.position.set(0, r * 0.80, 0.008);
  group.add(button);
  return group;
}

function makeSongkok(bounds: NonNullable<ReturnType<typeof headBounds>>): THREE.Group {
  const group = new THREE.Group();
  const velvet = matte("#141d1c");
  const rBottom = bounds.width * 0.47;
  const rTop = bounds.width * 0.43;
  const height = bounds.height * 0.26;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, height, 28), velvet);
  cap.scale.z = 1.12;
  cap.position.set(0, -height * 0.25, 0);
  group.add(cap);
  return group;
}

function makeKain(bounds: NonNullable<ReturnType<typeof headBounds>>): THREE.Group {
  const group = new THREE.Group();
  const cloth = matte("#2a6f69");
  const wrap = new THREE.Mesh(new THREE.SphereGeometry(bounds.width * 0.52, 24, 16), cloth);
  wrap.scale.set(1.0, 0.95, 1.16);
  wrap.position.set(0, -bounds.height * 0.06, -0.02);
  group.add(wrap);
  const drape = new THREE.Mesh(
    new THREE.CylinderGeometry(bounds.width * 0.52, bounds.width * 0.95, bounds.height * 0.48, 24, 1, true),
    cloth,
  );
  drape.scale.z = 0.62;
  drape.position.set(0, -bounds.height * 0.3, -0.035);
  group.add(drape);
  return group;
}

/**
 * Procedural bone-attached accessories. The objects follow the same head/neck/
 * wrist bones as the Rocketbox animation clips, so expressions, seated pose and
 * reaction gestures keep them attached.
 */
export function CharacterAccessories3D({
  avatar,
  accessories,
}: {
  avatar: RocketboxAvatar;
  accessories: string[];
}) {
  useEffect(() => {
    if (!avatar || accessories.length === 0) return;
    const bounds = headBounds(avatar);
    if (!bounds) return;
    const added: Array<{ bone: THREE.Object3D; object: THREE.Object3D }> = [];
    const hasBone = (name: string) => Boolean(avatar.getBone(name));
    const add = (boneName: string, object: THREE.Object3D, position: THREE.Vector3, quat?: THREE.Quaternion) => {
      const bone = avatar.getBone(boneName);
      if (!bone) return;
      attachAtModelPoint(avatar, boneName, object, position, quat);
      added.push({ bone, object });
    };
    const eyeY = bounds.min.y + bounds.height * 0.61;
    const faceZ = bounds.max.z + 0.008;
    const headTop = bounds.max.y;

    for (const id of accessories) {
      if (id === "glasses") add("Bip01 Head", makeGlasses(bounds), new THREE.Vector3(0, eyeY, faceZ));
      else if (id === "earrings") {
        add("Bip01 Head", makeEarrings(bounds), new THREE.Vector3(0, bounds.min.y + bounds.height * 0.4, bounds.center.z + bounds.depth * 0.08));
      } else if (id === "necklace") {
        add("Bip01 Neck", makeNecklace(), new THREE.Vector3(0, bounds.min.y - 0.08, bounds.center.z + 0.03));
      } else if (id === "bracelet" || id === "watch") {
        const item = makeWristItem(avatar, id);
        if (item) add("Bip01 L Hand", item.group, item.position, item.quaternion);
      } else if (id === "hairclip") {
        add(
          "Bip01 Head",
          makeHairClip(),
          new THREE.Vector3(bounds.width * 0.28, headTop - bounds.height * 0.17, bounds.center.z + bounds.depth * 0.38),
        );
      } else if (id === "headband") {
        add("Bip01 Head", makeHeadband(bounds), new THREE.Vector3(0, bounds.center.y + bounds.height * 0.12, bounds.center.z));
      } else if (id === "cap") {
        add("Bip01 Head", makeCap(bounds), new THREE.Vector3(0, headTop - bounds.height * 0.17, bounds.center.z));
      } else if (id === "songkok") {
        add("Bip01 Head", makeSongkok(bounds), new THREE.Vector3(0, headTop - bounds.height * 0.02, bounds.center.z));
      } else if (id === "kain") {
        add("Bip01 Head", makeKain(bounds), new THREE.Vector3(0, headTop - bounds.height * 0.02, bounds.center.z));
      }
    }
    void hasBone;

    return () => {
      for (const { bone, object } of added) {
        bone.remove(object);
        object.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry?.dispose();
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const material of materials) material?.dispose();
        });
      }
    };
  }, [avatar, accessories.join("|")]);

  return null;
}
