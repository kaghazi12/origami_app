import * as THREE from 'three';

export type CameraActionKind = 'zoomIn' | 'zoomOut' | 'orbitLeft' | 'orbitRight' | 'orbitUp' | 'orbitDown';

export interface CameraAction {
  kind: CameraActionKind;
  id: number;
}

const ORBIT_STEP = Math.PI / 12; // 15 deg per key press
const MIN_POLAR = 0.12;
const MAX_POLAR = Math.PI - 0.12;

/**
 * Steps an OrbitControls camera cleanly for toolbar buttons and keyboard alternatives.
 * Supports both Y-up (Crease pattern viewer) and Z-up (Learn viewer).
 */
export function applyCameraAction(
  camera: THREE.Camera,
  target: THREE.Vector3,
  kind: CameraActionKind,
  upAxis: 'y' | 'z',
  minDistance = 0.25,
  maxDistance = 30,
): void {
  const offset = camera.position.clone().sub(target);
  const len = offset.length();
  if (len < 1e-6) return;

  if (kind === 'zoomIn' || kind === 'zoomOut') {
    const nextLen = Math.max(minDistance, Math.min(maxDistance, len * (kind === 'zoomIn' ? 0.8 : 1.25)));
    offset.setLength(nextLen);
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    return;
  }

  const worldUp = upAxis === 'z' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  if (kind === 'orbitLeft' || kind === 'orbitRight') {
    const angle = kind === 'orbitLeft' ? -ORBIT_STEP : ORBIT_STEP;
    offset.applyAxisAngle(worldUp, angle);
  } else {
    const dir = offset.clone().normalize();
    const currentPolar = Math.acos(Math.max(-1, Math.min(1, dir.dot(worldUp))));
    const delta = kind === 'orbitUp' ? -ORBIT_STEP : ORBIT_STEP;
    const nextPolar = Math.max(MIN_POLAR, Math.min(MAX_POLAR, currentPolar + delta));
    const right = new THREE.Vector3().crossVectors(worldUp, dir);
    if (right.lengthSq() < 1e-8) return;
    right.normalize();
    offset.applyAxisAngle(right, currentPolar - nextPolar);
  }

  camera.position.copy(target).add(offset);
  camera.lookAt(target);
}
