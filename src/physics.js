export const RADIUS = .24;
export const LIMIT = 4.65;
export const levels = [
  {name:'Warm werden', start:[-3.8,3.8],goal:[3.8,-3.8],holes:[[-1.6,2.4,.53],[1.2,1.3,.57],[-2,-.8,.57],[2.5,-1.3,.55],[-.1,-3,.5]],walls:[[-.9,.8,3.5,.18],[1.9,-2.5,.18,2]],rings:[[-3.4,.8],[.1,-1.5],[3.6,.2]]},
  {name:'Nerven behalten',start:[-3.8,3.8],goal:[3.8,-3.8],holes:[[-2.2,2.5,.6],[.1,3,.55],[2.4,1.7,.64],[-3,-.4,.55],[-.3,-.8,.6],[1.8,-2.8,.62],[-2.7,-3.2,.6]],walls:[[-.5,1.3,3,.18],[1.3,-.7,.18,2.1],[-1.6,-2,.18,1.8]],rings:[[-3.6,1],[.1,.1],[3.5,-.9]]},
  {name:'Bloß nicht zittern',start:[-3.8,3.8],goal:[3.8,-3.8],holes:[[-2.4,2.8,.65],[-.2,3.4,.6],[2.7,2.8,.65],[-3.1,.4,.7],[.2,.4,.68],[3,-.6,.64],[-2.6,-2.9,.7],[.2,-2.5,.7],[2,-3.5,.6]],walls:[[-1.1,1.2,2.4,.18],[1.5,1.1,.18,2.4],[-1.3,-1.4,.18,1.9]],rings:[[-1.3,3.7],[-.9,-.4],[3.9,1.3]]},
];
export function newBall(level){return {x:level.start[0],z:level.start[1],vx:0,vz:0};}
// Fixed 120 Hz steps in the caller avoid tunnelling and frame-rate dependence.
export function step(ball,input,level,dt){
  ball.vx=(ball.vx+input.x*7*dt)*Math.exp(-1.25*dt);
  ball.vz=(ball.vz+input.y*7*dt)*Math.exp(-1.25*dt);
  const speed=Math.hypot(ball.vx,ball.vz);if(speed>4){ball.vx*=4/speed;ball.vz*=4/speed;}
  ball.x+=ball.vx*dt;ball.z+=ball.vz*dt;
  let impact=0;
  for(const axis of ['x','z']){const v=axis==='x'?'vx':'vz';if(Math.abs(ball[axis])>LIMIT-RADIUS){ball[axis]=Math.sign(ball[axis])*(LIMIT-RADIUS);impact=Math.max(impact,Math.abs(ball[v]));ball[v]*=-.45;}}
  for(const [x,z,w,h] of level.walls){
    const dx=ball.x-x,dz=ball.z-z,px=w/2+RADIUS-Math.abs(dx),pz=h/2+RADIUS-Math.abs(dz);
    if(px>0&&pz>0){if(px<pz){ball.x+=Math.sign(dx||1)*px;impact=Math.max(impact,Math.abs(ball.vx));ball.vx*=-.4;}else{ball.z+=Math.sign(dz||1)*pz;impact=Math.max(impact,Math.abs(ball.vz));ball.vz*=-.4;}}
  }
  const hole=level.holes.find(([x,z,r])=>Math.hypot(ball.x-x,ball.z-z)<r-RADIUS*.4);
  return {hole,impact};
}
