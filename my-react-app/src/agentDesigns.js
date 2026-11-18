import * as T from 'three';

// All new shells are authored in model space, then attached to the original
// skeleton in its rest pose. Animation clips and finger skinning stay intact.
export function buildCharacter(model, kind) {
  model.updateMatrixWorld(true);
  const originals=[];
  model.traverse(o=>{if(o.isMesh) originals.push(o)});
  originals.forEach(o=>{
    o.visible=Boolean(o.isSkinnedMesh);
    if(o.isSkinnedMesh) o.material=new T.MeshStandardMaterial({color:kind===3?'#d5c4a9':'#414952',metalness:kind===3?.05:.5,roughness:.5});
  });
  const mat=(color,metalness=.15,roughness=.38)=>new T.MeshStandardMaterial({color,metalness,roughness});
  const palette=[['#f1f5f1','#239bd0','#72eff0'],['#dfd3f1','#8c65c3','#ffd47d'],['#858c78','#d3ad56','#b6f3bc'],['#ecdfc7','#aa3c60','#402b22']][kind];
  const shell=mat(palette[0],kind===3?.02:.4,kind===3?.92:.25), accent=mat(palette[1],kind===3?0:.55,kind===3?.95:.27), dark=mat('#202a32',.5,.34), rubber=mat('#353c40',0,.85), metal=mat('#acb8be',.8,.3), cream=mat('#f8edd9',0,.9);
  const glow=new T.MeshStandardMaterial({color:palette[2],emissive:palette[2],emissiveIntensity:1.6,roughness:.25});
  const eyeMat=kind===3?mat('#261d1b',.05,.08):glow;
  const groups={};
  function group(boneName,label){const g=new T.Group();g.name=label;model.add(g);groups[label]={g,bone:model.getObjectByName(boneName)};return g}
  const head=group('Head','custom-head'),body=group('Body','custom-body');
  function mesh(g,geometry,material,p,s=[1,1,1],rot=[0,0,0]){const m=new T.Mesh(geometry,material);m.position.set(...p);m.scale.set(...s);m.rotation.set(...rot);m.castShadow=true;m.receiveShadow=true;g.add(m);return m}
  const sphere=new T.SphereGeometry(1,32,20);
  function ell(g,m,p,s){return mesh(g,sphere,m,p,s)}
  function box(g,m,p,s,r=.08){const shape=new T.Shape(),w=s[0]/2,h=s[1]/2;shape.moveTo(-w+r,-h);shape.lineTo(w-r,-h);shape.quadraticCurveTo(w,-h,w,-h+r);shape.lineTo(w,h-r);shape.quadraticCurveTo(w,h,w-r,h);shape.lineTo(-w+r,h);shape.quadraticCurveTo(-w,h,-w,h-r);shape.lineTo(-w,-h+r);shape.quadraticCurveTo(-w,-h,-w+r,-h);const geo=new T.ExtrudeGeometry(shape,{depth:Math.max(.01,s[2]-r),bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:r/2,bevelThickness:r/2,curveSegments:8});geo.translate(0,0,-(s[2]-r)/2);return mesh(g,geo,m,p)}
  function rod(g,m,a,b,r=.04){const av=new T.Vector3(...a),bv=new T.Vector3(...b),d=bv.clone().sub(av);const o=mesh(g,new T.CylinderGeometry(r,r,d.length(),12),m,av.add(bv).multiplyScalar(.5).toArray());o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return o}
  function ring(g,m,p,r,t=.035,rotation=[0,0,0]){return mesh(g,new T.TorusGeometry(r,t,10,40),m,p,[1,1,1],rotation)}
  function screw(g,p){ell(g,metal,p,[.038,.038,.018]);box(g,dark,[p[0],p[1],p[2]+.02],[.038,.009,.007],.003)}
  function vent(g,p,width=.45,count=5){for(let j=0;j<count;j++)box(g,dark,[p[0],p[1]+j*.065,p[2]],[width,.026,.025],.009)}
  const eyes=[],brows=[],ears=[];
  function eye(x,y,z,sx,sy){const e=ell(head,eyeMat,[x,y,z],[sx,sy,.055]);eyes.push(e);if(kind===3){ell(head,cream,[x-.045,y+.06,z+.045],[.055,.065,.018]);ell(head,cream,[x+.045,y-.045,z+.05],[.02,.024,.009])}else{for(let j=0;j<5;j++)box(head,dark,[x+(j-2)*sx*.32,y-sy*.48,z+.055],[sx*.13,.018,.006],.004)}const b=box(head,kind===3?shell:accent,[x,y+sy+.12,z-.01],[sx*1.8,.06,.06],.02);brows.push(b)}

  // Bodies deliberately vary in silhouette, construction, and finish.
  if(kind===0){
    ell(body,shell,[0,1.98,0],[.69,.77,.47]);box(body,accent,[0,2.22,.43],[.87,.54,.15],.16);
    ring(body,metal,[0,2.2,.54],.19);ell(body,glow,[0,2.2,.55],[.13,.13,.04]);
    vent(body,[0,1.62,.45],.43,4);
    ell(head,shell,[0,3.48,0],[.92,.71,.66]);box(head,accent,[0,3.55,.47],[1.7,.91,.28],.2);box(head,dark,[0,3.55,.66],[1.46,.65,.16],.18);
    eye(-.36,3.61,.77,.23,.19);eye(.36,3.61,.77,.23,.19);
    ell(head,shell,[0,3.18,.6],[.54,.27,.35]);ell(head,dark,[0,3.27,.91],[.19,.12,.12]);
    for(const s of [-1,1]){const ear=new T.Group();ear.position.set(s*.84,3.85,0);head.add(ear);ell(ear,accent,[s*.08,-.35,0],[.21,.55,.22]);ell(ear,shell,[s*.1,-.38,.11],[.14,.42,.16]);ear.rotation.z=s*.22;ears.push(ear);ring(head,metal,[s*.71,3.08,.43],.085);screw(head,[s*.61,3.91,.54]);}
    box(body,accent,[0,2.05,-.51],[.72,.78,.27],.1);vent(body,[0,2,-.66],.44,4);
  }else if(kind===1){
    ell(body,shell,[0,2.03,0],[.54,.8,.43]);box(body,accent,[0,1.9,.35],[.71,.7,.17],.15);
    mesh(body,new T.OctahedronGeometry(.22),glow,[0,2.16,.49],[1,1.3,.4]);
    ell(head,shell,[0,3.48,0],[.73,.66,.6]);ell(head,accent,[0,3.55,.42],[.63,.47,.29]);ell(head,dark,[0,3.56,.58],[.55,.34,.16]);
    eye(-.26,3.62,.74,.14,.18);eye(.26,3.62,.74,.14,.18);
    ell(head,shell,[0,3.25,.57],[.32,.19,.22]);ell(head,accent,[0,3.32,.79],[.1,.07,.05]);
    for(const s of [-1,1]){const ear=new T.Group();ear.position.set(s*.44,3.95,0);head.add(ear);ell(ear,shell,[0,.56,0],[.19,.68,.17]);ell(ear,accent,[0,.56,.12],[.105,.5,.08]);ear.rotation.z=-s*.16;ears.push(ear);ell(head,glow,[s*.51,3.34,.54],[.1,.045,.045]);}
    for(let j=0;j<3;j++){rod(body,metal,[-.32+j*.3,2.23,-.48],[-.32+j*.3,2.9+j*.1,-.48],.045);ell(body,[accent,glow,shell][j],[-.32+j*.3,2.91+j*.1,-.48],[.09,.17,.09]);}
    ring(body,metal,[0,1.62,.42],.15);
  }else if(kind===2){
    box(body,shell,[0,2,0],[1.35,1.1,.8],.12);box(body,dark,[0,1.48,0],[.82,.3,.62],.07);
    box(body,accent,[0,2.26,.46],[.9,.14,.08],.02);vent(body,[0,1.72,.45],.7,5);
    for(const s of [-1,1])for(const y of [1.57,2.44])screw(body,[s*.53,y,.43]);
    box(head,shell,[0,3.4,0],[1.45,.83,.98],.09);box(head,dark,[0,3.43,.53],[1.25,.55,.15],.04);
    for(const s of [-1,1]){ring(head,metal,[s*.35,3.44,.65],.205,.045);ell(head,dark,[s*.35,3.44,.65],[.19,.19,.08]);eye(s*.35,3.44,.75,.115,.115);for(const y of [3.16,3.68])screw(head,[s*.57,y,.61]);box(head,accent,[s*.8,3.43,0],[.16,.44,.5],.04);}
    box(head,metal,[0,3.07,.18],[.54,.14,.45],.03);rod(head,metal,[.5,3.84,-.22],[.5,4.43,-.22],.025);ell(head,glow,[.5,4.44,-.22],[.055,.07,.055]);
    mesh(head,new T.CylinderGeometry(.22,.25,.13,24),dark,[0,3.9,-.1]);mesh(head,new T.CylinderGeometry(.17,.17,.08,24),accent,[0,3.99,-.1]);
    box(body,dark,[0,2.1,-.56],[1.05,.91,.38],.07);for(const s of [-1,1])rod(body,metal,[s*.35,1.7,-.8],[s*.35,2.5,-.8],.08);
  }else{
    ell(body,shell,[0,1.97,0],[.65,.73,.48]);ell(body,cream,[0,1.95,.35],[.45,.59,.2]);
    ell(head,shell,[0,3.49,0],[.77,.73,.62]);
    for(const s of [-1,1]){ell(head,mat('#ac9170',0,1),[s*.4,3.57,.44],[.3,.38,.17]);eye(s*.34,3.58,.63,.24,.28);const ear=ell(head,mat('#b69c7c',0,.95),[s*.73,3.68,-.02],[.3,.48,.2]);ear.rotation.z=-s*.5;ears.push(ear);}
    ell(head,cream,[0,3.24,.58],[.48,.33,.3]);ell(head,dark,[0,3.34,.87],[.19,.14,.1]);
    rod(head,dark,[0,3.25,.875],[0,3.13,.875],.016);for(const s of [-1,1]){rod(head,dark,[0,3.13,.87],[s*.15,3.09,.82],.013);for(let j=0;j<3;j++)ell(head,mat('#746451',0,.9),[s*(.18+j*.065),3.22+(j%2)*.055,.85-j*.025],[.016,.016,.012]);}
    // Layered knit cowl, stitched seams, knot and fringed scarf ends.
    const hood=ring(head,accent,[0,3.48,-.05],.77,.15);hood.scale.set(1,1.1,.9);
    for(let j=0;j<3;j++){const cowl=ring(body,accent,[0,2.63+j*.1,0],.48,.125,[Math.PI/2,0,0]);cowl.scale.set(1.25,1,1);}
    const tail=box(body,accent,[.28,2.12,.53],[.28,.82,.09],.04);tail.rotation.z=-.18;ell(body,accent,[.36,2.57,.43],[.2,.16,.16]);
    for(let j=0;j<7;j++){rod(body,accent,[.13+j*.04,1.74,.57],[.12+j*.04,1.6-(j%2)*.05,.58],.015);rod(body,cream,[.17+j*.025,1.85,.59],[.29+j*.025,2.36,.59],.004);}
    for(let j=0;j<32;j++){const a=j*Math.PI*2/32;rod(head,cream,[Math.cos(a)*.78,3.48+Math.sin(a)*.87,.065],[Math.cos(a+.025)*.78,3.48+Math.sin(a+.025)*.87,.075],.009);}
  }
  // New articulated limb shells, visible hardware, soles, and paw/armor details.
  for(const side of ['L','R']){
    const sign=side==='L'?1:-1;
    for(const [start,end,r] of [[`UpperArm${side}`,`LowerArm${side}`,kind===2?.12:.22],[`LowerArm${side}`,`Palm2${side}`,kind===2?.12:.2],[`UpperLeg${side}`,`LowerLeg${side}`,kind===2?.11:.2]]){
      const a=model.getObjectByName(start).getWorldPosition(new T.Vector3()),b=model.getObjectByName(end).getWorldPosition(new T.Vector3());const g=group(start,`shell-${start}`);
      ell(g,kind===3?shell:dark,a.toArray(),[r*1.25,r*1.25,r*1.25]);rod(g,kind===2?metal:shell,a.toArray(),b.toArray(),r);
      const mid=a.clone().lerp(b,.48);ell(g,accent,mid.toArray(),[r*1.12,r*1.35,r*1.12]);
      if(kind!==3){rod(g,metal,a.clone().add(new T.Vector3(sign*.15,0,-.07)).toArray(),b.clone().add(new T.Vector3(sign*.15,0,-.07)).toArray(),.035);ell(g,metal,a.clone().add(new T.Vector3(0,0,r)).toArray(),[.085,.085,.045]);}
    }
    const shin=group(`LowerLeg${side}`,`shin-${side}`),k=model.getObjectByName(`LowerLeg${side}`).getWorldPosition(new T.Vector3());
    const ankle=new T.Vector3(sign*.64,.27,.04);rod(shin,kind===2?metal:shell,k.toArray(),ankle.toArray(),kind===2?.1:.24);
    if(kind!==3){ell(shin,accent,k.toArray(),[.27,.21,.21]);box(shin,dark,[sign*.65,.55,.26],[.16,.31,.05],.02);}
    const foot=group(`Foot${side}`,`paw-${side}`);box(foot,kind===3?shell:rubber,[sign*.64,.11,.23],[kind===2?.4:.62,.22,.91],.09);
    ell(foot,shell,[sign*.64,.22,.23],[kind===2?.23:.34,.22,.49]);
    for(let j=0;j<3;j++)box(foot,kind===3?cream:accent,[sign*.64+(j-1)*.14,.19,.64],[.09,.08,.1],.025);
  }
  // Segmented tail: clearly visible from the side and follows the torso.
  const tail=new T.Group();tail.position.set(0,1.65,-.47);body.add(tail);
  if(kind===1)ell(tail,shell,[0,0,-.13],[.28,.28,.28]);
  else {rod(tail,kind===3?shell:accent,[0,0,0],[0,.3,-.45],.11);rod(tail,shell,[0,.3,-.45],[0,.68,-.65],.095);ell(tail,kind===3?cream:glow,[0,.68,-.65],[.12,.12,.12]);}
  // Preserve the original hidden morph mesh as the expression control source.
  const source=originals.find(o=>o.morphTargetDictionary);
  for(const {g,bone} of Object.values(groups)){model.updateMatrixWorld(true);if(!bone)throw new Error('Missing attachment bone');bone.attach(g);}
  const initialEyes=eyes.map(e=>e.scale.clone());
  return {parts:Object.keys(groups).length,update(time){
    const morph=n=>source?.morphTargetInfluences[source.morphTargetDictionary[n]]||0;
    const angry=morph('Angry'),sad=morph('Sad'),surprise=morph('Surprised');
    eyes.forEach((e,i)=>{e.scale.copy(initialEyes[i]);e.scale.y*=1+surprise*.45-angry*.45-sad*.15;});
    brows.forEach((b,i)=>b.rotation.z=(i%2===0?1:-1)*(angry*-.4+sad*.3));
    tail.rotation.z=Math.sin(time*(kind===3?5:2.5))*(kind===3?.22:.09);
  }};
}
