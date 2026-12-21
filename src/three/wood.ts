// @ts-nocheck
// Ported from the 3d-wood-material skill (demo.html, itself from the Kibori
// workshop page): procedural timber as one patched MeshPhysicalMaterial, the
// studio environment of window cards, and chamfered boxes. Unchanged except
// that the renderer is passed in instead of read from a global.
import * as THREE from 'three'
export const NOISE = /* glsl */`
  vec2 hash2(vec2 p){
    p = vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3)));
    return fract(sin(p)*43758.5453123)*2.0-1.0;
  }
  vec3 hash3(vec3 p){
    p = vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6)));
    return fract(sin(p)*43758.5453123)*2.0-1.0;
  }
  float hash1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
  float gnoise(vec2 x){
    vec2 p = floor(x), w = fract(x);
    vec2 u = w*w*w*(w*(w*6.0-15.0)+10.0);
    float a = dot(hash2(p+vec2(0,0)), w-vec2(0,0));
    float b = dot(hash2(p+vec2(1,0)), w-vec2(1,0));
    float c = dot(hash2(p+vec2(0,1)), w-vec2(0,1));
    float d = dot(hash2(p+vec2(1,1)), w-vec2(1,1));
    return mix(mix(a,b,u.x), mix(c,d,u.x), u.y)*0.7+0.5;
  }
  float gnoise3(vec3 x){
    vec3 p = floor(x), w = fract(x);
    vec3 u = w*w*w*(w*(w*6.0-15.0)+10.0);
    float n = 0.0;
    for(int k=0;k<2;k++)for(int j=0;j<2;j++)for(int i=0;i<2;i++){
      vec3 o = vec3(float(i),float(j),float(k));
      float wgt = mix(1.0-u.x,u.x,o.x)*mix(1.0-u.y,u.y,o.y)*mix(1.0-u.z,u.z,o.z);
      n += wgt * dot(hash3(p+o), w-o);
    }
    return n*0.8+0.5;
  }
  float fbm(vec2 p, int oct){
    float s=0.0,a=0.5,n=0.0;
    for(int i=0;i<8;i++){ if(i>=oct) break; s+=a*gnoise(p); n+=a; p=p*2.03+11.7; a*=0.5; }
    return s/max(n,1e-4);
  }
  float fbm3(vec3 p, int oct){
    float s=0.0,a=0.5,n=0.0;
    for(int i=0;i<6;i++){ if(i>=oct) break; s+=a*gnoise3(p); n+=a; p=p*2.07+7.3; a*=0.5; }
    return s/max(n,1e-4);
  }
  float ridged3(vec3 p, int oct){
    float s=0.0,a=0.5,n=0.0;
    for(int i=0;i<6;i++){ if(i>=oct) break;
      s+=a*(1.0-abs(gnoise3(p)*2.0-1.0)); n+=a; p=p*2.11+5.7; a*=0.5; }
    return s/max(n,1e-4);
  }
  float ridged(vec2 p, int oct){
    float s=0.0,a=0.5,n=0.0;
    for(int i=0;i<8;i++){ if(i>=oct) break; s+=a*(1.0-abs(gnoise(p)*2.0-1.0)); n+=a; p=p*2.11+5.3; a*=0.5; }
    return s/max(n,1e-4);
  }
`;

const QUAD_VS = /* glsl */`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const quadGeo   = new THREE.PlaneGeometry(2,2);
const quadCam   = new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const quadScene = new THREE.Scene();
const quadMesh  = new THREE.Mesh(quadGeo, new THREE.MeshBasicMaterial());
quadMesh.frustumCulled = false;
quadScene.add(quadMesh);
function pass(renderer, mat, target){
  quadMesh.material = mat;
  renderer.setRenderTarget(target || null);
  renderer.clear(true, false, false);
  renderer.render(quadScene, quadCam);
}
/* All timber shares a small, seamless noise field. Its mip chain filters the
   anatomy before it reaches a pixel; no image assets or per-board maps load. */
let woodFieldTarget = null, woodMaterialSerial = 0;
function getWoodField(renderer){
  if(woodFieldTarget) return woodFieldTarget.texture;
  woodFieldTarget = new THREE.WebGLRenderTarget(1024,1024,{
    type:THREE.UnsignedByteType,depthBuffer:false,stencilBuffer:false,
    minFilter:THREE.LinearMipmapLinearFilter,magFilter:THREE.LinearFilter,
    generateMipmaps:true,wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping,
  });
  woodFieldTarget.texture.name = 'Shared timber anatomy field';
  woodFieldTarget.texture.colorSpace = THREE.NoColorSpace;
  const bake = new THREE.ShaderMaterial({vertexShader:QUAD_VS,
    fragmentShader:NOISE+`
      varying vec2 vUv;
      float periodicNoise(vec2 x){
        vec2 p=floor(x),w=fract(x),u=w*w*w*(w*(w*6.0-15.0)+10.0);
        float a=dot(hash2(mod(p,64.0)),w);
        float b=dot(hash2(mod(p+vec2(1,0),64.0)),w-vec2(1,0));
        float c=dot(hash2(mod(p+vec2(0,1),64.0)),w-vec2(0,1));
        float d=dot(hash2(mod(p+vec2(1,1),64.0)),w-vec2(1,1));
        return mix(mix(a,b,u.x),mix(c,d,u.x),u.y)*0.70+0.5;
      }
      void main(){
        vec2 p=vUv*64.0;
        float n=periodicNoise(p);
        float f=n*0.60+periodicNoise(p*2.0+9.0)*0.27
                    +periodicNoise(p*4.0+27.0)*0.13;
        gl_FragColor=vec4(n,f,periodicNoise(p+vec2(31.7,11.9)),1.0);
      }`,depthTest:false,depthWrite:false});
  const target=renderer.getRenderTarget(),oldMaterial=quadMesh.material;
  try { pass(renderer,bake,woodFieldTarget); }
  finally { renderer.setRenderTarget(target);quadMesh.material=oldMaterial;bake.dispose(); }
  return woodFieldTarget.texture;
}
const WOOD_GLSL = /* glsl */`
  struct Wood { vec3 col; float rough; float h; };
  vec3 timberField(vec2 p){return texture2D(uWoodField,p/64.0).rgb;}
  float timberN(vec2 p){return timberField(p).r;}

  Wood woodSample(vec3 p){
    vec3 q=p*uGrainScale;
    vec2 cross2=(uAxis<0.5)?q.yz:(uAxis<1.5?q.xz:q.xy);
    float along=(uAxis<0.5)?q.x:(uAxis<1.5?q.y:q.z);
    vec3 grainAxis=(uAxis<0.5)?vec3(1,0,0):(uAxis<1.5?vec3(0,1,0):vec3(0,0,1));
    float endgrain=pow(abs(dot(normalize(vWoodNormal),grainAxis)),6.0);
    vec2 seed=vec2(uWoodSeed,uWoodSeed*0.637);
    float across=cross2.x+cross2.y*0.63;
    vec2 grainP=vec2(across,along);
    vec3 broad=timberField(grainP*vec2(0.92,0.22)+seed);
    vec3 curl=timberField(grainP*vec2(2.3,0.38)+seed+17.0);

    /* Sparse branch stubs deflect nearby fibres into little eyes. The
       influence dies before each cell boundary, so there is no tiled seam. */
    vec2 kg=grainP/vec2(1.85,4.6)+seed*0.19;
    vec2 ki=floor(kg),kr=hash2(ki+seed);
    vec2 kp=(fract(kg)-0.5-kr*0.23)*vec2(1.85,4.6);
    float hasKnot=step(0.71,hash1(ki+seed*2.7));
    float knotR=length(kp*vec2(1.0,0.30));
    vec2 edgeFade=smoothstep(vec2(0.0),vec2(0.15),fract(kg))
                 *smoothstep(vec2(0.0),vec2(0.15),1.0-fract(kg));
    float knotFlow=hasKnot*exp(-knotR*knotR*21.0)*edgeFade.x*edgeFade.y;
    float knotCore=hasKnot*(1.0-smoothstep(0.026,0.080,knotR));

    /* The pith wanders along the log. Nonuniform radial growth and a second
       slow field turn flat-sawn faces into long cathedral arcs, while the
       very same solid rings remain visible on the end cuts. */
    float pithDrift=(broad.r-0.5)*0.72+(curl.r-0.5)*0.19;
    vec2 radial=cross2+vec2(-pithDrift,uOffAxis+0.48);
    radial.x+=knotFlow*kp.x*0.85;
    float radius=length(radial*vec2(1.0,0.56));
    float growth=radius*uRingFreq;
    growth+=(timberN(vec2(growth*0.31,uWoodSeed+4.2))-0.5)*2.5;
    growth+=(curl.g-0.5)*0.80+knotFlow*0.60;
    float ring=floor(growth),phase=fract(growth);
    float annual=timberN(vec2(ring*0.73,uWoodSeed+25.0));
    float lateWidth=0.065+annual*0.21;
    float late=smoothstep(0.94-lateWidth,0.97-lateWidth,phase)
              *(1.0-smoothstep(0.965,1.0,phase));
    float ringPx=fwidth(growth);
    late=mix(late,lateWidth*0.65,smoothstep(0.16,0.72,ringPx));
    float early=pow(clamp(phase,0.0,1.0),1.6);
    early=mix(early,0.38,smoothstep(0.18,0.72,ringPx));

    /* Interrupted longitudinal pores follow the same wandering grain.
       End grain changes them into small open cells, never stretched lines. */
    float fiberX=across+pithDrift*0.25+knotFlow*kp.x*0.38;
    vec2 vesselP=mix(vec2(fiberX*96.0,along*7.5),cross2*88.0,endgrain);
    vec3 vessels=timberField(vesselP+seed);
    float vesselPx=max(length(dFdx(vesselP)),length(dFdy(vesselP)));
    float pores=smoothstep(0.59,0.75,vessels.r)*smoothstep(0.40,0.65,vessels.b);
    pores*=1.0-smoothstep(0.22,0.90,vesselPx);
    vec2 fibreP=vec2(fiberX*230.0,along*2.4)+seed;
    float fibres=(timberN(fibreP)-0.5)*(1.0-endgrain*0.75);
    float fibrePx=max(length(dFdx(fibreP)),length(dFdy(fibreP)));
    fibres*=1.0-smoothstep(0.18,0.85,fibrePx);
    vec2 rayP=vec2(across*13.0,along*115.0)+seed+31.0;
    vec3 rayField=timberField(rayP);
    float rays=smoothstep(0.64,0.78,rayField.r)*smoothstep(0.42,0.66,rayField.b)*uRays;
    float rayPx=max(length(dFdx(rayP)),length(dFdy(rayP)));
    rays*=1.0-smoothstep(0.15,0.65,rayPx);
    float checks=smoothstep(0.70,0.82,curl.b)*uChecks;
    checks*=smoothstep(0.46,0.66,vessels.b)*(1.0-endgrain*0.5);
    checks*=1.0-smoothstep(0.16,0.65,vesselPx);

    float tone=0.075+late*0.40+early*0.070+pores*0.25-fibres*0.16
              +(broad.g-0.5)*0.23+knotCore*0.44+knotFlow*0.075;
    Wood w;
    w.col=mix(uPale,uDark,clamp(tone,0.035,0.83));
    w.col*=0.93+annual*0.095+(curl.b-0.5)*0.045;
    w.col=mix(w.col,uDark*0.68,checks*0.33);
    w.col=mix(w.col,uPale*1.035,rays*0.26);
    w.col*=1.0-endgrain*(0.045+pores*0.10);
    w.rough=0.91+late*0.13+pores*0.19+(broad.b-0.5)*0.20
            -rays*0.075+knotCore*0.10+endgrain*0.14;
    float ringRelief=1.0-smoothstep(0.07,0.24,ringPx);
    float poreRelief=1.0-smoothstep(0.05,0.18,vesselPx);
    float tool=(timberN(vec2(along*17.0,across*0.4)+seed)-0.5)*uTool;
    w.h=late*0.20*ringRelief-pores*0.42*poreRelief+fibres*0.09
       +rays*0.06+tool*0.045-checks*0.20;
    return w;
  }

  vec3 bumpNormal(vec3 posVS,vec3 nrm,float h,float scale){
    vec3 sx=dFdx(posVS),sy=dFdy(posVS);
    vec3 R1=cross(sy,nrm),R2=cross(nrm,sx);
    float det=dot(sx,R1);
    vec2 dH=vec2(dFdx(h),dFdy(h))*scale;
    vec3 grad=sign(det)*(dH.x*R1+dH.y*R2);
    float lim=abs(det)*0.38;
    grad*=min(1.0,lim/max(length(grad),1e-20));
    return normalize(abs(det)*nrm-grad);
  }
`;

export function woodMat(renderer, o = {}){
  const {
    pale=0xc39a68,dark=0x6d4526,rough=0.62,grain=1.0,
    axis=1,ringFreq=5.2,offAxis=0.0,bump=0.11,metal=0.0,
    rays=0.8,checks=0.22,tool=0.0,extra=null,
  }=o;
  const m=new THREE.MeshPhysicalMaterial({
    color:0xffffff,roughness:Math.max(0.43,rough),metalness:metal,
    clearcoat:0,ior:1.43,specularIntensity:0.72,envMapIntensity:0.66,
  });
  const U={
    uPale:{value:new THREE.Color(pale)},uDark:{value:new THREE.Color(dark)},
    uGrainScale:{value:grain},uAxis:{value:axis},uRingFreq:{value:ringFreq},
    uOffAxis:{value:offAxis},uBump:{value:bump*0.020},
    uRays:{value:rays},uChecks:{value:checks},uTool:{value:tool},
    uWoodSeed:{value:(++woodMaterialSerial)*7.113},
  };
  /* Keep render-target textures outside userData: material clones serialize
     userData, while every cloned shader can safely share this stable field. */
  const fieldUniform={value:getWoodField(renderer)};
  m.userData.U=U;
  m.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,U,{uWoodField:fieldUniform});
    sh.vertexShader=sh.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vOP;\nvarying mat3 vNMat;\nvarying vec3 vWoodNormal;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\n vOP=position;vNMat=normalMatrix;vWoodNormal=normal;');
    sh.fragmentShader=sh.fragmentShader
      .replace('#include <common>',
        `#include <common>
         varying vec3 vOP,vWoodNormal;
         varying mat3 vNMat;
         uniform vec3 uPale,uDark;
         uniform float uGrainScale,uAxis,uRingFreq,uOffAxis,uBump;
         uniform float uRays,uChecks,uTool,uWoodSeed;
         uniform sampler2D uWoodField;
         ${NOISE}
         ${WOOD_GLSL}
         /*__WOOD_END__*/`)
      .replace('#include <map_fragment>',
        `Wood W=woodSample(vOP);
         diffuseColor.rgb*=W.col;
         ${extra||''}`)
      .replace('#include <roughnessmap_fragment>',
        `float roughnessFactor=clamp(roughness*W.rough,0.35,1.0);`)
      .replace('#include <normal_fragment_maps>',
        `normal = bumpNormal(-vViewPosition, normal, W.h, uBump);`);
  };
  return m;
}
export function buildEnvironment(renderer){
  /* Actual linear HDR cards produce broad white reflections on blade edges
     and lacquer. A canvas panorama capped the window at display white. */
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0.045,0.050,0.060);
  const cards = [];
  function card(w,h,position,radiance){
    const geo = new THREE.PlaneGeometry(w,h);
    const mat = new THREE.MeshBasicMaterial({
      color:new THREE.Color(...radiance), side:THREE.DoubleSide,
      toneMapped:false,
    });
    const mesh = new THREE.Mesh(geo,mat);
    mesh.position.set(...position); mesh.lookAt(0,0,0);
    studio.add(mesh); cards.push(mesh);
  }
  const windowFrame=new THREE.Group();
  windowFrame.position.set(-5.0,4.2,4.8);windowFrame.lookAt(0,0,0);
  for(let row=0;row<3;row++)for(let col=0;col<4;col++){
    const geo=new THREE.PlaneGeometry(1.24,1.38);
    const mat=new THREE.MeshBasicMaterial({color:new THREE.Color(3.8,3.55,3.05),side:THREE.DoubleSide,toneMapped:false});
    const pane=new THREE.Mesh(geo,mat);pane.position.set((col-1.5)*1.30,(row-1)*1.47,0);
    windowFrame.add(pane);cards.push(pane);
  }
  studio.add(windowFrame);
  card(3.0,5.4,[6.0,1.6,2.0],[0.52,0.68,0.90]);
  card(2.0,4.6,[2.5,2.2,-5.5],[1.50,1.22,0.88]);
  card(7.5,2.2,[0,6.0,0],[0.52,0.55,0.60]);
  card(9.0,9.0,[0,-4.0,0],[0.18,0.12,0.07]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(studio,0.025,0.1,40);
  pmrem.dispose();
  for(const mesh of cards){ mesh.geometry.dispose(); mesh.material.dispose(); }
  return target.texture;
}
export function chamferBox(w, h, d, c, mat, along='z'){
  /* Small, genuinely round arrises catch a continuous studio highlight.
     The six centre faces remain planar; only the edge and corner patches
     curve. Dimensions and grain axes stay exact, including the sawn ends. */
  const r = Math.max(0.0001, Math.min(c, w*0.24, h*0.24, d*0.24));
  const segments = r < 0.008 ? 3 : 5;
  const g = new THREE.BoxGeometry(1, 1, 1, segments, segments, segments);
  const pos = g.attributes.position, normal = g.attributes.normal;
  const halfCell = 0.5 / segments;
  const core = new THREE.Vector3(w/2-r, h/2-r, d/2-r);
  const n = new THREE.Vector3();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    n.set(x-Math.sign(x)*halfCell, y-Math.sign(y)*halfCell,
          z-Math.sign(z)*halfCell).normalize();
    pos.setXYZ(i, Math.sign(x)*core.x+n.x*r,
                  Math.sign(y)*core.y+n.y*r,
                  Math.sign(z)*core.z+n.z*r);
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

