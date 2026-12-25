import * as THREE from "three";

const TRANSITION_STEPS = 6;
const FLOOR_CLEARANCE = 0.02;

interface BoundaryEdge {
  startKey: string;
  endKey: string;
  startIndex: number;
  endIndex: number;
  oppositeIndex: number;
  count: number;
}

interface UVGradient {
  uX: number;
  uZ: number;
  vX: number;
  vZ: number;
}

export function createTerrainEdgeTransition(
  groundMesh: THREE.Mesh,
  parent: THREE.Object3D,
  floorY: number,
  width: number,
) {
  const positions = groundMesh.geometry.getAttribute("position");
  if (!positions || positions.count < 3) return null;

  groundMesh.updateWorldMatrix(true, false);
  parent.updateWorldMatrix(true, false);

  const worldVertices = Array.from(
    { length: positions.count },
    (_, index) =>
      new THREE.Vector3()
        .fromBufferAttribute(positions, index)
        .applyMatrix4(groundMesh.matrixWorld),
  );
  const vertexKeys = worldVertices.map((vertex) =>
    [vertex.x, vertex.y, vertex.z]
      .map((value) => Math.round(value * 1000))
      .join(","),
  );
  const vertexByKey = new Map<string, THREE.Vector3>();
  const indexByKey = new Map<string, number>();
  vertexKeys.forEach((key, index) => {
    if (!vertexByKey.has(key)) {
      vertexByKey.set(key, worldVertices[index]);
      indexByKey.set(key, index);
    }
  });

  const geometry = groundMesh.geometry;
  const index = geometry.getIndex();
  const uvAttribute = geometry.getAttribute("uv");
  const indexCount = index?.count ?? positions.count;
  const edges = new Map<string, BoundaryEdge>();
  const first = new THREE.Vector3();
  const second = new THREE.Vector3();
  const third = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();
  const addEdge = (start: number, end: number, opposite: number) => {
    const startKey = vertexKeys[start];
    const endKey = vertexKeys[end];
    if (startKey === endKey) return;
    const key = startKey < endKey
      ? `${startKey}|${endKey}`
      : `${endKey}|${startKey}`;
    const edge = edges.get(key);
    if (edge) {
      edge.count += 1;
    } else {
      edges.set(key, {
        startKey,
        endKey,
        startIndex: start,
        endIndex: end,
        oppositeIndex: opposite,
        count: 1,
      });
    }
  };

  for (let offset = 0; offset + 2 < indexCount; offset += 3) {
    let a = index ? index.getX(offset) : offset;
    let b = index ? index.getX(offset + 1) : offset + 1;
    let c = index ? index.getX(offset + 2) : offset + 2;
    first.copy(worldVertices[a]);
    second.copy(worldVertices[b]);
    third.copy(worldVertices[c]);
    faceNormal.crossVectors(
      second.sub(first),
      third.sub(first),
    );
    if (Math.abs(faceNormal.y) < 1e-8) continue;
    if (faceNormal.y < 0) [b, c] = [c, b];
    addEdge(a, b, c);
    addEdge(b, c, a);
    addEdge(c, a, b);
  }

  const boundaryEdges = [...edges.values()].filter((edge) => edge.count === 1);
  const boundaryEdgeByPair = new Map<string, BoundaryEdge>();
  const uvGradientByEdge = new Map<BoundaryEdge, UVGradient>();
  const outgoingEdges = new Map<string, BoundaryEdge[]>();
  boundaryEdges.forEach((edge) => {
    boundaryEdgeByPair.set(`${edge.startKey}|${edge.endKey}`, edge);
    const outgoing = outgoingEdges.get(edge.startKey) ?? [];
    outgoing.push(edge);
    outgoingEdges.set(edge.startKey, outgoing);

    if (!uvAttribute) return;
    const start = worldVertices[edge.startIndex];
    const end = worldVertices[edge.endIndex];
    const opposite = worldVertices[edge.oppositeIndex];
    const uvStart = new THREE.Vector2(
      uvAttribute.getX(edge.startIndex),
      uvAttribute.getY(edge.startIndex),
    );
    const uvEnd = new THREE.Vector2(
      uvAttribute.getX(edge.endIndex),
      uvAttribute.getY(edge.endIndex),
    );
    const uvOpposite = new THREE.Vector2(
      uvAttribute.getX(edge.oppositeIndex),
      uvAttribute.getY(edge.oppositeIndex),
    );
    const endX = end.x - start.x;
    const endZ = end.z - start.z;
    const oppositeX = opposite.x - start.x;
    const oppositeZ = opposite.z - start.z;
    const determinant = endX * oppositeZ - oppositeX * endZ;
    if (Math.abs(determinant) < 1e-8) return;

    const endU = uvEnd.x - uvStart.x;
    const oppositeU = uvOpposite.x - uvStart.x;
    const endV = uvEnd.y - uvStart.y;
    const oppositeV = uvOpposite.y - uvStart.y;
    uvGradientByEdge.set(edge, {
      uX: (endU * oppositeZ - oppositeU * endZ) / determinant,
      uZ: (endX * oppositeU - oppositeX * endU) / determinant,
      vX: (endV * oppositeZ - oppositeV * endZ) / determinant,
      vZ: (endX * oppositeV - oppositeX * endV) / determinant,
    });
  });

  const loops: string[][] = [];
  const visitedEdges = new Set<BoundaryEdge>();
  boundaryEdges.forEach((firstEdge) => {
    if (visitedEdges.has(firstEdge)) return;
    const loop = [firstEdge.startKey];
    let edge: BoundaryEdge | undefined = firstEdge;
    while (edge && !visitedEdges.has(edge)) {
      visitedEdges.add(edge);
      loop.push(edge.endKey);
      if (edge.endKey === loop[0]) break;
      edge = outgoingEdges
        .get(edge.endKey)
        ?.find((candidate) => !visitedEdges.has(candidate));
    }
    if (loop.length >= 4 && loop[loop.length - 1] === loop[0]) {
      loop.pop();
      loops.push(loop);
    }
  });
  if (loops.length === 0) return null;

  const vertexPositions: number[] = [];
  const vertexUvs: number[] = [];
  const vertexColors: number[] = [];
  const indices: number[] = [];
  const worldPosition = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const incoming = new THREE.Vector3();
  const outgoing = new THREE.Vector3();

  for (const loop of loops) {
    const ringStart = vertexPositions.length / 3;
    const loopLength = loop.length;
    for (let step = 0; step <= TRANSITION_STEPS; step += 1) {
      const t = step / TRANSITION_STEPS;
      const eased = t * t * (3 - 2 * t);
      for (let i = 0; i < loopLength; i += 1) {
        const key = loop[i];
        const nextKey = loop[(i + 1) % loopLength];
        const previous = vertexByKey.get(
          loop[(i + loopLength - 1) % loopLength],
        );
        const current = vertexByKey.get(key);
        const next = vertexByKey.get(loop[(i + 1) % loopLength]);
        if (!previous || !current || !next) continue;

        incoming.subVectors(current, previous);
        outgoing.subVectors(next, current);
        outward.set(
          -incoming.z - outgoing.z,
          0,
          incoming.x + outgoing.x,
        );
        if (outward.lengthSq() < 1e-8) {
          outward.set(-incoming.z, 0, incoming.x);
        }
        outward.normalize();

        const startY = current.y;
        const targetY = floorY + FLOOR_CLEARANCE;
        worldPosition
          .copy(current)
          .addScaledVector(outward, width * t);
        worldPosition.y = startY + (targetY - startY) * eased;
        parent.worldToLocal(worldPosition);
        vertexPositions.push(
          worldPosition.x,
          worldPosition.y,
          worldPosition.z,
        );

        const sourceIndex = indexByKey.get(key) ?? 0;
        if (uvAttribute) {
          const edge = boundaryEdgeByPair.get(`${key}|${nextKey}`);
          const gradient = edge ? uvGradientByEdge.get(edge) : undefined;
          const distance = width * t;
          vertexUvs.push(
            uvAttribute.getX(edge?.startIndex ?? sourceIndex) +
              distance *
                ((gradient?.uX ?? 0) * outward.x +
                  (gradient?.uZ ?? 0) * outward.z),
            uvAttribute.getY(edge?.startIndex ?? sourceIndex) +
              distance *
                ((gradient?.vX ?? 0) * outward.x +
                  (gradient?.vZ ?? 0) * outward.z),
          );
        } else {
          vertexUvs.push(i / loopLength, t);
        }
        const alpha = 1 - eased;
        vertexColors.push(1, 1, 1, alpha);
      }
    }

    for (let step = 0; step < TRANSITION_STEPS; step += 1) {
      const previousRing = ringStart + step * loopLength;
      const nextRing = previousRing + loopLength;
      for (let i = 0; i < loopLength; i += 1) {
        const next = (i + 1) % loopLength;
        const topStart = previousRing + i;
        const topEnd = previousRing + next;
        const outerStart = nextRing + i;
        const outerEnd = nextRing + next;
        indices.push(
          topStart,
          outerEnd,
          topEnd,
          topStart,
          outerStart,
          outerEnd,
        );
      }
    }
  }

  const transitionGeometry = new THREE.BufferGeometry();
  transitionGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertexPositions, 3),
  );
  transitionGeometry.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute(vertexUvs, 2),
  );
  transitionGeometry.setAttribute(
    "color",
    new THREE.Float32BufferAttribute(vertexColors, 4),
  );
  transitionGeometry.setIndex(indices);
  transitionGeometry.computeVertexNormals();

  const sourceMaterial = Array.isArray(groundMesh.material)
    ? groundMesh.material[0]
    : groundMesh.material;
  const transitionMaterial = sourceMaterial instanceof THREE.MeshStandardMaterial
    ? sourceMaterial.clone()
    : new THREE.MeshStandardMaterial();
  transitionMaterial.vertexColors = true;
  transitionMaterial.transparent = true;
  transitionMaterial.depthWrite = false;
  transitionMaterial.side = THREE.DoubleSide;

  const transitionMesh = new THREE.Mesh(
    transitionGeometry,
    transitionMaterial,
  );
  transitionMesh.name = "Town_Walkable_Edge_Transition";
  transitionMesh.renderOrder = 1;
  return transitionMesh;
}
