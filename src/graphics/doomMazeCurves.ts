import * as THREE from 'three';

/**
 * Generates the 2D cross-section profile of a flat-floor arched barrel-vault tunnel.
 * Starts at the right floor edge (+halfW, 0), climbs the straight dado to `springY`,
 * sweeps a 180° semicircular arch across the top to (-halfW, springY), and drops to (-halfW, 0).
 */
function buildArchProfile(
  halfW: number,
  height: number,
  archSegments: number,
  inset = 0,
): { x: number; y: number; nx: number; ny: number; v: number }[] {
  const r = Math.max(0.5, halfW - inset);
  const springY = Math.max(0.2, height - halfW);
  const pts: { x: number; y: number; nx: number; ny: number; v: number }[] = [];

  const arcLen = Math.PI * r;
  const totalPerimeter = springY * 2 + arcLen;
  let dist = 0;

  // Right dado bottom -> spring line
  pts.push({ x: r, y: 0, nx: -1, ny: 0, v: 0 });
  dist += springY;
  pts.push({ x: r, y: springY, nx: -1, ny: 0, v: dist / totalPerimeter });

  // Semicircular arch from angle 0 (right) over top (pi/2) to pi (left)
  for (let i = 1; i < archSegments; i++) {
    const a = (i / archSegments) * Math.PI;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    dist = springY + a * r;
    pts.push({
      x: cos * r,
      y: springY + sin * r,
      nx: -cos,
      ny: -sin,
      v: dist / totalPerimeter,
    });
  }

  // Left dado spring line -> floor
  dist = springY + arcLen;
  pts.push({ x: -r, y: springY, nx: 1, ny: 0, v: dist / totalPerimeter });
  pts.push({ x: -r, y: 0, nx: 1, ny: 0, v: 1 });

  return pts;
}

/**
 * Flat-floor barrel-vault tunnel shell spanning `z ∈ [-cellSize/2, +cellSize/2]`,
 * with inward-facing normals and seamless tiling UVs for wall textures.
 */
export function createTunnelVaultGeometry(
  cellSize: number,
  height: number,
  archSegments = 18,
): THREE.BufferGeometry {
  const halfW = cellSize * 0.5;
  const halfL = cellSize * 0.5;
  const profile = buildArchProfile(halfW, height, archSegments, 0);
  const pCount = profile.length;

  const positions = new Float32Array(pCount * 2 * 3);
  const normals = new Float32Array(pCount * 2 * 3);
  const uvs = new Float32Array(pCount * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < pCount; i++) {
    const p = profile[i];
    const vCoord = p.v * 2.0;

    // Back ring (z = -halfL)
    const i0 = i * 2;
    positions[i0 * 3] = p.x;
    positions[i0 * 3 + 1] = p.y;
    positions[i0 * 3 + 2] = -halfL;
    normals[i0 * 3] = p.nx;
    normals[i0 * 3 + 1] = p.ny;
    normals[i0 * 3 + 2] = 0;
    uvs[i0 * 2] = 0;
    uvs[i0 * 2 + 1] = vCoord;

    // Front ring (z = +halfL)
    const i1 = i0 + 1;
    positions[i1 * 3] = p.x;
    positions[i1 * 3 + 1] = p.y;
    positions[i1 * 3 + 2] = halfL;
    normals[i1 * 3] = p.nx;
    normals[i1 * 3 + 1] = p.ny;
    normals[i1 * 3 + 2] = 0;
    uvs[i1 * 2] = 1;
    uvs[i1 * 2 + 1] = vCoord;

    if (i < pCount - 1) {
      const n0 = (i + 1) * 2;
      const n1 = n0 + 1;
      // Inward-facing winding (T_z x T_profile points inward)
      indices.push(i0, i1, n1, i0, n1, n0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Curved structural arch rib that hugs the inner profile of a tunnel vault.
 * Centered at `z = 0` with depth `ribDepth`.
 */
export function createTunnelRibGeometry(
  cellSize: number,
  height: number,
  archSegments = 18,
  ribDepth = 0.28,
  ribInset = 0.18,
): THREE.BufferGeometry {
  const halfW = cellSize * 0.5;
  const halfD = ribDepth * 0.5;
  const outer = buildArchProfile(halfW, height, archSegments, 0);
  const inner = buildArchProfile(halfW, height, archSegments, ribInset);
  const pCount = inner.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    v0: number, v1: number,
  ) => {
    const base = positions.length / 3;
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    uvs.push(0, v0, 1, v0, 1, v1, 0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (let i = 0; i < pCount - 1; i++) {
    const inA = inner[i];
    const inB = inner[i + 1];
    const outA = outer[i];
    const outB = outer[i + 1];

    // Inner face (facing into tunnel center)
    pushQuad(
      inA.x, inA.y, -halfD,
      inA.x, inA.y, halfD,
      inB.x, inB.y, halfD,
      inB.x, inB.y, -halfD,
      inA.v, inB.v,
    );

    // Front side cheek (facing +Z)
    pushQuad(
      outA.x, outA.y, halfD,
      outB.x, outB.y, halfD,
      inB.x, inB.y, halfD,
      inA.x, inA.y, halfD,
      inA.v, inB.v,
    );

    // Back side cheek (facing -Z)
    pushQuad(
      outB.x, outB.y, -halfD,
      outA.x, outA.y, -halfD,
      inA.x, inA.y, -halfD,
      inB.x, inB.y, -halfD,
      inA.v, inB.v,
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Solid arched bulkhead portal cap sealing the upper spandrel corners where a curved tunnel
 * meets a flat-ceiling corridor, doorway, or tall room. Centered at `z = 0`.
 */
export function createTunnelPortalCapGeometry(
  cellSize: number,
  height: number,
  archSegments = 18,
  thickness = 0.28,
): THREE.BufferGeometry {
  const halfW = cellSize * 0.5;
  const springY = Math.max(0.2, height - halfW);
  const topY = height + 0.08;
  const r = halfW;

  const shape = new THREE.Shape();
  shape.moveTo(-halfW, springY);
  shape.lineTo(-halfW, topY);
  shape.lineTo(halfW, topY);
  shape.lineTo(halfW, springY);

  // Follow the semicircular arch clockwise back from (+halfW, springY) to (-halfW, springY)
  for (let i = 1; i <= archSegments; i++) {
    const a = (i / archSegments) * Math.PI;
    shape.lineTo(Math.cos(a) * r, springY + Math.sin(a) * r);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: archSegments,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Smooth 90° concave quarter-cylinder corner fillet (unit height y ∈ [0, 1]) that rounds off
 * sharp interior wall-to-wall junctions. Placed at the exact corner vertex and scaled in Y.
 */
export function createCornerFilletGeometry(
  radius: number,
  segments = 10,
): THREE.BufferGeometry {
  const inset = 0.015;
  const r = radius;
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const normals = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = Math.PI + t * (Math.PI * 0.5); // pi -> 1.5*pi
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const x = r + r * cos + inset;
    const z = r + r * sin + inset;
    const nx = -cos;
    const nz = -sin;

    const bIdx = i * 2;
    positions[bIdx * 3] = x;
    positions[bIdx * 3 + 1] = 0;
    positions[bIdx * 3 + 2] = z;
    normals[bIdx * 3] = nx;
    normals[bIdx * 3 + 1] = 0;
    normals[bIdx * 3 + 2] = nz;
    uvs[bIdx * 2] = t * 0.35;
    uvs[bIdx * 2 + 1] = 0;

    const tIdx = bIdx + 1;
    positions[tIdx * 3] = x;
    positions[tIdx * 3 + 1] = 1;
    positions[tIdx * 3 + 2] = z;
    normals[tIdx * 3] = nx;
    normals[tIdx * 3 + 1] = 0;
    normals[tIdx * 3 + 2] = nz;
    uvs[tIdx * 2] = t * 0.35;
    uvs[tIdx * 2 + 1] = 1;

    if (i < segments) {
      const nb = (i + 1) * 2;
      const nt = nb + 1;
      // Inward-facing winding (T_theta x T_y points into room)
      indices.push(bIdx, nb, nt, bIdx, nt, tIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Concave quarter-cylinder ceiling cove molding spanning `x ∈ [-cellSize/2, +cellSize/2]`
 * at the wall-to-ceiling edge (y = 0 at ceiling, z = 0 at wall, curving into +Z / -Y).
 */
export function createCeilingCoveGeometry(
  cellSize: number,
  radius = 0.85,
  segments = 8,
): THREE.BufferGeometry {
  const halfW = cellSize * 0.5;
  const inset = 0.015;
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const normals = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const phi = Math.PI * 0.5 + t * (Math.PI * 0.5); // pi/2 -> pi
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const y = -radius + radius * sin - inset;
    const z = radius + radius * cos + inset;
    const ny = -sin;
    const nz = -cos;

    const lIdx = i * 2;
    positions[lIdx * 3] = -halfW;
    positions[lIdx * 3 + 1] = y;
    positions[lIdx * 3 + 2] = z;
    normals[lIdx * 3] = 0;
    normals[lIdx * 3 + 1] = ny;
    normals[lIdx * 3 + 2] = nz;
    uvs[lIdx * 2] = 0;
    uvs[lIdx * 2 + 1] = t * 0.28;

    const rIdx = lIdx + 1;
    positions[rIdx * 3] = halfW;
    positions[rIdx * 3 + 1] = y;
    positions[rIdx * 3 + 2] = z;
    normals[rIdx * 3] = 0;
    normals[rIdx * 3 + 1] = ny;
    normals[rIdx * 3 + 2] = nz;
    uvs[rIdx * 2] = 1;
    uvs[rIdx * 2 + 1] = t * 0.28;

    if (i < segments) {
      const nl = (i + 1) * 2;
      const nr = nl + 1;
      // Inward-facing winding (T_phi x T_x points into room +Z, -Y)
      indices.push(lIdx, nl, nr, lIdx, nr, rIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function appendQuad(
  positions: number[],
  normals: number[],
  uvs: number[],
  indices: number[],
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  nx: number,
  ny: number,
  nz: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
): void {
  const base = positions.length / 3;
  positions.push(
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2],
  );
  for (let i = 0; i < 4; i++) {
    normals.push(nx, ny, nz);
  }
  uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function finalizeGeometry(
  positions: number[],
  normals: number[],
  uvs: number[],
  indices: number[],
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Full-cell solid staircase rising along -Z:
 * bottom entry at (z = +cellSize/2, y = 0), top exit at (z = -cellSize/2, y = rise).
 * Includes risers, treads, solid side skirts down to y = 0, and rear closure at z = -cellSize/2.
 */
export function createStairFlightGeometry(
  cellSize: number,
  rise: number,
  steps = 8,
): THREE.BufferGeometry {
  const halfW = cellSize * 0.5;
  const stepDepth = cellSize / steps;
  const stepHeight = rise / steps;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < steps; i++) {
    const zFront = halfW - i * stepDepth;
    const zBack = halfW - (i + 1) * stepDepth;
    const yBot = i * stepHeight;
    const yTop = (i + 1) * stepHeight;
    const vStep0 = i / steps;
    const vStep1 = (i + 1) / steps;

    // Riser (+Z)
    appendQuad(
      positions, normals, uvs, indices,
      [-halfW, yBot, zFront],
      [halfW, yBot, zFront],
      [halfW, yTop, zFront],
      [-halfW, yTop, zFront],
      0, 0, 1,
      0, 0, 1, stepHeight / cellSize,
    );

    // Tread (+Y)
    appendQuad(
      positions, normals, uvs, indices,
      [-halfW, yTop, zFront],
      [halfW, yTop, zFront],
      [halfW, yTop, zBack],
      [-halfW, yTop, zBack],
      0, 1, 0,
      0, vStep0, 1, vStep1,
    );

    // Left solid skirt (-X)
    appendQuad(
      positions, normals, uvs, indices,
      [-halfW, 0, zBack],
      [-halfW, 0, zFront],
      [-halfW, yTop, zFront],
      [-halfW, yTop, zBack],
      -1, 0, 0,
      vStep0, 0, vStep1, yTop / cellSize,
    );

    // Right solid skirt (+X)
    appendQuad(
      positions, normals, uvs, indices,
      [halfW, 0, zFront],
      [halfW, 0, zBack],
      [halfW, yTop, zBack],
      [halfW, yTop, zFront],
      1, 0, 0,
      vStep0, 0, vStep1, yTop / cellSize,
    );
  }

  // Rear solid closure (-Z)
  appendQuad(
    positions, normals, uvs, indices,
    [halfW, 0, -halfW],
    [-halfW, 0, -halfW],
    [-halfW, rise, -halfW],
    [halfW, rise, -halfW],
    0, 0, -1,
    0, 0, 1, rise / cellSize,
  );

  return finalizeGeometry(positions, normals, uvs, indices);
}

/**
 * Luminous accent strips tracing the leading lip of each step in a stair flight.
 */
export function createStairNoseGeometry(
  cellSize: number,
  rise: number,
  steps = 8,
): THREE.BufferGeometry {
  const halfW = cellSize * 0.5 - 0.48;
  const stepDepth = cellSize / steps;
  const stepHeight = rise / steps;
  const eps = 0.016;
  const stripDepth = 0.1;
  const lipDrop = 0.055;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < steps; i++) {
    const zFront = cellSize * 0.5 - i * stepDepth;
    const yTop = (i + 1) * stepHeight;

    // Top glowing strip (+Y)
    appendQuad(
      positions, normals, uvs, indices,
      [-halfW, yTop + eps, zFront + eps],
      [halfW, yTop + eps, zFront + eps],
      [halfW, yTop + eps, zFront - stripDepth],
      [-halfW, yTop + eps, zFront - stripDepth],
      0, 1, 0,
      0, 0, 1, 1,
    );

    // Front glowing lip (+Z)
    appendQuad(
      positions, normals, uvs, indices,
      [-halfW, yTop - lipDrop, zFront + eps],
      [halfW, yTop - lipDrop, zFront + eps],
      [halfW, yTop + eps, zFront + eps],
      [-halfW, yTop + eps, zFront + eps],
      0, 0, 1,
      0, 0, 1, 1,
    );
  }

  return finalizeGeometry(positions, normals, uvs, indices);
}

/**
 * Sloped indoor ceiling matching a stair flight rising along -Z:
 * height = corridorHeight at z = +cellSize/2, corridorHeight + rise at z = -cellSize/2.
 */
export function createStairCeilingGeometry(
  cellSize: number,
  rise: number,
  corridorHeight: number,
): THREE.BufferGeometry {
  const halfW = cellSize * 0.5;
  const len = Math.hypot(cellSize, rise);
  const ny = -cellSize / len;
  const nz = -rise / len;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  appendQuad(
    positions, normals, uvs, indices,
    [-halfW, corridorHeight, halfW],
    [-halfW, corridorHeight + rise, -halfW],
    [halfW, corridorHeight + rise, -halfW],
    [halfW, corridorHeight, halfW],
    0, ny, nz,
    0, 0, 1, len / cellSize,
  );

  return finalizeGeometry(positions, normals, uvs, indices);
}

/**
 * Pair of low sloped stone/metal balustrade walls flanking an outdoor staircase,
 * keeping the sky and elevated upper level ahead clearly visible.
 */
export function createStairParapetGeometry(
  cellSize: number,
  rise: number,
  railHeight = 1.35,
  thickness = 0.42,
): THREE.BufferGeometry {
  const halfW = cellSize * 0.5;
  const outerPad = 0.02;
  const zInset = 0.015;
  const zFront = halfW - zInset;
  const zBack = -halfW + zInset;
  const spanZ = zFront - zBack;
  const slopeLen = Math.hypot(spanZ, rise);
  const topNy = spanZ / slopeLen;
  const topNz = rise / slopeLen;
  const topFront = railHeight;
  const topBack = rise + railHeight;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const sides: Array<[number, number]> = [
    [-halfW - outerPad, -halfW + thickness],
    [halfW - thickness, halfW + outerPad],
  ];

  for (const [xMin, xMax] of sides) {
    // Sloped top cap (+Y, +Z)
    appendQuad(
      positions, normals, uvs, indices,
      [xMin, topFront, zFront],
      [xMax, topFront, zFront],
      [xMax, topBack, zBack],
      [xMin, topBack, zBack],
      0, topNy, topNz,
      0, 0, thickness / cellSize, slopeLen / cellSize,
    );

    // Right face of parapet (+X)
    appendQuad(
      positions, normals, uvs, indices,
      [xMax, 0, zFront],
      [xMax, 0, zBack],
      [xMax, topBack, zBack],
      [xMax, topFront, zFront],
      1, 0, 0,
      0, 0, 1, topBack / cellSize,
    );

    // Left face of parapet (-X)
    appendQuad(
      positions, normals, uvs, indices,
      [xMin, 0, zBack],
      [xMin, 0, zFront],
      [xMin, topFront, zFront],
      [xMin, topBack, zBack],
      -1, 0, 0,
      0, 0, 1, topBack / cellSize,
    );

    // Front vertical end (+Z)
    appendQuad(
      positions, normals, uvs, indices,
      [xMin, 0, zFront],
      [xMax, 0, zFront],
      [xMax, topFront, zFront],
      [xMin, topFront, zFront],
      0, 0, 1,
      0, 0, thickness / cellSize, topFront / cellSize,
    );

    // Rear vertical end (-Z)
    appendQuad(
      positions, normals, uvs, indices,
      [xMax, 0, zBack],
      [xMin, 0, zBack],
      [xMin, topBack, zBack],
      [xMax, topBack, zBack],
      0, 0, -1,
      0, 0, thickness / cellSize, topBack / cellSize,
    );
  }

  return finalizeGeometry(positions, normals, uvs, indices);
}

/**
 * Solid 3D thick wall slab (`x ∈ [-0.5, 0.5]`, `y ∈ [-0.5, 0.5]`, `z ∈ [-1, 0]`).
 * The front face sits flush at `z = 0` so scaling Z extrudes thickness outward into `-Z`
 * without narrowing interior walkable space. Front and back use full wall UVs while
 * side returns, top coping, and bottom soffit sample the non-emissive trim band.
 */
export function createWallBlockGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Trim band at top of procedural wall textures (canvas y ∈ [4..34] -> UV v ∈ [0.934..0.992], zero emissive)
  const trimV0 = 0.936;
  const trimV1 = 0.992;

  // Front face (+Z, flush at z = 0)
  appendQuad(
    positions, normals, uvs, indices,
    [-0.5, -0.5, 0],
    [0.5, -0.5, 0],
    [0.5, 0.5, 0],
    [-0.5, 0.5, 0],
    0, 0, 1,
    0, 0, 1, 1,
  );

  // Back face (-Z, at z = -1)
  appendQuad(
    positions, normals, uvs, indices,
    [0.5, -0.5, -1],
    [-0.5, -0.5, -1],
    [-0.5, 0.5, -1],
    [0.5, 0.5, -1],
    0, 0, -1,
    0, 0, 1, 1,
  );

  // Right end cap (+X, x = 0.5)
  appendQuad(
    positions, normals, uvs, indices,
    [0.5, -0.5, 0],
    [0.5, -0.5, -1],
    [0.5, 0.5, -1],
    [0.5, 0.5, 0],
    1, 0, 0,
    0.04, trimV0, 0.18, trimV1,
  );

  // Left end cap (-X, x = -0.5)
  appendQuad(
    positions, normals, uvs, indices,
    [-0.5, -0.5, -1],
    [-0.5, -0.5, 0],
    [-0.5, 0.5, 0],
    [-0.5, 0.5, -1],
    -1, 0, 0,
    0.04, trimV0, 0.18, trimV1,
  );

  // Top coping cap (+Y, y = 0.5)
  appendQuad(
    positions, normals, uvs, indices,
    [-0.5, 0.5, 0],
    [0.5, 0.5, 0],
    [0.5, 0.5, -1],
    [-0.5, 0.5, -1],
    0, 1, 0,
    0.04, trimV0, 0.96, trimV1,
  );

  // Bottom soffit cap (-Y, y = -0.5)
  appendQuad(
    positions, normals, uvs, indices,
    [-0.5, -0.5, -1],
    [0.5, -0.5, -1],
    [0.5, -0.5, 0],
    [-0.5, -0.5, 0],
    0, -1, 0,
    0.04, trimV0, 0.96, trimV1,
  );

  return finalizeGeometry(positions, normals, uvs, indices);
}

export type MazeTunnelProfile = 'arch' | 'octagonal' | 'gothic' | 'skybridge';

interface ProfilePoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
  v: number;
}

function finalizeProfileArcLengths(
  raw: { x: number; y: number; nx: number; ny: number }[],
): ProfilePoint[] {
  let total = 0;
  const dists: number[] = [0];
  for (let i = 1; i < raw.length; i++) {
    total += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
    dists.push(total);
  }
  const inv = total > 1e-5 ? 1 / total : 1;
  return raw.map((p, i) => ({ ...p, v: dists[i] * inv }));
}

/**
 * Generates an ordered 2D cross-section profile from (+halfW, 0) up and over to (-halfW, 0)
 * for any supported tunnel silhouette. Always returns the exact same point count for any inset
 * so outer/inner rib rings stay 1:1 aligned.
 */
function buildTypedTunnelProfile(
  profile: MazeTunnelProfile,
  halfW: number,
  height: number,
  segments: number,
  inset = 0,
): ProfilePoint[] {
  if (profile === 'arch' || profile === 'skybridge') {
    return buildArchProfile(halfW, height, segments, inset);
  }

  const r = Math.max(0.5, halfW - inset);
  const topY = Math.max(1.2, height - inset);

  if (profile === 'octagonal') {
    const kneeY = Math.max(0.4, height * 0.52);
    const crownHalfW = Math.max(0.4, halfW * 0.44 - inset * 0.45);
    const dxChamfer = r - crownHalfW;
    const dyChamfer = Math.max(0.2, topY - kneeY);
    const cLen = Math.hypot(dxChamfer, dyChamfer) || 1;
    // Inward normal for right chamfer going from (r, kneeY) -> (crownHalfW, topY)
    const rNx = -dyChamfer / cLen;
    const rNy = -dxChamfer / cLen;

    const raw: { x: number; y: number; nx: number; ny: number }[] = [
      // Right vertical wall
      { x: r, y: 0, nx: -1, ny: 0 },
      { x: r, y: kneeY, nx: -1, ny: 0 },
      // Right 45° chamfer (duplicated corner for crisp flat facet shading)
      { x: r, y: kneeY, nx: rNx, ny: rNy },
      { x: crownHalfW, y: topY, nx: rNx, ny: rNy },
      // Flat armored crown
      { x: crownHalfW, y: topY, nx: 0, ny: -1 },
      { x: -crownHalfW, y: topY, nx: 0, ny: -1 },
      // Left 45° chamfer
      { x: -crownHalfW, y: topY, nx: -rNx, ny: rNy },
      { x: -r, y: kneeY, nx: -rNx, ny: rNy },
      // Left vertical wall
      { x: -r, y: kneeY, nx: 1, ny: 0 },
      { x: -r, y: 0, nx: 1, ny: 0 },
    ];
    return finalizeProfileArcLengths(raw);
  }

  // Pointed Gothic / Ogival Arch: two circular arcs meeting at a sharp central apex
  const halfSegs = Math.max(5, Math.round(segments * 0.5));
  const springY = Math.max(0.3, height * 0.2);
  const baseArcH = Math.max(halfW * 1.15, height - springY);
  const cx = (halfW * halfW - baseArcH * baseArcH) / (2 * halfW);
  const baseR = halfW - cx;
  const effR = Math.max(Math.abs(cx) + 0.15, baseR - inset);
  const apexCos = THREE.MathUtils.clamp(-cx / effR, -0.95, 0.95);
  const maxAngle = Math.acos(apexCos);

  const raw: { x: number; y: number; nx: number; ny: number }[] = [];
  // Right dado
  raw.push({ x: r, y: 0, nx: -1, ny: 0 });
  raw.push({ x: r, y: springY, nx: -1, ny: 0 });

  // Right ogival arc ascending to apex
  for (let i = 1; i <= halfSegs; i++) {
    const a = (i / halfSegs) * maxAngle;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const x = i === halfSegs ? 0 : cx + effR * cos;
    const y = springY + effR * sin;
    raw.push({ x, y, nx: -cos, ny: -sin });
  }

  // Left ogival arc descending from apex (symmetric across X = 0)
  for (let i = halfSegs - 1; i >= 1; i--) {
    const a = (i / halfSegs) * maxAngle;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const x = -(cx + effR * cos);
    const y = springY + effR * sin;
    raw.push({ x, y, nx: cos, ny: -sin });
  }

  // Left dado
  raw.push({ x: -r, y: springY, nx: 1, ny: 0 });
  raw.push({ x: -r, y: 0, nx: 1, ny: 0 });
  return finalizeProfileArcLengths(raw);
}

/**
 * Profiled flat-floor tunnel shell spanning `z ∈ [-cellSize/2, +cellSize/2]`
 * with inward-facing normals and seamless wall UVs.
 */
export function createProfiledTunnelVaultGeometry(
  profile: MazeTunnelProfile,
  cellSize: number,
  height: number,
  segments = 16,
): THREE.BufferGeometry {
  if (profile === 'arch') {
    return createTunnelVaultGeometry(cellSize, height, segments);
  }
  const halfW = cellSize * 0.5;
  const halfL = cellSize * 0.5;
  const pts = buildTypedTunnelProfile(profile, halfW, height, segments, 0);
  const pCount = pts.length;

  const positions = new Float32Array(pCount * 2 * 3);
  const normals = new Float32Array(pCount * 2 * 3);
  const uvs = new Float32Array(pCount * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < pCount; i++) {
    const p = pts[i];
    const vCoord = p.v * 2.0;

    const i0 = i * 2;
    positions[i0 * 3] = p.x;
    positions[i0 * 3 + 1] = p.y;
    positions[i0 * 3 + 2] = -halfL;
    normals[i0 * 3] = p.nx;
    normals[i0 * 3 + 1] = p.ny;
    normals[i0 * 3 + 2] = 0;
    uvs[i0 * 2] = 0;
    uvs[i0 * 2 + 1] = vCoord;

    const i1 = i0 + 1;
    positions[i1 * 3] = p.x;
    positions[i1 * 3 + 1] = p.y;
    positions[i1 * 3 + 2] = halfL;
    normals[i1 * 3] = p.nx;
    normals[i1 * 3 + 1] = p.ny;
    normals[i1 * 3 + 2] = 0;
    uvs[i1 * 2] = 1;
    uvs[i1 * 2 + 1] = vCoord;

    if (i < pCount - 1) {
      const next = pts[i + 1];
      // Skip degenerate zero-length corner seam pairs (used by octagonal flat facets)
      if (Math.hypot(next.x - p.x, next.y - p.y) > 1e-4) {
        const n0 = (i + 1) * 2;
        const n1 = n0 + 1;
        indices.push(i0, i1, n1, i0, n1, n0);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Structural rib hugging the interior of any profiled tunnel (`arch`, `octagonal`, `gothic`, `skybridge`).
 */
export function createProfiledTunnelRibGeometry(
  profile: MazeTunnelProfile,
  cellSize: number,
  height: number,
  segments = 16,
  ribDepth = 0.3,
  ribInset = 0.2,
): THREE.BufferGeometry {
  if (profile === 'arch' || profile === 'skybridge') {
    return createTunnelRibGeometry(cellSize, height, segments, ribDepth, ribInset);
  }
  const halfW = cellSize * 0.5;
  const halfD = ribDepth * 0.5;
  const outer = buildTypedTunnelProfile(profile, halfW, height, segments, 0);
  const inner = buildTypedTunnelProfile(profile, halfW, height, segments, ribInset);
  const pCount = inner.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    v0: number, v1: number,
  ) => {
    const base = positions.length / 3;
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    uvs.push(0, v0, 1, v0, 1, v1, 0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (let i = 0; i < pCount - 1; i++) {
    const inA = inner[i];
    const inB = inner[i + 1];
    const outA = outer[i];
    const outB = outer[i + 1];
    if (Math.hypot(outB.x - outA.x, outB.y - outA.y) < 1e-4) continue;

    pushQuad(
      inA.x, inA.y, -halfD,
      inA.x, inA.y, halfD,
      inB.x, inB.y, halfD,
      inB.x, inB.y, -halfD,
      inA.v, inB.v,
    );
    pushQuad(
      outA.x, outA.y, halfD,
      outB.x, outB.y, halfD,
      inB.x, inB.y, halfD,
      inA.x, inA.y, halfD,
      inA.v, inB.v,
    );
    pushQuad(
      outB.x, outB.y, -halfD,
      outA.x, outA.y, -halfD,
      inA.x, inA.y, -halfD,
      inB.x, inB.y, -halfD,
      inA.v, inB.v,
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Solid bulkhead portal spandrel cap sealing the upper corners where any shaped tunnel
 * joins a rectangular room or doorway.
 */
export function createProfiledTunnelPortalCapGeometry(
  profile: MazeTunnelProfile,
  cellSize: number,
  height: number,
  segments = 16,
  thickness = 0.3,
): THREE.BufferGeometry {
  if (profile === 'arch' || profile === 'skybridge') {
    return createTunnelPortalCapGeometry(cellSize, height, segments, thickness);
  }
  const halfW = cellSize * 0.5;
  const topY = height + 0.08;
  const pts = buildTypedTunnelProfile(profile, halfW, height, segments, 0);

  // Extract upper arch boundary above y = 0 (skip floor vertices)
  const archPts: { x: number; y: number }[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const prev = archPts[archPts.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-4) {
      archPts.push({ x: p.x, y: p.y });
    }
  }
  const startY = archPts[0]?.y ?? height * 0.5;
  const endY = archPts[archPts.length - 1]?.y ?? startY;

  const shape = new THREE.Shape();
  shape.moveTo(-halfW, endY);
  shape.lineTo(-halfW, topY);
  shape.lineTo(halfW, topY);
  shape.lineTo(halfW, startY);
  for (let i = 0; i < archPts.length; i++) {
    shape.lineTo(archPts[i].x, archPts[i].y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: segments,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Translucent curved glass canopy shell for open-sky skybridge tunnels, starting above
 * the waist-high parapet walls (`parapetY`) and arching overhead across `z ∈ [-cellSize/2, +cellSize/2]`.
 */
export function createSkybridgeCanopyGeometry(
  cellSize: number,
  height: number,
  parapetY = 1.28,
  archSegments = 16,
): THREE.BufferGeometry {
  const halfW = cellSize * 0.5 - 0.08;
  const halfL = cellSize * 0.5;
  const springY = Math.max(parapetY + 0.08, height - halfW);

  const pts: { x: number; y: number; nx: number; ny: number; v: number }[] = [];
  pts.push({ x: halfW, y: parapetY, nx: -1, ny: 0, v: 0 });
  if (springY > parapetY + 0.05) {
    pts.push({ x: halfW, y: springY, nx: -1, ny: 0, v: 0.1 });
  }
  for (let i = 1; i < archSegments; i++) {
    const a = (i / archSegments) * Math.PI;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    pts.push({
      x: cos * halfW,
      y: springY + sin * halfW,
      nx: -cos,
      ny: -sin,
      v: 0.1 + 0.8 * (i / archSegments),
    });
  }
  if (springY > parapetY + 0.05) {
    pts.push({ x: -halfW, y: springY, nx: 1, ny: 0, v: 0.9 });
  }
  pts.push({ x: -halfW, y: parapetY, nx: 1, ny: 0, v: 1 });

  const pCount = pts.length;
  const positions = new Float32Array(pCount * 2 * 3);
  const normals = new Float32Array(pCount * 2 * 3);
  const uvs = new Float32Array(pCount * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < pCount; i++) {
    const p = pts[i];
    const i0 = i * 2;
    positions[i0 * 3] = p.x;
    positions[i0 * 3 + 1] = p.y;
    positions[i0 * 3 + 2] = -halfL;
    normals[i0 * 3] = p.nx;
    normals[i0 * 3 + 1] = p.ny;
    normals[i0 * 3 + 2] = 0;
    uvs[i0 * 2] = 0;
    uvs[i0 * 2 + 1] = p.v;

    const i1 = i0 + 1;
    positions[i1 * 3] = p.x;
    positions[i1 * 3 + 1] = p.y;
    positions[i1 * 3 + 2] = halfL;
    normals[i1 * 3] = p.nx;
    normals[i1 * 3 + 1] = p.ny;
    normals[i1 * 3 + 2] = 0;
    uvs[i1 * 2] = 1;
    uvs[i1 * 2 + 1] = p.v;

    if (i < pCount - 1) {
      const n0 = (i + 1) * 2;
      const n1 = n0 + 1;
      indices.push(i0, i1, n1, i0, n1, n0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

