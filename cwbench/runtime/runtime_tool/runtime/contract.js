export function validateAnimation(a, THREE) {
  const fail = message => { throw new Error(`Animation contract: ${message}`); };
  if (!a || typeof a !== 'object') fail('createAnimation must return an object');
  if (!(a.scene instanceof THREE.Scene)) fail('scene must be a supplied THREE.Scene');
  if (!(a.camera instanceof THREE.Camera) || (!a.camera.isPerspectiveCamera && !a.camera.isOrthographicCamera)) fail('camera must be a supplied perspective or orthographic camera');
  if (!Number.isFinite(a.duration) || a.duration <= 0) fail('duration must be finite and positive seconds');
  if (typeof a.seek !== 'function') fail('seek(t) must be a function');
  if (!a.entities || Object.getPrototypeOf(a.entities) !== Object.prototype) fail('entities must be a plain semantic-ID object');
  for (const [id, object] of Object.entries(a.entities)) {
    if (!id.trim() || !(object instanceof THREE.Object3D)) fail(`entity ${JSON.stringify(id)} must be a real Object3D`);
    if (a.scene.getObjectById(object.id) !== object) fail(`entity ${JSON.stringify(id)} is outside scene`);
  }
  if (a.dispose !== undefined && typeof a.dispose !== 'function') fail('dispose must be a function when supplied');
}

// Actual runtime objects, no candidate-supplied JSON. Not an exhaustive physics/material audit.
export function readSnapshot(a) {
  a.scene.updateMatrixWorld(true);
  a.camera.updateMatrixWorld(true);
  const graph = [];
  a.scene.traverse(o => {
    const materials = o.material ? (Array.isArray(o.material) ? o.material : [o.material]).map(m => ({
      type: m.type, color: m.color?.toArray() ?? null, emissive: m.emissive?.toArray() ?? null,
      opacity: m.opacity, transparent: m.transparent, roughness: m.roughness, metalness: m.metalness,
      uniforms: m.uniforms ? Object.fromEntries(Object.entries(m.uniforms).filter(([, u]) => typeof u.value === 'number').map(([k, u]) => [k, u.value])) : undefined,
    })) : [];
    graph.push({ id: o.id, name: o.name, type: o.type, parent: o.parent?.id ?? null,
      position: o.position.toArray(), quaternion: o.quaternion.toArray(), scale: o.scale.toArray(),
      world: o.matrixWorld.toArray(), visible: o.visible, materials });
  });
  const c = a.camera;
  return { camera: { world: c.matrixWorld.toArray(), view: c.matrixWorldInverse.toArray(),
    projection: c.projectionMatrix.toArray(), fov: c.fov, aspect: c.aspect, near: c.near, far: c.far },
    entities: Object.fromEntries(Object.entries(a.entities).map(([id, o]) => [id, o.id])), graph };
}
