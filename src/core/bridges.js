import { V } from './kit.js'
import { floorAt } from '../world/terrain.js'
export async function optional(load) {
  let timer
  const task = Promise.resolve()
    .then(load)
    .catch((error) => {
      console.info('Using procedural fallback', error?.message ?? error)
      return null
    })
  try {
    return await Promise.race([
      task,
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), 9000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
export async function meshopt() {
  const { MeshoptEncoder } = await import('meshoptimizer')
  if (!MeshoptEncoder.supported) return null
  await MeshoptEncoder.ready
  return MeshoptEncoder
}
export async function physics() {
  const J = await (await import('jolt-physics')).default()
  const conf = new J.JoltSettings(),
    table = new J.ObjectLayerPairFilterTable(2),
    broad = new J.BroadPhaseLayerInterfaceTable(2, 2)
  table.EnableCollision(0, 1)
  table.EnableCollision(1, 1)
  for (let i = 0; i < 2; i++) {
    let b = new J.BroadPhaseLayer(i)
    broad.MapObjectToBroadPhaseLayer(i, b)
    J.destroy(b)
  }
  conf.mObjectLayerPairFilter = table
  conf.mBroadPhaseLayerInterface = broad
  conf.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(broad, 2, table, 2)
  conf.mMaxWorkerThreads = 0
  const world = new J.JoltInterface(conf)
  J.destroy(conf)
  const sys = world.GetPhysicsSystem(),
    bodies = sys.GetBodyInterface(),
    query = sys.GetNarrowPhaseQuery()
  function add(shape, x, y, z, dynamic) {
    const pos = new J.RVec3(x, y, z),
      rot = new J.Quat(0, 0, 0, 1)
    let cfg = new J.BodyCreationSettings(
      shape,
      pos,
      rot,
      dynamic ? J.EMotionType_Dynamic : J.EMotionType_Static,
      dynamic ? 1 : 0,
    )
    let body = bodies.CreateBody(cfg)
    bodies.AddBody(body.GetID(), dynamic ? J.EActivation_Activate : J.EActivation_DontActivate)
    J.destroy(cfg)
    J.destroy(pos)
    J.destroy(rot)
    return body
  }
  const hf = new J.HeightFieldShapeSettings(),
    res = 256
  hf.mSampleCount = res
  hf.mScale.Set(3, 1, 3)
  const samples = hf.mHeightSamples
  samples.reserve(res * res)
  for (let j = 0; j < res; j++)
    for (let i = 0; i < res; i++) samples.push_back(floorAt(i * 3 - 384, j * 3 - 510))
  let result = hf.Create()
  if (!result.IsValid()) {
    J.destroy(result)
    J.destroy(hf)
    throw new Error('Terrain shape unavailable')
  }
  add(result.Get(), -384, 0, -510, false)
  result.Clear()
  J.destroy(result)
  J.destroy(hf)
  const ray = new J.RRayCast(),
    opts = new J.RayCastSettings(),
    hit = new J.CastRayClosestHitCollisionCollector()
  ray.mDirection.Set(0, -20, 0)
  const filters = [
    new J.BroadPhaseLayerFilter(),
    new J.SpecifiedObjectLayerFilter(0),
    new J.BodyFilter(),
    new J.ShapeFilter(),
  ]
  return {
    cast(x, y, z) {
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return floorAt(x || 0, z || 0)
      ray.mOrigin.Set(x, y + 8, z)
      hit.Reset()
      query.CastRay(ray, opts, hit, ...filters)
      return hit.HadHit() ? y + 8 - hit.mHit.mFraction * 20 : floorAt(x, z)
    },
    spawn(o, v) {
      const size = new J.Vec3(...o.scale.toArray().map((s) => Math.max(0.02, Math.abs(s) * 0.46)))
      const b = add(new J.BoxShape(size, 0.008), ...o.position.toArray(), true)
      J.destroy(size)
      const lin = new J.Vec3(...v.toArray()),
        ang = new J.Vec3(v.z, 3, -v.x)
      b.SetLinearVelocity(lin)
      b.SetAngularVelocity(ang)
      J.destroy(lin)
      J.destroy(ang)
      return b
    },
    step(dt) {
      if (!Number.isFinite(dt) || dt <= 0) return
      world.Step(dt, 1)
    },
    read(o, b) {
      if (!o || !b) return
      const p = b.GetPosition(),
        q = b.GetRotation()
      o.position.set(p.GetX(), p.GetY(), p.GetZ())
      o.quaternion.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW())
    },
    release(b) {
      if (!b) return
      const id = b.GetID()
      bodies.RemoveBody(id)
      bodies.DestroyBody(id)
    },
  }
}
export async function navigation(blocks) {
  const [{ init, NavMeshQuery }, { generateSoloNavMesh }] = await Promise.all([
    import('recast-navigation'),
    import('recast-navigation/generators'),
  ])
  await init()
  const vertices = [],
    tri = [],
    stride = 85
  for (let j = 0; j <= 130; j++)
    for (let i = 0; i < stride; i++) {
      const x = i - 42,
        z = j + 4,
        n = j * stride + i
      vertices.push(x, 0, z)
      if (
        i &&
        j &&
        !(blocks || []).some((b) => x > b.min.x && x - 1 < b.max.x && z > b.min.z && z - 1 < b.max.z)
      )
        tri.push(n - stride - 1, n - 1, n, n - stride - 1, n, n - stride)
    }
  const result = generateSoloNavMesh(vertices, tri, {
    cs: 0.35,
    ch: 0.18,
    walkableRadius: 1,
    walkableHeight: 7,
    walkableClimb: 2,
  })
  if (!result.success) throw new Error('Navigation unavailable')
  const query = new NavMeshQuery(result.navMesh)
  return (start, end) => {
    if (!start || !end || Math.abs(start.x) > 41 || start.z < 5 || start.z > 133) return end
    const p = query.computePath(start, end, { halfExtents: V(3, 4, 3) })
    return p?.success && p.path?.length > 1 ? V().copy(p.path[1]) : end
  }
}
