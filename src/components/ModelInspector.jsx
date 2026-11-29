import { useEffect, useState } from "react";
import { useGLTF } from "@react-three/drei";

const MODEL_URL =
  "https://raw.githubusercontent.com/aymansait/cardiac-model-assets/main/heart.glb";

export default function ModelInspector() {
  const { scene } = useGLTF(MODEL_URL);
  const [meshes, setMeshes] = useState([]);

  useEffect(() => {
    const results = [];

    scene.traverse((object) => {
      if (object.isMesh) {
        results.push({
          name: object.name || "Unnamed mesh",
          vertices: object.geometry.attributes.position?.count || 0,
          material: object.material?.name || "Unnamed material",
        });
      }
    });

    setMeshes(results);
  }, [scene]);

  return (
    <div style={{ color: "white", background: "#202630", padding: 16 }}>
      <h3>HEART MODEL INSPECTION</h3>
      <p>Total meshes: {meshes.length}</p>

      {meshes.map((mesh, index) => (
        <div key={index} style={{ padding: 8, borderBottom: "1px solid #444" }}>
          <strong>{mesh.name}</strong>
          <div>Vertices: {mesh.vertices}</div>
          <div>Material: {mesh.material}</div>
        </div>
      ))}
    </div>
  );
}