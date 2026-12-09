"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Environment, Float, Text } from "@react-three/drei";

// Deterministic pseudo-random helper so geometry stays pure across renders
function seeded(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Single curved wheat stalk built from TubeGeometry + an instancedMesh grain head.
 */
function WheatStalk({ stalk }) {
  const stalkRef = useRef(null);
  const grainsRef = useRef(null);

  // Curved stem path from tied base up to the grain head
  const { tubeGeo, headPos, headRot } = useMemo(() => {
    const start = new THREE.Vector3(stalk.baseX, -1.35, stalk.baseZ);
    const mid = new THREE.Vector3(
      stalk.baseX + stalk.leanX * 0.42,
      -0.35 + stalk.height * 0.35,
      stalk.baseZ + stalk.leanZ * 0.42
    );
    const end = new THREE.Vector3(
      stalk.baseX + stalk.leanX,
      -1.35 + stalk.height,
      stalk.baseZ + stalk.leanZ
    );
    const curve = new THREE.CatmullRomCurve3([start, mid, end]);
    const geo = new THREE.TubeGeometry(curve, 14, 0.022, 7, false);

    // Orient grain head slightly along the upper stem tangent
    const tangent = curve.getTangent(1).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      tangent
    );
    const euler = new THREE.Euler().setFromQuaternion(quat);

    return { tubeGeo: geo, headPos: end, headRot: euler };
  }, [stalk]);

  useEffect(() => () => tubeGeo.dispose(), [tubeGeo]);

  // Grain kernel transforms & harvest-gold shade variations for instancedMesh
  const grainTransforms = useMemo(() => {
    const rows = 10;
    const perRow = 3;
    const palette = ["#F2B33D", "#FFD26A", "#E69F22", "#FFE29A"];
    const items = [];

    for (let r = 0; r < rows; r += 1) {
      const t = r / (rows - 1);
      const y = t * 0.62;
      const taper = 1 - Math.abs(t - 0.42) * 0.55;
      for (let k = 0; k < perRow; k += 1) {
        const angle = (k / perRow) * Math.PI * 2 + r * 0.65;
        const radius = 0.042 * taper;
        const colorHex = palette[(r + k + stalk.id) % palette.length];
        items.push({
          position: [Math.cos(angle) * radius, y, Math.sin(angle) * radius],
          rotation: [0.32 * Math.sin(angle), angle, -0.32 * Math.cos(angle)],
          scale: [0.78 * taper, 1.45 * taper, 0.78 * taper],
          color: colorHex,
        });
      }
    }
    return items;
  }, [stalk.id]);

  // Populate instancedMesh matrices and harvest-gold colors once
  useEffect(() => {
    const mesh = grainsRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    grainTransforms.forEach((item, idx) => {
      dummy.position.set(...item.position);
      dummy.rotation.set(...item.rotation);
      dummy.scale.set(...item.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      mesh.setColorAt(idx, color.set(item.color));
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [grainTransforms]);

  // Gentle breeze sway per stalk
  useFrame((state) => {
    if (!stalkRef.current) return;
    const t = state.clock.elapsedTime;
    stalkRef.current.rotation.z = Math.sin(t * 1.35 + stalk.phase) * 0.042;
    stalkRef.current.rotation.x = Math.cos(t * 1.1 + stalk.phase) * 0.028;
  });

  return (
    <group ref={stalkRef}>
      {/* Curved green-to-gold stem */}
      <mesh geometry={tubeGeo}>
        <meshStandardMaterial
          color={stalk.stemColor}
          roughness={0.5}
          metalness={0.12}
        />
      </mesh>

      {/* Golden grain head built from stretched spheres in an instancedMesh */}
      <group position={headPos} rotation={headRot}>
        <instancedMesh
          ref={grainsRef}
          args={[undefined, undefined, grainTransforms.length]}
        >
          <sphereGeometry args={[0.045, 10, 8]} />
          <meshStandardMaterial
            color="#FFFFFF"
            roughness={0.32}
            metalness={0.35}
            emissive="#F2B33D"
            emissiveIntensity={0.12}
          />
        </instancedMesh>
      </group>
    </group>
  );
}

/**
 * Bundle of 8 varied wheat stalks tied near the base with a soft-clay/gold band.
 */
function WheatBundle() {
  const stalks = useMemo(() => {
    const count = 8;
    const stemColors = ["#3FA34D", "#4FB25D", "#78DC7E", "#A6B846", "#C9A83A"];
    return Array.from({ length: count }, (_, idx) => {
      const angle = (idx / count) * Math.PI * 2 + 0.2;
      const spread = 0.08 + seeded(idx + 1) * 0.07;
      const fanOut = 0.28 + seeded(idx + 20) * 0.24;
      return {
        id: idx,
        baseX: Math.cos(angle) * spread * 0.6,
        baseZ: Math.sin(angle) * spread * 0.6,
        leanX: Math.cos(angle) * fanOut,
        leanZ: Math.sin(angle) * fanOut,
        height: 2.05 + seeded(idx + 40) * 0.55,
        stemColor: stemColors[idx % stemColors.length],
        phase: idx * 0.85,
      };
    });
  }, []);

  return (
    <group position={[-0.45, -0.1, 0]}>
      {stalks.map((stalk) => (
        <WheatStalk key={stalk.id} stalk={stalk} />
      ))}

      {/* Harvest tie band around the lower bundle */}
      <mesh position={[0, -0.78, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.145, 0.032, 10, 28]} />
        <meshStandardMaterial color="#D98A6C" roughness={0.45} metalness={0.15} />
      </mesh>
    </group>
  );
}

/**
 * Metallic harvest-gold ₹ coin floating and spinning beside the wheat bundle.
 */
function RupeeCoin() {
  const spinRef = useRef(null);

  useFrame((_, delta) => {
    if (spinRef.current) {
      spinRef.current.rotation.y += delta * 0.72;
    }
  });

  return (
    <group position={[1.15, 0.22, 0.25]}>
      <Float speed={2.1} rotationIntensity={0.18} floatIntensity={0.65}>
        <group ref={spinRef}>
          {/* Thick coin disc */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.54, 0.54, 0.11, 36]} />
            <meshStandardMaterial
              color="#F2B33D"
              metalness={0.86}
              roughness={0.18}
              emissive="#F2B33D"
              emissiveIntensity={0.14}
            />
          </mesh>

          {/* Raised coin rim */}
          <mesh>
            <torusGeometry args={[0.52, 0.032, 12, 40]} />
            <meshStandardMaterial
              color="#FFD97D"
              metalness={0.9}
              roughness={0.14}
            />
          </mesh>

          {/* Front & Back ₹ symbol via drei Text */}
          <Suspense fallback={null}>
            <Text
              position={[0, 0, 0.064]}
              fontSize={0.56}
              color="#281900"
              anchorX="center"
              anchorY="middle"
            >
              ₹
            </Text>
            <Text
              position={[0, 0, -0.064]}
              rotation={[0, Math.PI, 0]}
              fontSize={0.56}
              color="#281900"
              anchorX="center"
              anchorY="middle"
            >
              ₹
            </Text>
          </Suspense>
        </group>
      </Float>
    </group>
  );
}

/**
 * 26 small golden grain particles drifting slowly around the scene.
 */
function FloatingGrainParticles() {
  const meshRef = useRef(null);

  const particles = useMemo(() => {
    const count = 26;
    return Array.from({ length: count }, (_, idx) => ({
      x: (seeded(idx + 100) - 0.5) * 4.4,
      y: (seeded(idx + 200) - 0.45) * 2.8,
      z: (seeded(idx + 300) - 0.5) * 2.2,
      speed: 0.35 + seeded(idx + 400) * 0.45,
      phase: seeded(idx + 500) * Math.PI * 2,
      scale: 0.75 + seeded(idx + 600) * 0.65,
    }));
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = state.clock.elapsedTime;

    particles.forEach((p, idx) => {
      const yOffset = Math.sin(t * p.speed + p.phase) * 0.25;
      const xOffset = Math.cos(t * p.speed * 0.7 + p.phase) * 0.14;
      dummy.position.set(p.x + xOffset, p.y + yOffset, p.z);
      dummy.rotation.set(t * 0.4 + p.phase, t * 0.5, 0.3);
      dummy.scale.set(0.032 * p.scale, 0.052 * p.scale, 0.032 * p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });

    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, particles.length]}>
      <sphereGeometry args={[1, 8, 6]} />
      <meshStandardMaterial
        color="#FFD66E"
        emissive="#F2B33D"
        emissiveIntensity={0.55}
        roughness={0.25}
        metalness={0.45}
      />
    </instancedMesh>
  );
}

/**
 * Root parallax group following the mouse pointer smoothly.
 */
function FarmingHeroGroup() {
  const rootRef = useRef(null);

  useFrame((state) => {
    if (!rootRef.current) return;
    const targetX = -state.pointer.y * 0.16;
    const targetY = state.pointer.x * 0.26;
    rootRef.current.rotation.x += (targetX - rootRef.current.rotation.x) * 0.06;
    rootRef.current.rotation.y += (targetY - rootRef.current.rotation.y) * 0.06;
  });

  return (
    <group ref={rootRef}>
      <WheatBundle />
      <RupeeCoin />
      <FloatingGrainParticles />
    </group>
  );
}

export default function HeroGlobeScene({ isInView = true }) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={isInView ? "always" : "never"}
      camera={{ position: [0.15, 0.25, 4.9], fov: 42 }}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      className="w-full h-full"
    >
      {/* Bright warm key light, soft fill light, and Environment for shiny gold */}
      <ambientLight intensity={0.8} color="#FFF8E8" />
      <hemisphereLight args={["#FFF7E0", "#3FA34D", 0.95]} />
      <directionalLight position={[4, 6, 4]} intensity={2.6} color="#FFF1CC" />
      <pointLight position={[-3, 2, 3]} intensity={1.6} color="#F2B33D" />
      <pointLight position={[2, -1, 3]} intensity={1.2} color="#FFEED9" />

      <Suspense fallback={null}>
        <Environment preset="sunset" />
      </Suspense>

      <FarmingHeroGroup />

      <ContactShadows
        position={[0, -1.5, 0]}
        opacity={0.45}
        scale={6.5}
        blur={2.2}
        far={3.5}
        color="#081A10"
      />
    </Canvas>
  );
}
