import { Curve, Mesh, TubeGeometry, Vector3 } from 'three';

const frequency = Math.PI / 50;
const amplitude = .35;
const phaseAt = meters => (meters % 100 || 0) * frequency;

export function ropeHeightAt(courseMeters) {
  return amplitude * (1 - Math.cos(phaseAt(courseMeters)));
}

class RopeCurve extends Curve {
  constructor(startMeters, length) {
    super();
    this.startMeters = startMeters;
    this.length = length;
  }

  getPoint(t, target = new Vector3()) {
    const offset = t * this.length;
    return target.set(0, ropeHeightAt(this.startMeters + offset), -offset);
  }

  getPointAt(t, target) { return this.getPoint(t, target); }

  getTangentAt(t, target = new Vector3()) {
    const slope = amplitude * frequency * Math.sin(phaseAt(this.startMeters + t * this.length));
    return target.set(0, slope, -1).normalize();
  }

  computeFrenetFrames(segments) {
    const tangents = [], normals = [], binormals = [];
    for (let i = 0; i <= segments; i++) {
      const tangent = this.getTangentAt(i / segments);
      const normal = new Vector3(1, 0, 0);
      tangents.push(tangent);
      normals.push(normal);
      binormals.push(new Vector3().crossVectors(tangent, normal));
    }
    return { tangents, normals, binormals };
  }
}

export function createRope(startMeters, length, material) {
  return new Mesh(new TubeGeometry(new RopeCurve(startMeters, length), 100, .113, 10), material);
}
