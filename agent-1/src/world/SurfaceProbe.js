import { Ray, Vector3 } from 'three'

// Query indexed MeshBVH leaves directly. These synchronous probes reuse
// vectors, callback tables and a hit point instead of creating a face, UV,
// barycentrics and a new hit object on every tire or foot sample.
export function makeProbe(tree) {
  const geometry=tree.geometry, index=geometry.index.array
  const positions=geometry.attributes.position
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3()
  const vertical=new Ray(new Vector3(),new Vector3(0,-1,0))
  let ray=vertical, nearestSq=Infinity, surface=NaN

  function intersectsRange(offset,count) {
    const end=3*(offset+count)
    for(let j=offset*3;j<end;j+=3) {
      a.fromBufferAttribute(positions,index[j])
      b.fromBufferAttribute(positions,index[j+1])
      c.fromBufferAttribute(positions,index[j+2])
      if(!ray.intersectTriangle(a,b,c,false,hit)) continue
      if(ray===vertical) {
        // This mesh is a single-valued height field. Bridge decks are queried
        // separately so any triangle touching a shared edge is equivalent.
        surface=hit.y
        return true
      }
      nearestSq=Math.min(nearestSq,ray.origin.distanceToSquared(hit))
    }
    return false
  }

  const verticalQuery={
    intersectsBounds(box) {
      const p=vertical.origin
      return p.x>=box.min.x && p.x<=box.max.x && p.z>=box.min.z && p.z<=box.max.z
    },
    intersectsRange,
  }
  const cameraQuery={
    intersectsBounds(box) {
      if(box.containsPoint(ray.origin)) return true
      return !!ray.intersectBox(box,hit) && ray.origin.distanceToSquared(hit)<=nearestSq
    },
    intersectsRange,
  }

  return {
    height(x,z) {
      ray=vertical
      vertical.origin.set(x,80,z)
      surface=NaN
      tree.shapecast(verticalQuery)
      return surface
    },
    distance(input,limit) {
      ray=input
      nearestSq=limit*limit
      tree.shapecast(cameraQuery)
      return nearestSq<limit*limit ? Math.sqrt(nearestSq) : Infinity
    },
  }
}
