
import { Suspense, useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import {
  OrbitControls,
  useGLTF,
  Center,
  Bounds,
} from "@react-three/drei";
import { useState } from "react";

const MODEL_URL =
  "https://raw.githubusercontent.com/aymansait/cardiac-model-assets/main/heart.glb";

const ANATOMY = [
  "right-atrium",
  "left-atrium",
  "right-ventricle",
  "left-ventricle",
  "ventricular-wall",
  "ascending-aorta",
  "aortic-arch",
  "pulmonary-trunk",
  "superior-vena-cava",
  "left-coronary",
  "right-coronary",
];

function HeartModel({ selected, onSelect }) {
  const { scene } = useGLTF(MODEL_URL);

  const model = useMemo(() => {
    const clone = scene.clone(true);

    clone.traverse((object) => {
      if (object.isMesh) {
        object.material = object.material.clone();
        object.userData.originalColor =
          object.material.color?.clone();
      }
    });

    return clone;
  }, [scene]);

  const hideVentricularWall =
    selected === "right-ventricle" ||
    selected === "left-ventricle";

  model.traverse((object) => {
    if (!object.isMesh) return;

    if (object.name === "ventricular-wall") {
      object.visible = !hideVentricularWall;
    }

    const isSelected = object.name === selected;

    if (object.material.color) {
      if (isSelected) {
        object.material.color.set("#e6b84a");
      } else if (object.userData.originalColor) {
        object.material.color.copy(
          object.userData.originalColor
        );
      }
    }

    if (object.material.emissive) {
      object.material.emissive.set(
        isSelected ? "#aa771c" : "#000000"
      );
    }
  });

  return (
    <Bounds fit clip observe margin={1.3}>
      <Center>
        <primitive
          object={model}
          onClick={(event) => {
            event.stopPropagation();
            if (event.object.isMesh) {
              onSelect(event.object.name);
            }
          }}
        />
      </Center>
    </Bounds>
  );
}

function Viewer({ selected, onSelect }) {
  return (
    <Canvas camera={{ position: [0, 0, 5], fov: 45 }}>
      <ambientLight intensity={1.5} />
      <directionalLight position={[5, 5, 5]} intensity={2} />
      <directionalLight position={[-5, 2, -3]} intensity={1} />

      <Suspense fallback={null}>
        <HeartModel selected={selected} onSelect={onSelect} />
      </Suspense>

      <OrbitControls enableDamping minDistance={1} maxDistance={12} />
    </Canvas>
  );
}

export default function Heart3D() {
  const [selected, setSelected] = useState("left-atrium");

  return (
    <div style={{
      background: "#101216",
      color: "white",
      minHeight: "100vh",
      padding: "12px",
    }}>
      <h2>CARDIAC ANATOMY</h2>

      <div style={{
        height: "55vh",
        minHeight: "350px",
        borderRadius: "12px",
        overflow: "hidden",
        background: "#171b22",
      }}>
        <Viewer selected={selected} onSelect={setSelected} />
      </div>

      <div style={{ marginTop: "16px" }}>
        <div style={{ color: "#aeb6c2", fontSize: "12px" }}>
          SELECTED STRUCTURE
        </div>
        <h3 style={{ color: "#e6b84a" }}>
          {selected.replaceAll("-", " ").toUpperCase()}
        </h3>
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
        gap: "8px",
        marginTop: "12px",
      }}>
        {ANATOMY.map((name) => (
          <button
            key={name}
            onClick={() => setSelected(name)}
            style={{
              padding: "12px 8px",
              borderRadius: "8px",
              border: selected === name
                ? "1px solid #e6b84a"
                : "1px solid #343b46",
              background: selected === name ? "#38301d" : "#202630",
              color: selected === name ? "#e6b84a" : "white",
              textAlign: "left",
              fontSize: "12px",
            }}
          >
            {name.replaceAll("-", " ").toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  );
}

useGLTF.preload(MODEL_URL);
