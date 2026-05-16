import React, { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Mesh } from 'three';
import { Float, PerspectiveCamera, Edges } from '@react-three/drei';

interface Box3DProps {
  rotation: { x: number; y: number; z: number };
  scale: number;
  isLocked: boolean;
}

function Scene({ rotation, scale, isLocked }: Box3DProps) {
  const meshRef = useRef<Mesh>(null);

  useFrame((state) => {
    if (meshRef.current) {
      meshRef.current.rotation.x += (rotation.x - meshRef.current.rotation.x) * 0.1;
      meshRef.current.rotation.y += (rotation.y - meshRef.current.rotation.y) * 0.1;
      meshRef.current.rotation.z += (rotation.z - meshRef.current.rotation.z) * 0.1;
      
      const targetScale = isLocked ? scale * 1.5 : scale;
      meshRef.current.scale.setScalar(meshRef.current.scale.x + (targetScale - meshRef.current.scale.x) * 0.1);
    }
  });

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0, 5]} />
      <ambientLight intensity={1} />
      
      <Float speed={2} rotationIntensity={0.5} floatIntensity={0.5}>
        <mesh ref={meshRef}>
          <boxGeometry args={[1.5, 1.5, 1.5]} />
          <meshBasicMaterial transparent opacity={0.1} color="#00f2ff" />
          <Edges
            threshold={15}
            color="white"
            scale={1}
          />
        </mesh>
      </Float>
    </>
  );
}

export default function Object3D(props: Box3DProps) {
  return (
    <div className="w-full h-full pointer-events-none">
      <Canvas>
        <Scene {...props} />
      </Canvas>
    </div>
  );
}
