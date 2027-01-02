export const MOCK_ORDER = [1,0,2,5,6,4,3,7,8,9,10];
export const MOCK_NAMES = ['Hollow','Harbour Town','Serenity','Skyline','Hero’s Shore','Deeproot','Wyrmspire','Warmtower','Practice Slope','Starfall','Ironshaft'];
// GENERATED FILE — DO NOT EDIT BY HAND.
//
// Source: docs/design/mockups/2027-01-01-level-mockups.html
// Regenerate: node tools/extract-mock-scene.mjs
//
// The mock-up's OWN level drawing code, copied verbatim: the theme table,
// the drawing helpers, the level table and every later revision of it
// (V2, V3, V4). The game's levels are rendered by THIS code, so the game
// is the mock-up rather than a re-implementation of it.

let g = null;

export function createMockRuntime({ createCanvas }) {
  const W = 1280;
  const H = 720;
  const K = "#140806";
  const TAU = Math.PI * 2;
const T=[
 {
  "level": "Sunset dock",
  "shadow": "#ffd978",
  "sky": "#8d6f8f,#e8805a 55%,#ffb054 79%,#b9472f 80%,#6e2420",
  "sun": "#ffe27a",
  "hills": "#6b2a26",
  "shadowOffset": [
   2.5,
   -2.5
  ]
 },
 {
  "level": "Moonlit jungle",
  "shadow": "#6ff0e0",
  "sky": "#0d1d3f,#1d4a63 55%,#3f8f8a 79%,#1f5450 80%,#0f2c30",
  "sun": "#e8fbff",
  "hills": "#123a3c",
  "shadowOffset": [
   2.5,
   -2.5
  ]
 },
 {
  "level": "Glacier",
  "shadow": "#ffffff",
  "sky": "#5f8fc4,#a9d3ea 55%,#e9f8ff 79%,#9cc4dc 80%,#6b93b3",
  "sun": "#ffffff",
  "hills": "#6f9bc0",
  "shadowOffset": [
   2.5,
   -2.5
  ]
 },
 {
  "level": "Lava cavern",
  "shadow": "#ff5a1f",
  "sky": "#1b0710,#4a0f16 55%,#a32a12 79%,#ff7a18 80%,#7a1d0c",
  "sun": "#ffb020",
  "hills": "#2d0a0c",
  "shadowOffset": [
   2.5,
   -2.5
  ]
 },
 {
  "level": "Toxic swamp",
  "shadow": "#d4ff3d",
  "sky": "#1f2a22,#55702e 55%,#b9c94a 79%,#56702a 80%,#27361c",
  "sun": "#efff9a",
  "hills": "#2c3d20",
  "shadowOffset": [
   2.5,
   -2.5
  ]
 },
 {
  "level": "Neon dusk",
  "shadow": "#ff4fd8",
  "sky": "#1a0b33,#57207a 55%,#d9468f 79%,#3b1457 80%,#1d0a30",
  "sun": "#ff9ad5",
  "hills": "#2a0f45",
  "shadowOffset": [
   2.5,
   -2.5
  ]
 }
]
let R;const seed=n=>{let a=n;R=()=>(a=(a*16807)%2147483647)/2147483647};
const poly=(x,p,col)=>{x.fillStyle=col;x.beginPath();p.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));x.fill()};
const rect=(x,a,b,w,h,col)=>{x.fillStyle=col;x.fillRect(a,b,w,h)};
const dot=(x,a,b,r,col)=>{x.fillStyle=col;x.beginPath();x.arc(a,b,r,0,TAU);x.fill()};
const line=(x,p,w,col)=>{x.strokeStyle=col;x.lineWidth=w;x.lineCap='round';x.beginPath();x.moveTo(p[0],p[1]);p.length>6?x.bezierCurveTo(...p.slice(2)):x.quadraticCurveTo(...p.slice(2));x.stroke()};
const glow=(x,a,b,r,col,al=1)=>{const q=x.createRadialGradient(a,b,0,a,b,r);q.addColorStop(0,col);q.addColorStop(1,col+'00');x.save();x.globalAlpha*=al;rect(x,a-r,b-r,2*r,2*r,q);x.restore()};
const ridge=(x,y,amp,step,col)=>{const p=[[-240,H]];for(let a=-240;a<=1520;a+=step)p.push([a,y-R()*amp]);p.push([1520,H]);poly(x,p,col)};
const leaf=(x,a,b,len,ang,col)=>{x.save();x.translate(a,b);x.rotate(ang);line(x,[0,0,len*.5,-len*.28,len,len*.1],9,col);for(let i=1;i<18;i++){const u=i/18,px=u*len,py=-len*.56*u*(1-u)+len*.1*u*u,z=Math.sin(u*2.8+.3)*len*.2;for(const d of[-1,1])poly(x,[[px-14,py],[px+z*.5,py+d*z*.7],[px+z,py+d*z],[px+16,py]],col)}x.restore()};
const motes=(t,n,col,vx,vy,r,al=1)=>{seed(99+n);g.globalAlpha=al;for(let i=0;i<n;i++){const s=.4+R(),a=((R()*1400+t*vx*s)%1400+1400)%1400-60,b=((R()*760+t*vy*s)%760+760)%760-20;dot(g,a+Math.sin(t+i)*9,b,r*s,col)}g.globalAlpha=1};
// each level: far, mid = baked; live = animated (between far and terrain); front = baked frame; air = particles
const L=[
{maps:'Hollow, Hero’s Shore',sun:[900,520,75],
far(x){ridge(x,560,40,90,'#8b3c3a');for(const a of[120,330,1050]){rect(x,a,330,14,240,'#8b3c3a');rect(x,a-40,330,190,12,'#8b3c3a');line(x,[a+7,270,a+60,300,a+150,336],4,'#8b3c3a');line(x,[a+7,270,a-20,300,a-40,336],4,'#8b3c3a')}},
mid(x){const k='#4a1c22';rect(x,-240,515,1760,210,'#8a3128');for(const a of[250,720,1150]){poly(x,[[a-95,495],[a+100,495],[a+70,540],[a-65,540]],k);rect(x,a-4,300,8,200,k);line(x,[a,305,a+55,390,a+75,485],3,k);line(x,[a,305,a-50,400,a-85,492],3,k);poly(x,[[a+6,330],[a+58,455],[a+6,470]],k);rect(x,a-45,470,55,27,k)}rect(x,420,60,18,480,k);rect(x,370,82,300,14,k);line(x,[429,30,520,50,660,82],3,k);line(x,[429,30,400,50,372,82],3,k);rect(x,422,30,12,55,k)},
live(t,p){g.save();g.globalCompositeOperation='lighter';for(let i=0;i<7;i++){const a=-.2+i*.55+Math.sin(t*.15+i)*.08;poly(g,[[900+p(.1),520],[900+p(.1)+Math.cos(a+3.14)*1100,520+Math.sin(a+3.14)*1100],[900+p(.1)+Math.cos(a+3.24)*1100,520+Math.sin(a+3.24)*1100]],'#ffd97812')}g.restore();
for(let i=0;i<34;i++){const y=522+i*4;rect(g,900+p(.2)-60-i*3+Math.sin(t*2+i*1.7)*22,y,120+i*6-R()*30,2,'#ffe27a55')}
const q=p(.4),s=Math.sin(t*.9)*.16;line(g,[610+q,94,610+q,160,610+q+s*120,270],3,'#4a1c22');rect(g,580+q+s*120,270,62,42,'#4a1c22');
for(let i=0;i<5;i++){const a=(t*35+i*90)%1500-100+p(.25),b=170+i*22+Math.sin(t+i)*20,f=Math.sin(t*5+i)*9;line(g,[a-16,b-f,a-6,b-6,a,b],3,'#4a1c22');line(g,[a,b,a+6,b-6,a+16,b-f],3,'#4a1c22')}},
front(x){line(x,[-200,20,300,150,700,-10],9,K);line(x,[600,-10,1000,130,1480,10],7,K);rect(x,1400,0,60,H,K);for(let y=60;y<700;y+=38)rect(x,1394,y,72,8,K)},
swing:[[330,150,74],[960,140,66]],
prop(x,a,y,i){if(i%9<1){rect(x,a,y-26,9,30,K);dot(x,a+4,y-26,7,K)}else if(i%9<5)rect(x,a,y-4,9,3,K)},air:t=>motes(t,40,'#ffe6c4',12,-6,1.6,.6),
text:['Harbor at golden hour: two depths of cranes and moored boats.','The reflection shimmers, a cargo crate swings and gulls cross.','Ropes and a piling frame the view; lanterns sway from the cables.','The warm gold drop shadow and the low sun make this the clearest read. Use it as the baseline map.']},
{maps:'Harbour Town',sun:[330,190,70],
far(x){ridge(x,500,130,70,'#1a4a50');for(let a=-200;a<1500;a+=85)dot(x,a,470+R()*50,40+R()*40,'#1a4a50')},
mid(x){const k='#0e2b30';for(const a of[90,540,1140]){poly(x,[[a-70,640],[a-5,520],[a+5,60],[a+45,60],[a+55,520],[a+130,640]],k);line(x,[a+20,230,a+80,180,a+150,150],14,k)}for(let a=-220;a<1500;a+=46)dot(x,a,R()*70,45+R()*50,k);
poly(x,[[760,650],[775,400],[800,385],[800,330],[835,345],[860,300],[885,335],[910,300],[935,345],[970,330],[970,385],[995,400],[1010,650]],k);const m='#1f5450';rect(x,795,392,180,16,m);poly(x,[[872,408],[898,408],[912,482],[858,482]],m);rect(x,830,505,110,13,m);line(x,[960,340,940,370,968,390],3,m);for(let i=0;i<14;i++)dot(x,780+R()*220,382+R()*10,4+R()*7,'#2c6a58')},
live(t,p){const q=p(.4);for(const[a,b]of[[840,432],[930,432]]){glow(g,a+q,b,40,'#6ff0e0',.45+.3*Math.sin(t*.7));rect(g,a+q-17,b-5,34,9,'#8ff8ea')}
for(let i=0;i<11;i++){const a=60+i*125+q,l=140+(i*67)%200,s=Math.sin(t*.8+i)*30;line(g,[a,0,a+s*.3,l*.6,a+s,l],3,'#0e2b30')}
if(t%7<5.5)for(const a of[200,218])dot(g,a+q,520,3,'#d8fff5');glow(g,330+p(.05),190,220,'#e8fbff',.25)},
front(x){leaf(x,-30,690,330,-1.05,K);leaf(x,-30,720,300,-.35,K);leaf(x,1310,690,350,-2.1,K);leaf(x,1310,720,290,-2.85,K);leaf(x,-20,0,270,.55,K);leaf(x,1300,0,300,2.55,K)},
prop(x,a,y,i){if(i%3==0)for(let j=-2;j<3;j++)line(x,[a,y+3,a+j*5,y-12,a+j*11,y-10-R()*12],2.5,K)},
air(t){for(let i=0;i<34;i++){const a=(i*197+Math.sin(t*.4+i)*70)%1280,b=300+(i*83)%320+Math.cos(t*.6+i)*30,o=Math.max(0,Math.sin(t*1.5+i*2));glow(g,a,b,14,'#d4ff8a',o*.8);dot(g,a,b,1.6,'#efffc0')}},
text:['Moonlit canopy with a half-buried stone idol.','The idol’s eyes wake and dim, vines sway, fireflies pulse and a pair of eyes blinks in the brush.','Oversized fern fronds in all four corners give the deepest sense of looking through the jungle.','Cyan drop shadow against deep teal. Fireflies stay above the ground line and well below shot brightness.']},
{maps:'Serenity, Practice Slope',sun:[1040,170,42],
far(x){ridge(x,520,250,110,'#8fb6d4')},
mid(x){ridge(x,590,90,90,'#5c8cb4');poly(x,[[190,610],[215,385],[330,340],[520,355],[660,420],[690,610]],'#cfeaf8');const k='#2f5578';x.fillStyle=k;x.beginPath();x.moveTo(250,465);x.bezierCurveTo(250,385,420,375,520,440);x.quadraticCurveTo(565,465,600,440);x.lineTo(645,395);x.quadraticCurveTo(625,440,655,478);x.quadraticCurveTo(610,465,590,478);x.bezierCurveTo(500,540,270,545,250,465);x.fill();poly(x,[[370,505],[420,570],[440,505]],k);dot(x,295,458,6,'#e9f8ff');line(x,[255,485,320,505,400,495],3,'#cfeaf8');poly(x,[[215,385],[330,340],[300,600]],'#ffffff44');poly(x,[[520,355],[660,420],[600,600]],'#ffffff33');for(const a of[880,960,1150]){const y=260+R()*90;poly(x,[[a,620],[a+35,y],[a+80,620]],'#6f9bc0');poly(x,[[a+35,y],[a+80,620],[a+40,620]],'#5c8cb4')}},
live(t,p){const A=this.au||(this.au=document.createElement('canvas'));A.width=160;A.height=50;const x=A.getContext('2d');['#2fe8a8','#5ac8ff','#a98bff'].forEach((col,j)=>{for(let a=0;a<160;a++){const y=4+j*6+Math.sin(a*.05+t*.35+j)*6,q=x.createLinearGradient(0,y,0,y+24);q.addColorStop(0,col+'00');q.addColorStop(.25,col+'66');q.addColorStop(1,col+'00');rect(x,a,y,1,24+6*Math.sin(a*.3+t),q)}});g.drawImage(A,p(.05)-80,30,1440,360);
const s=(t%6)/1.5;if(s<1){g.save();g.globalAlpha=Math.sin(s*3.14)*.7;poly(g,[[260+s*330+p(.4),360],[290+s*330+p(.4),360],[240+s*330+p(.4),590],[210+s*330+p(.4),590]],'#ffffff77');g.restore()}},
front(x){rect(x,-240,0,1760,14,K);for(let a=-200;a<1480;a+=22+R()*48){const edge=a<170||a>1110,w=14+R()*22;if(R()<.75)poly(x,[[a,10],[a+w,10],[a+w*.45,(edge?80+R()*160:22+R()*55)]],K)}poly(x,[[-200,720],[-200,450],[-20,520],[10,590],[60,610],[95,720]],K);poly(x,[[1480,720],[1480,400],[1300,500],[1265,590],[1220,610],[1190,720]],K)},
prop(x,a,y,i){if(i%7==0){poly(x,[[a-7,y+4],[a+2,y-28-R()*18],[a+9,y+4]],K)}},air:t=>{motes(t,90,'#ffffff',20,35,1.4,.8);motes(t,25,'#ffffff',45,80,3.2,.7)},
text:['Ice shelf with a whale frozen inside the middle-distance glacier.','Aurora ribbons roll, a glint sweeps across the ice over the whale, and snow falls at two depths.','Icicles hang from the top, longest at the edges.','White drop shadow on a pale sky is the weakest contrast of the set. Keep mobiles below the horizon line and darken the sky behind them if testing shows loss.']},
{maps:'Wyrmspire, Warmtower',sun:[640,610,90],
far(x){ridge(x,430,200,60,'#4a1014');for(const a of[260,990])rect(x,a,180,34,420,'#ff7a18')},
mid(x){const k='#2d0a0c';for(let a=-200;a<1480;a+=150){const w=50+R()*50;poly(x,[[a,0],[a+w,0],[a+w/2,120+R()*200]],k)}for(const a of[100,460,830,1190]){rect(x,a,330,70,300,k);rect(x,a-15,315,100,24,k)}rect(x,100,370,800,16,k);for(const a of[260,990])poly(x,[[a-45,0],[a+80,0],[a+62,150],[a+45,190],[a-8,190],[a-28,130]],'#1b0710')},
live(t,p){const q=p(.15);for(const a of[260,990]){poly(g,[[a+q+2,186],[a+q+34,186],[a+q+44,590],[a+q-8,590]],'#ff7a18');for(let i=0;i<14;i++)rect(g,a+q+5+(i*11)%24,188+(t*140+i*53)%370,4,32,'#ffd04a');glow(g,a+17+q,184,45,'#ffb020');glow(g,a+17+q,570,150,'#ffb020',.85)}
for(let i=0;i<10;i++){const u=(t*.35+i*.37)%1,a=(i*211)%1280+p(.3);g.globalAlpha=1-u;dot(g,a,620,Math.sin(u*3.14)*12,'#ffb020');g.globalAlpha=1}
const s=Math.sin(t*.7)*.12,b=p(.4)+700;g.save();g.translate(b,0);g.rotate(s);for(let y=0;y<220;y+=16)rect(g,y%32?-3:-6,y,y%32?6:12,13,'#1b0710');g.strokeStyle='#1b0710';g.lineWidth=5;for(let a=-34;a<=34;a+=17){g.beginPath();g.moveTo(0,220);g.quadraticCurveTo(a*1.6,240,a,310);g.stroke()}rect(g,-40,306,80,9,'#1b0710');g.restore();glow(g,640,720,700,'#ff5a1f',.18+.07*Math.sin(t*2))},
front(x){for(const[a,l]of[[-180,330],[-70,200],[60,100],[1190,130],[1300,260],[1400,380]])poly(x,[[a-70,0],[a+80,0],[a+5,l]],K);poly(x,[[-200,720],[-200,500],[-90,560],[10,720]],K);poly(x,[[1480,720],[1480,470],[1360,590],[1270,720]],K)},
prop(x,a,y,i){if(i%5==0)poly(x,[[a-6,y+4],[a,y-10-R()*16],[a+10,y+4]],K)},air:t=>motes(t,70,'#ffb020',8,-55,2,.9),
text:['Ruined forge hall inside a volcano, lit from below.','Two lava sheets pour from rock spouts into a lake, a hanging cage swings and embers rise.','Heavy stalactites and boulders make this the tightest, most enclosed frame.','Orange under-light and drop shadow. The cavern ceiling is scenery only, so high-angle shots must pass through it freely.']},
{maps:'Deeproot, Ironshaft',sun:[880,230,60],
far(x){ridge(x,500,60,40,'#46602c');for(let a=-180;a<1500;a+=110){rect(x,a,300+R()*100,14,300,'#46602c')}},
mid(x){const k='#2c3d20';for(const a of[140,640,1100]){poly(x,[[a-20,520],[a,200],[a+22,200],[a+50,520]],k);for(let i=-3;i<4;i++)line(x,[a+15,470,a+i*40,500,a+i*55,660],12,k);for(let i=0;i<5;i++)line(x,[a+10,230+i*30,a+(i%2?90:-90),200+i*20,a+(i%2?150:-140),110+i*40],8,k)}poly(x,[[1150,640],[1170,330],[1260,300],[1500,320],[1500,640]],k);rect(x,850,385,330,46,k);for(const a of[850,960,1090])rect(x,a,378,18,60,k);for(const a of[965,1095])rect(x,a+3,430,10,220,k);for(let a=-220;a<1500;a+=60)dot(x,a,R()*30,30+R()*40,k)},
live(t,p){const q=p(.4);g.globalAlpha=.7;poly(g,[[852+q,398],[864+q,398],[842+q,610],[822+q,610]],'#b9e03a');g.globalAlpha=1;for(let i=0;i<5;i++){const u=(t*.8+i*.2)%1;dot(g,852+q-u*24,398+u*210,4,'#efff9a')}glow(g,832+q,560,70,'#d4ff3d',.6);
for(const[a,b,n]of[[330,330,0],[510,420,2],[60,390,4]]){const y=b+Math.sin(t+n)*12;line(g,[a+q,0,a+q-30,b/2,a+q,y],3,'#2c3d20');glow(g,a+q,y+18,60,'#d4ff3d',.35+.2*Math.sin(t*2+n));poly(g,[[a+q-14,y],[a+q+14,y],[a+q+8,y+34],[a+q-8,y+34]],'#2c3d20');dot(g,a+q,y+15,5,'#efff9a')}
for(let j=0;j<3;j++)for(let i=0;i<9;i++){g.globalAlpha=.07;dot(g,((i*190+t*(12+j*9))%1700)-200,540+j*50,90,'#b9c94a');g.globalAlpha=1}},
front(x){for(const d of[1,-1]){x.save();x.translate(d>0?0:1280,0);x.scale(d,1);poly(x,[[-240,0],[60,0],[35,130],[55,330],[30,520],[75,640],[170,720],[-240,720]],K);line(x,[30,190,110,150,150,90,240,75],16,K);line(x,[45,420,100,400,125,350],9,K);for(const a of[90,200,260])line(x,[a,75,a-8,130,a+4,150+a*.3],3,K);for(let a=60;a<230;a+=17)line(x,[a,720,a+6,660,a+R()*50-25,590+R()*70],6,K);x.restore()}},
prop(x,a,y,i){if(i%4==0){line(x,[a,y+3,a,y-14,a+R()*14-7,y-26-R()*14],2.5,K);if(i%8==0)rect(x,a-3,y-34,6,14,K)}},
air(t){motes(t,30,'#d4ff3d',5,-22,2.6,.45)},
text:['Drowned mangroves and a rusted outflow pipe.','Lantern pods bob and glow, the pipe pours and fog drifts.','Twisted roots and reeds frame the sides and leave the top center open.','Acid-green shadow. Keep fog behind the terrain so it never hides a mobile. Ironshaft could push the pipework further.']},
{maps:'Skyline, Starfall',sun:[640,470,130],
far(x){for(let a=-220;a<1500;a+=62){const y=300+R()*200;rect(x,a,y,54,H,'#4a1c68');if(R()<.4)rect(x,a+25,y-50,4,50,'#4a1c68')}},
mid(x){for(let a=-200;a<1500;a+=130){const y=390+R()*160;rect(x,a,y,100,H,'#2a0f45');rect(x,a+20,y-28,60,28,'#2a0f45')}},
live(t,p){const q=p(.4);for(let i=0;i<5;i++)rect(g,500+p(.05),440+i*22+(t*4)%22,300,3+i,'#57207a');seed(5);for(let i=0;i<110;i++){const a=R()*1500-100+q,b=560+R()*100,ph=R()*9;if(Math.sin(t*.4+ph)>-.3)rect(g,a,b,6,9,i%5?'#ffb0d8':'#8ff3ff')}
rect(g,-60,505,1400,9,'#1d0a30');const m=(t*190)%2600-500+q;for(let i=0;i<4;i++){rect(g,m+i*96,478,90,27,'#1d0a30');rect(g,m+i*96+10,485,68,6,'#ffd9f0')}
rect(g,205+q,412,10,240,'#1d0a30');for(let a=80;a<1400;a+=260)rect(g,a+q,510,14,150,'#1d0a30');g.strokeStyle='#ff4fd8';g.lineWidth=5;g.globalAlpha=t%5<.12?.2:.75;g.beginPath();g.arc(210+q,360,55,0,TAU);g.stroke();glow(g,210+q,360,120,'#ff4fd8',.3);g.globalAlpha=1;
const s=(t%4)/.7;if(s<1)line(g,[1100-s*500,40+s*200,1140-s*500,24+s*200,1180-s*500,8+s*200],3,'#ffe6f6')},
front(x){for(let i=0;i<4;i++)line(x,[-200,20+i*38,500,150+i*42,1480,-10+i*30],4,K);rect(x,1244,200,16,520,K);line(x,[1252,215,1240,165,1175,180],11,K);poly(x,[[1150,180],[1200,180],[1188,205],[1162,205]],K);poly(x,[[1228,720],[1238,650],[1266,650],[1280,720]],K)},
swing:[[420,110,86]],
prop(x,a,y,i){if(i%6<1){rect(x,a,y-22,3,25,K);dot(x,a+1,y-22,3,K)}else rect(x,a,y-12,10,2,K)},air:t=>motes(t,28,'#ff9ad5',-18,9,1.5,.7),
text:['Rooftops against a striped retro sun.','Windows switch on and off, a monorail crosses, a billboard sign stutters and a star falls.','Sagging cables, a fire-escape mast and a street lamp.','Magenta shadow. Pink and cyan scenery competes with Sable, Vesper and Zephyr, so dim the windows if playtests confuse them.']}];

// ===== V2 art. Object.assign blocks override the v1 layers above. =====
const ORDER=MOCK_ORDER,NAMES=MOCK_NAMES;
const arc=(x,a,b,r,w,col,s=0,e=TAU)=>{x.strokeStyle=col;x.lineWidth=w;x.beginPath();x.arc(a,b,r,s,e);x.stroke()};
const boat=(x,a,y,s,sail,col)=>{poly(x,[[a-80*s,y-22*s],[a+95*s,y-30*s],[a+62*s,y+8*s],[a-58*s,y+8*s]],col);rect(x,a,y-190*s,5*s,170*s,col);if(sail){poly(x,[[a+9*s,y-182*s],[a+78*s,y-48*s],[a+9*s,y-48*s]],col);poly(x,[[a-5*s,y-165*s],[a-62*s,y-42*s],[a-5*s,y-42*s]],col)}else for(const v of[150,105])rect(x,a-40*s,y-v*s,85*s,9*s,col)};
// Harbour Town: varied boats, lighthouse, cargo hangs from a real jib
Object.assign(L[0],{mid(x){const k='#4a1c22';rect(x,-240,515,1760,210,'#8a3128');poly(x,[[-240,540],[-240,480],[200,495],[250,540]],k);poly(x,[[55,490],[72,270],[108,270],[125,492]],k);rect(x,62,245,56,28,k);poly(x,[[60,245],[90,215],[120,245]],k);rect(x,78,251,24,16,'#ffe27a');boat(x,360,528,1.1,1,k);boat(x,800,515,.65,0,k);boat(x,1180,540,1.3,0,k);
rect(x,560,140,16,400,k);rect(x,470,150,330,12,k);rect(x,478,162,46,30,k);line(x,[568,90,640,110,795,150],3,k);line(x,[568,90,530,110,478,150],3,k);rect(x,565,90,6,55,k);for(let y=170;y<500;y+=34)line(x,[560,y,568,y+17,576,y+34],2,k)},
live(t,p){this.v1(t,p)},v1(t,p){for(let i=0;i<30;i++)rect(g,840-i*3+p(.2)+Math.sin(t*2+i)*20,522+i*4,120+i*6,2,'#ffe27a55');const q=p(.4),s=Math.sin(t*.9)*14;line(g,[770+q,162,770+q,220,770+q+s,285],3,'#4a1c22');rect(g,740+q+s,285,60,40,'#4a1c22');for(let i=0;i<5;i++){const a=(t*35+i*90)%1500-100,b=190+i*22,f=Math.sin(t*5+i)*9;line(g,[a-16,b-f,a-6,b-6,a,b],3,'#4a1c22');line(g,[a,b,a+6,b-6,a+16,b-f],3,'#4a1c22')}}});
// Hollow: rooted trees, carved head seated on a temple stair
Object.assign(L[1],{mid(x){const k='#0e2b30',m='#1f5450';for(const a of[90,520,1190]){poly(x,[[a-75,660],[a-8,520],[a,40],[a+44,40],[a+56,520],[a+125,660]],k);line(x,[a+20,240,a+90,170,a+170,165],18,k);line(x,[a+15,170,a-50,110,a-130,115],14,k)}for(let a=-220;a<1500;a+=40)dot(x,a,R()*55,40+R()*55,k);
for(let i=0;i<3;i++)rect(x,740-i*30,515+i*40,290+i*60,45,i%2?k:'#123a3c');poly(x,[[800,520],[780,380],[815,305],[885,285],[955,305],[990,380],[970,520]],k);poly(x,[[802,372],[885,358],[968,372],[962,392],[885,380],[808,392]],m);poly(x,[[870,385],[900,385],[912,455],[858,455]],m);line(x,[835,482,885,470,935,482],9,m);line(x,[915,290,900,330,935,365],3,m);line(x,[800,340,830,300,880,300],7,'#2c6a58');line(x,[830,300,815,350,825,440],5,'#2c6a58');for(let i=0;i<20;i++)dot(x,800+R()*110,300+R()*30,4+R()*7,'#2c6a58')}});
// Serenity: whale frozen INSIDE a berg; icicles only under corner overhangs
Object.assign(L[2],{mid(x){ridge(x,590,90,90,'#5c8cb4');poly(x,[[170,640],[200,400],[300,320],[420,345],[520,300],[650,400],[720,640]],'#cfeaf8');x.globalAlpha=.5;const k='#2f5578';x.fillStyle=k;x.beginPath();x.moveTo(250,450);x.bezierCurveTo(260,385,420,385,530,440);x.lineTo(630,385);x.quadraticCurveTo(605,440,645,480);x.lineTo(540,462);x.bezierCurveTo(450,525,270,520,250,450);x.fill();x.globalAlpha=1;dot(x,295,445,5,'#e9f8ff');poly(x,[[200,400],[300,320],[330,640],[170,640]],'#ffffff55');poly(x,[[520,300],[650,400],[720,640],[590,640]],'#ffffff44');line(x,[420,345,390,420,440,520],2,'#ffffff');line(x,[520,300,560,380,540,440],2,'#ffffff');for(const[a,y]of[[880,330],[960,260],[1120,300]]){poly(x,[[a,640],[a+40,y],[a+95,640]],'#6f9bc0');poly(x,[[a+40,y],[a+95,640],[a+45,640]],'#5c8cb4')}},
front(x){for(const d of[1,-1]){x.save();x.translate(d>0?0:1280,0);x.scale(d,1);poly(x,[[-240,0],[330,0],[250,34],[120,55],[40,120],[-240,170]],K);for(let a=-20;a<270;a+=24){const y=a<50?105:a<130?50:28;poly(x,[[a,y-12],[a+18,y-12],[a+8,y+25+R()*55]],K)}x.restore()}poly(x,[[-200,720],[-200,450],[-20,520],[60,610],[95,720]],K);poly(x,[[1480,720],[1480,400],[1300,500],[1220,610],[1190,720]],K)}});
// Wyrmspire: coiled spire behind, meandering falls into a lake, cage has a stalactite
Object.assign(L[3],{far(x){ridge(x,450,150,60,'#4a1014');const c='#5e1a16';poly(x,[[540,640],[625,130],[655,130],[740,640]],c);for(let i=0;i<5;i++)line(x,[590-i*14,230+i*75,640,290+i*75,690+i*14,220+i*75],20,c);poly(x,[[625,140],[690,105],[735,125],[690,135],[720,160],[650,165]],c)},
mid(x){const k='#2d0a0c';for(let a=-200;a<1480;a+=150){const w=50+R()*50;poly(x,[[a,0],[a+w,0],[a+w/2,80+R()*150]],k)}poly(x,[[650,0],[760,0],[708,140]],k);for(const a of[100,460,830,1190]){poly(x,[[a-20,640],[a,330],[a+20,345],[a+45,300],[a+70,335],[a+90,640]],k)}for(const a of[250,990])poly(x,[[a-55,0],[a+95,0],[a+75,150],[a+50,200],[a+35,175],[a+5,175],[a-10,200],[a-35,130]],'#1b0710')},
live(t,p){const q=p(.4);for(const a of[250,990]){for(let y=180;y<600;y+=12){const w=30+(y-180)*.06,o=Math.sin(y*.03-t*4)*5;rect(g,a+20+q-w/2+o,y,w,14,'#ff7a18');if((y/12+Math.floor(t*9))%4<1)rect(g,a+14+q+o,y,9,14,'#ffd04a')}glow(g,a+20+q,590,140,'#ffb020',.9)}rect(g,-60,590,1400,130,'#c8400f');for(let i=0;i<12;i++)rect(g,(i*137+t*20)%1400-60,600+i%4*18,60,4,'#ffd04a');
const b=700+q,s=Math.sin(t*.7)*12;line(g,[b,135,b,180,b+s,240],4,'#1b0710');for(let a=-28;a<=28;a+=14)line(g,[b+s,240,b+s+a*1.5,255,b+s+a,315],4,'#1b0710');rect(g,b+s-34,312,68,8,'#1b0710')}});
// Deeproot: lanterns hang from boughs, the pipe drains a stilted tank
const sw4=L[4].mid;Object.assign(L[4],{mid(x){const k='#2c3d20';for(const a of[140,640]){poly(x,[[a-20,560],[a,120],[a+22,120],[a+50,560]],k);for(let i=-3;i<4;i++)line(x,[a+15,470,a+i*40,500,a+i*55,660],12,k)}line(x,[150,200,320,130,470,175],16,k);line(x,[650,210,560,150,430,180],14,k);rect(x,1040,230,220,170,k);poly(x,[[1030,232],[1150,190],[1270,232]],k);for(const a of[1055,1140,1230])rect(x,a,390,14,270,k);for(const y of[265,340])rect(x,1036,y,228,7,'#46602c');rect(x,880,345,170,40,k);for(const a of[885,960])rect(x,a,338,16,54,k);for(let a=-220;a<1500;a+=60)dot(x,a,R()*30,30+R()*40,k)},
live(t,p){const q=p(.4);poly(g,[[882+q,375],[896+q,375],[872+q,620],[848+q,620]],'#b9e03a');glow(g,860+q,590,80,'#d4ff3d',.6);for(const[a,b,y]of[[260,158,300],[360,140,360],[500,165,280]]){const s=Math.sin(t+a)*8;line(g,[a+q,b,a+q,(b+y)/2,a+q+s,y],3,'#2c3d20');glow(g,a+q+s,y+16,55,'#d4ff3d',.5);poly(g,[[a+q+s-13,y],[a+q+s+13,y],[a+q+s+8,y+32],[a+q+s-8,y+32]],'#2c3d20');dot(g,a+q+s,y+14,5,'#efff9a')}for(let i=0;i<27;i++)glow(g,(i*190+t*14)%1700-200,540+i%3*50,90,'#b9c94a',.12)}});
// Skyline: the floating ring becomes a rooftop billboard
const neon=L[5].live;L[5].live=function(t,p){const q=p(.4),o=g.arc;g.arc=()=>{};const gl=glow;neon.call(this,t,p);g.arc=o;const a=150+q;rect(g,a+20,400,8,120,'#1d0a30');rect(g,a+120,400,8,120,'#1d0a30');rect(g,a,300,150,105,'#1d0a30');g.globalAlpha=t%5<.12?.3:1;arc(g,a+55,352,28,5,'#ff4fd8');line(g,[a+95,380,a+115,310,a+135,380],5,'#8ff3ff');g.globalAlpha=1;for(let i=0;i<5;i++)rect(g,505+p(.05),450+i*18,270,3+i,'#3b1457')};
// ===== Five new levels =====
[['Rosewreck shore','#ffc2c8','#3c4a78,#c9708f 55%,#ffc9b0 79%,#2f7d86 80%,#123f4c','#fff0e0'],['Terracotta noon','#ffe9c2','#1f7f8c,#6fc3b8 55%,#f6dfa8 79%,#c77b4a 80%,#7a3f28','#fff6d6'],['Windmill meadow','#fff27a','#3f86e0,#8cc8f4 55%,#f3fbd0 79%,#6fae3e 80%,#356b2a','#fffbe0'],['Starfall crater','#a9b8ff','#03040f,#0d1440 55%,#2d3a7a 79%,#1a1f48 80%,#0a0c22','#dfe6ff'],['Iron headframe','#ff8a7a','#232a31,#4d5a64 55%,#a7b2b4 79%,#3d474e 80%,#1d2328','#f2f0e6']].forEach(([level,shadow,sky,sun])=>T.push({level,shadow,sky,sun,wardenBeam:shadow}));
const puff=(x,a,b,r,col)=>{for(let i=-2;i<3;i++)dot(x,a+i*r*.8,b+Math.abs(i)*r*.2,r*(1-Math.abs(i)*.22),col)};
L.push({sun:[620,480,80],far(x){ridge(x,530,20,120,'#a8607e');poly(x,[[900,540],[990,430],[1080,455],[1170,390],[1300,540]],'#a8607e')},
mid(x){const k='#4d2a48';rect(x,-240,530,1760,200,'#2f7d86');poly(x,[[190,590],[215,440],[265,420],[260,250],[290,240],[300,370],[315,190],[347,190],[345,370],[365,215],[394,222],[375,385],[412,270],[436,285],[400,440],[470,380],[492,400],[420,500],[390,590]],k);line(x,[262,455,320,470,380,450],5,'#a8607e');for(let i=0;i<7;i++)line(x,[830+i*50,600,800+i*55,420+i*12,880+i*48,385+i*22],12,k);line(x,[820,600,1000,560,1200,590],26,k);x.save();x.translate(1000,560);x.rotate(-.22);rect(x,-6,-330,12,340,k);rect(x,-90,-270,180,9,k);poly(x,[[-80,-262],[70,-262],[40,-150],[10,-185],[-30,-130]],k);x.restore()},
live(t,p){for(let j=0;j<5;j++)for(let i=0;i<14;i++){const a=i*110+Math.sin(t+j)*30-60+p(.4),y=545+j*24;line(g,[a,y,a+25,y-7,a+50,y],3,'#ffe6dc66')}},
front(x){for(const a of[-30,1310]){const d=a<0?1:-1;line(x,[a,720,a+30*d,300,a+90*d,90],30,K);for(const r of[-.5,.2,.9,1.9,2.7])leaf(x,a+90*d,90,230,r,K)}},prop(x,a,y,i){if(i%8==0)poly(x,[[a-9,y+3],[a-2,y-9],[a+10,y+3]],K)},air:t=>motes(t,25,'#fff0e0',14,-5,1.5,.6),
maps:'',text:['Dawn over a wrecked sailing ship and its bare ribs.','Foam lines roll in.','Leaning palms frame both sides.','Rose and sea-teal, cool against the dock’s orange.']},
{sun:[960,170,55],far(x){for(let a=-200;a<1500;a+=260){const y=340+R()*130;poly(x,[[a,640],[a+40,y],[a+170,y],[a+220,640]],'#b86f55')}},
mid(x){const k='#7a3f28';for(const[a,y,w]of[[130,330,90],[560,170,130],[940,300,80],[1100,380,110]]){poly(x,[[a,660],[a+12,y],[a+w-12,y],[a+w,660]],k);rect(x,a,y-12,w,16,k);for(let i=0;i<3;i++)rect(x,a+22+i*(w-50)/2,y+18,9,46,'#f6dfa8');for(let i=a;i<a+w;i+=26)rect(x,i,y-30,14,20,k)}for(let a=-200;a<1500;a+=95){const y=500+R()*60;rect(x,a,y,90,220,k);dot(x,a+45,y,30,k)}},
live(t,p){const q=p(.4),a=625+q;glow(g,a,158,70,'#ffb45a',.8+.2*Math.sin(t*5));poly(g,[[a-22,160],[a,105+Math.sin(t*9)*8],[a+22,160]],'#ff8a3d');const b=(t*9+150)%1500-100,y=140+Math.sin(t*.5)*15;puff(g,b,y,24,'#c9573a');line(g,[b-45,y+10,b-20,y+45,b-12,y+58],2,'#7a3f28');line(g,[b+45,y+10,b+20,y+45,b+12,y+58],2,'#7a3f28');rect(g,b-18,y+56,36,18,'#7a3f28')},
front(x){for(const a of[-200,1210]){rect(x,a,0,270,28,K);rect(x,a<0?a:a+240,0,40,720,K)}for(let a=-200;a<1480;a+=1){if(a>330&&a<950)continue;if(a%70==0)poly(x,[[a,20],[a+70,20],[a+35,85]],K)}},prop(x,a,y,i){if(i%11==0){line(x,[a,y,a,y-18,a,y-34],6,K);line(x,[a,y-16,a+12,y-16,a+12,y-28],5,K)}},air:t=>motes(t,45,'#fff0c8',50,3,1.4,.6),
maps:'',text:['A furnace-crowned watchtower over an adobe town.','The beacon flickers and a cargo balloon drifts.','Awning scallops in the corners.','Turquoise and terracotta, the only dry daylight scene.']},
{sun:[230,150,48],far(x){ridge(x,480,90,160,'#8fbf78')},
mid(x){ridge(x,560,50,140,'#5b9a46');for(const[a,y]of[[300,330],[900,260],[1150,390]]){poly(x,[[a-42,620],[a-20,y],[a+20,y],[a+42,620]],'#356b2a');poly(x,[[a-28,y],[a,y-28],[a+28,y]],'#356b2a')}for(let a=-220;a<1500;a+=70)dot(x,a,590+R()*30,25+R()*30,'#356b2a')},
live(t,p){const q=p(.4);for(const[a,y,r]of[[300,330,105],[900,260,140],[1150,390,80]])for(let i=0;i<4;i++){g.save();g.translate(a+q,y);g.rotate(t*.5+i*1.57+a);rect(g,0,-3,r,6,'#356b2a');rect(g,r*.25,3,r*.75,r*.18,'#356b2a');g.restore()}for(let i=0;i<4;i++)puff(g,(i*390+t*7)%1600-150,90+i%2*90,32,'#ffffffaa')},
front(x){for(let a=-200;a<1480;a+=16)if(a<130||a>1150)line(x,[a,720,a+5,660,a+R()*40-20,600+R()*80],6,K);for(const a of[-10,1290]){line(x,[a,0,a,90,a,150],5,K)}line(x,[-10,40,200,110,420,0],3,K);for(let i=1;i<8;i++){const a=i*48,y=52+Math.sin(i/8*3.14)*35-i*3;poly(x,[[a-13,y],[a+13,y],[a,y+30]],K)}},prop(x,a,y,i){if(i%5==0){line(x,[a,y+2,a,y-8,a+2,y-16],2,K);dot(x,a+2,y-18,4,K)}},air:t=>motes(t,30,'#ffffff',18,-8,2,.8),
maps:'',text:['Open hills and windmills: a calm training field.','Sails turn and clouds drift.','Grass tufts and bunting, with the sky left clear.','Bright blue and green with a yellow shadow. Very high readability.']},
{sun:[300,180,95],far(x){for(let i=0;i<220;i++)dot(x,R()*1760-240,R()*450,R()*1.6,'#dfe6ff');ridge(x,470,110,70,'#222b5c')},
mid(x){const k='#141a3c';ridge(x,600,40,80,k);poly(x,[[-240,720],[-240,380],[60,440],[250,640]],k);poly(x,[[1520,720],[1520,360],[1210,460],[1060,640]],k);rect(x,760,400,200,220,k);x.fillStyle=k;x.beginPath();x.arc(860,400,115,3.14,6.29);x.fill();poly(x,[[865,287],[895,292],[900,400],[865,400]],'#5c6ac0');line(x,[880,350,930,300,985,255],22,k);for(const[a,h]of[[360,170],[415,110],[318,90]])poly(x,[[a-28,640],[a-8,640-h-60],[a+18,640-h-20],[a+32,640]],'#5c6ac0')},
live(t,p){dot(g,335+p(.05),160,80,'#0d1440');for(let i=0;i<3;i++){const u=((t+i*1.7)%5)/1.3;if(u<1){const a=1200-i*260-u*420,y=i*60+u*330;line(g,[a,y,a+45,y-35,a+95,y-74],4,'#dfe6ff');glow(g,a,y,22,'#a9b8ff')}}for(const a of[360,415,318])glow(g,a+p(.4),500,60,'#a9b8ff',.3+.2*Math.sin(t+a))},
front(x){for(const d of[1,-1]){x.save();x.translate(d>0?0:1280,0);x.scale(d,1);poly(x,[[-240,0],[170,0],[60,45],[75,110],[-10,180],[15,420],[-30,560],[70,640],[110,720],[-240,720]],K);x.restore()}},prop(x,a,y,i){if(i%9==0)poly(x,[[a-5,y+3],[a+3,y-18],[a+7,y+3]],K)},air:t=>motes(t,30,'#a9b8ff',-10,14,1.3,.7),
maps:'',text:['Observatory inside an impact crater under a crescent moon.','Meteors fall and crystals pulse.','Broken crater rim on both sides.','Near-black navy with periwinkle: the only true night sky.']},
{sun:[700,190,50],far(x){ridge(x,480,70,100,'#606c74');for(const a of[120,190,1090,1180])rect(x,a,250+R()*80,34,400,'#606c74')},
mid(x){const k='#2c353c';ridge(x,600,40,90,k);line(x,[300,640,370,400,420,190],20,k);line(x,[580,640,510,400,460,190],20,k);for(let y=260;y<600;y+=80){const w=(y-190)*.27;line(x,[440-30-w,y,440,y+40,440+30+w,y+80],6,k);rect(x,410-w,y,60+2*w,8,k)}rect(x,380,180,120,18,k);rect(x,850,380,260,260,k);poly(x,[[840,382],[980,310],[1120,382]],k);rect(x,1040,230,42,160,k);for(let a=880;a<1090;a+=55)rect(x,a,420,24,34,'#a7b2b4');line(x,[460,200,700,330,860,390],4,k)},
live(t,p){const q=p(.4);for(const a of[405,475]){arc(g,a+q,165,32,6,'#2c353c');for(let i=0;i<3;i++){const r=t+i*1.05;line(g,[a+q-Math.cos(r)*30,165-Math.sin(r)*30,a+q,165,a+q+Math.cos(r)*30,165+Math.sin(r)*30],3,'#2c353c')}}for(let i=0;i<7;i++){const u=(t*.12+i/7)%1;g.globalAlpha=(1-u)*.6;puff(g,1060+q+u*130,225-u*170,12+u*30,'#7d888e');g.globalAlpha=1}const u=(t*.07)%1,a=460+u*400+q,y=200+u*190+Math.sin(u*3.14)*35;line(g,[a,y,a,y+10,a,y+20],3,'#2c353c');rect(g,a-24,y+20,48,26,'#2c353c');if(t%2<1)glow(g,440+q,130,45,'#ff4a3d')},
front(x){for(const a of[-40,1255]){rect(x,a,0,65,720,K);for(let y=0;y<720;y+=90)line(x,[a,y,a+32,y+45,a+65,y+90],8,K)}rect(x,-240,0,1760,18,K);for(let a=60;a<300;a+=20)arc(x,a,30+a*.1,11,5,K)},prop(x,a,y,i){if(i%6==0){rect(x,a-9,y-3,18,4,K);rect(x,a-6,y-8,3,6,K)}},air:t=>motes(t,40,'#d8dee0',12,28,1.3,.5),
maps:'',text:['Mine headframe and ore works under overcast sky.','Winding wheels turn, an ore bucket travels, smoke rises.','Steel girders and a chain.','Desaturated steel with red signal lamps, unlike the other ten.']});
L.forEach((l,i)=>l.maps=NAMES[ORDER.indexOf(i)]);
// lift hero scenery clear of the real terrain
{const a=L[2].mid;L[2].mid=x=>{x.save();x.translate(0,-105);a(x);x.restore();rect(x,-240,525,1760,200,'#5c8cb4')};const b=L[0].mid;L[0].mid=x=>{x.save();x.translate(0,-55);b(x);x.restore();rect(x,-240,560,1760,170,'#8a3128')}}
{const v=L[0].live.bind(L[0]);L[0].live=(t,p)=>{g.save();g.translate(0,-55);v(t,p);g.restore()}}

// ===== V3: lava spouts, terracotta, meadow, starfall (final versions) =====
const grad=(x,x0,y0,x1,y1,c)=>{const q=x.createLinearGradient(x0,y0,x1,y1);c.forEach((v,i)=>q.addColorStop(i/(c.length-1),v));return q};
const shape=(x,d,col)=>{x.fillStyle=col;x.fill(new Path2D(d))};
const bar=(x,a,b,w,h,col)=>line(x,[a,b,a+w/2,b,a+w,b],h,col);
const cloud=(x,a,b,s,top,low)=>[[45,-30,70],[20,-15,140],[-25,0,230],[15,15,160]].forEach(([dx,dy,w],i)=>bar(x,a+dx*s,b+dy*s,w*s,13*s,i<2?top:low));
// Wyrmspire: rock maw, smooth sheet of lava, streaks that travel DOWN
const old3=L[3].live;L[3].live=(t,p)=>{const q=p(.4);rect(g,-60,590,1400,130,'#c8400f');for(const a of[250,990]){const c=a+20+q;
glow(g,c,185,110,'#ff7a18',.8);shape(g,`M${c-24} 178C${c-18} 230 ${c-26} 420 ${c-48} 600L${c+48} 600C${c+26} 420 ${c+18} 230 ${c+24} 178Z`,grad(g,0,178,0,600,['#ffd45a','#ff8a1c','#e8560f']));
for(let i=0;i<9;i++){const u=(t*.55+i*.23)%1,y=185+u*u*380,dx=((i*37)%30-15)*(1+u);line(g,[c+dx,y,c+dx*1.04,y+14,c+dx*1.08,y+22+u*30],4,'#ffe9a0')}
shape(g,`M${c-75} 60L${c+75} 60L${c+58} 150L${c+38} 196L${c+26} 176Q${c} 156 ${c-26} 176L${c-38} 196L${c-58} 150Z`,'#1b0710');
g.save();g.strokeStyle='#ff8a2a';g.lineWidth=4;g.stroke(new Path2D(`M${c-38} 196L${c-26} 176Q${c} 156 ${c+26} 176L${c+38} 196`));g.restore();glow(g,c,590,140,'#ffb020',.9)}
const b=700+q,w=Math.sin(t*.7)*12;line(g,[b,135,b,180,b+w,240],4,'#1b0710');for(let a=-28;a<=28;a+=14)line(g,[b+w,240,b+w+a*1.5,255,b+w+a,315],4,'#1b0710');rect(g,b+w-34,312,68,8,'#1b0710')};
// Warmtower: striped sun, mesas, domed town, caravan, seen through an adobe arch
Object.assign(L[7],{sun:[960,190,0],
far(x){x.fillStyle=grad(x,0,90,0,330,['#fff6c8','#ff9a5c']);x.beginPath();x.arc(960,210,120,0,TAU);x.fill();for(let i=0;i<6;i++)rect(x,830,215+i*19,260,3+i*1.6,'#7cc0ae');
for(const[a,y,w]of[[-160,300,260],[150,355,170],[700,340,150],[1200,270,280]]){shape(x,`M${a-60} 640L${a} ${y+60}L${a+18} ${y}H${a+w-18}L${a+w} ${y+70}L${a+w+60} 640Z`,grad(x,0,y,0,560,['#b9604c','#e3a676']));for(let i=1;i<5;i++)rect(x,a+5,y+i*24,w-10,3,'#f6c99466')}},
mid(x){const k='#7a3f28',hi='#f2b476';for(const[a,y,w]of[[170,330,66],[590,190,100],[930,345,70]]){shape(x,`M${a-14} 640L${a} ${y}H${a+w}L${a+w+14} 640Z`,k);rect(x,a-10,y-8,w+20,14,k);rect(x,a-10,y-8,w+20,3,hi);shape(x,`M${a} ${y-8}Q${a+w/2} ${y-w*.9} ${a+w} ${y-8}Z`,k);line(x,[a+w/2,y-w*.45,a+w/2,y-w*.6,a+w/2,y-w*.75],3,k);line(x,[a+2,y+8,a-2,y+150,a-10,y+300],3,hi);for(let j=0;j<3;j++)shape(x,`M${a+w/2-8} ${y+60+j*55}v-22a8 8 0 0 1 16 0v22z`,'#ffd98a')}
for(let a=-200;a<1480;a+=105){const y=440+R()*55,w=75+R()*40;rect(x,a,y,w,260,k);rect(x,a,y,w,3,hi);if(R()<.5)shape(x,`M${a+10} ${y}a${w/2-10} ${w/2-16} 0 0 1 ${w-20} 0z`,k);for(let i=a+14;i<a+w-14;i+=24)shape(x,`M${i} ${y+38}v-14a5 5 0 0 1 10 0v14z`,'#ffd98a')}},
live(t,p){const q=p(.4);glow(g,640+q,140,80,'#ffb45a',.8+.2*Math.sin(t*5));shape(g,`M${620+q} 152Q${614+q} 118 ${642+q} ${92+Math.sin(t*9)*7}Q${668+q} 125 ${660+q} 152Z`,'#ff8a3d');
const b=(t*9+330)%1500-100,y=150+Math.sin(t*.5)*12;shape(g,`M${b-42} ${y}C${b-44} ${y-62} ${b+44} ${y-62} ${b+42} ${y}Q${b+25} ${y+28} ${b+10} ${y+46}H${b-10}Q${b-25} ${y+28} ${b-42} ${y}Z`,'#c9573a');for(const d of[-22,0,22])line(g,[b+d*.4,y-46,b+d*1.4,y,b+d*.3,y+45],4,'#f2b476');rect(g,b-11,y+54,22,14,'#7a3f28');
for(let i=0;i<7;i++){const a=(i*150+t*18)%1800-300+p(.25);cloud(g,(i*263)%1500-100+p(.1),80+(i*47)%120,.35,'#dff4e822','#dff4e833')}},
front(x){for(const d of[1,-1]){x.save();x.translate(d>0?0:1280,0);x.scale(d,1);shape(x,'M-240-10H210C110 0 48 32 24 95C12 135 8 180-4 230L-240 300Z',K);for(let i=0;i<3;i++)line(x,[-10+i*24,66-i*24,30+i*38,40-i*14,80+i*50,26-i*8],2.5,'#7a3f28');x.restore()}line(x,[112,8,112,36,112,66],2.5,K);shape(x,'M96 68H128L137 92Q112 118 87 92Z',K);rect(x,107,82,10,16,'#ffd98a')},
text:['A domed beacon tower over a lamp-lit adobe town, before a banded sun and layered mesas.','The beacon burns, a hot-air balloon drifts and high cloud bars move.','Slim adobe arch shoulders in the top corners with one hanging lamp. Sides and bottom stay open.','Turquoise and terracotta with cream highlights.']});
// Practice Slope: banded sun, contoured hills, tapered windmills, capsule clouds, oak frame
Object.assign(L[8],{sun:[230,170,0],
far(x){x.fillStyle=grad(x,0,70,0,300,['#fffbe0','#ffd36e','#ff9f7a']);x.beginPath();x.arc(330,210,130,0,TAU);x.fill();for(let i=0;i<6;i++)rect(x,190,215+i*20,280,3+i*1.5,'#a5d6f4');
for(const[y,c,l]of[[300,'#7fb8c4','#c9eee0'],[350,'#68ab82','#b8eaa8']]){const d=`M-240 720V${y+40}C0 ${y-50} 200 ${y+60} 430 ${y+20}S800 ${y-60} 1030 ${y+10}S1350 ${y-30} 1520 ${y}V720Z`;shape(x,d,c);x.save();x.clip(new Path2D(d));x.strokeStyle=l;x.lineWidth=2;for(let i=0;i<5;i++){x.translate(0,i*6+10);x.globalAlpha=.6-i*.1;x.stroke(new Path2D(d))}x.restore()}},
mid(x){shape(x,'M-240 720V420C60 350 260 450 520 405S900 350 1100 400S1400 370 1520 390V720Z',grad(x,0,370,0,520,['#4f9a4c','#2c6234']));for(let a=-200;a<1500;a+=34){if((a+200)%340>170)continue;const h=35+R()*45,y=425;shape(x,`M${a} ${y}C${a-17} ${y-h*.4} ${a-8} ${y-h} ${a} ${y-h}C${a+8} ${y-h} ${a+17} ${y-h*.4} ${a} ${y}Z`,'#28583a')}
for(const[a,y]of[[300,260],[880,190],[1150,290]]){shape(x,`M${a-34} 460L${a-13} ${y}H${a+13}L${a+34} 460Z`,'#28583a');shape(x,`M${a-19} ${y+3}Q${a} ${y-36} ${a+19} ${y+3}Z`,'#1d4230');line(x,[a+9,y+6,a+17,y+90,a+27,450],3,'#d9f59a');rect(x,a-5,y+40,10,16,'#fff27a')}},
live(t,p){const q=p(.4);for(const[a,y,r]of[[300,260,100],[880,190,135],[1150,290,80]])for(let i=0;i<4;i++){g.save();g.translate(a+q,y);g.rotate(t*.4+i*TAU/4+a);g.rotate(0);line(g,[0,0,r/2,0,r,0],4,'#1d4230');g.strokeStyle='#1d4230';g.lineWidth=2;g.strokeRect(r*.25,2,r*.75,r*.2);for(let j=.4;j<1;j+=.15)rect(g,r*j,2,2,r*.2,'#1d4230');g.restore();dot(g,a+q,y,6,'#fff27a')}
for(const[a,y,s,v]of[[80,100,.9,7],[620,75,.6,4],[1020,130,1.1,9],[450,220,.45,3]])cloud(g,(a+t*v)%1700-250+p(.1),y,s,'#ffffff','#e4dcffcc')},
front(x){for(const d of[1,-1]){x.save();x.translate(d>0?0:1280,0);x.scale(d,1);line(x,[-100,10,60,40,150,95,250,80],18,K);line(x,[40,40,90,120,110,150],7,K);for(let i=0;i<90;i++){const a=R()*250-60,b=R()*(120-a*.35);x.save();x.translate(a,b);x.rotate(R()*3);x.beginPath();x.ellipse(0,0,22,11,0,0,TAU);x.fillStyle=K;x.fill();x.restore()}x.restore()}for(let a=-200;a<1480;a+=14)if(a<130||a>1150)line(x,[a,720,a+5,660,a+R()*40-20,600+R()*80],5,K)},
text:['Rolling contoured hills and three windmills before a banded sun.','Lattice sails turn and layered bar clouds drift.','Oak boughs in the top corners and tall grass below.','Blue and green with a yellow shadow. The sky center stays clear for shots.']});
// Starfall: crescent, lit observatory, meteors that land with flash, ring and light column
Object.assign(L[9],{sun:[300,180,0],
mid(x){const k='#141a3c',hi='#7f8ee8';ridge(x,600,40,80,k);for(const d of['M-240 720V330L-40 370L60 430L120 420L260 640Z','M1520 720V300L1330 390L1240 400L1200 455L1060 640Z']){shape(x,d,k);x.strokeStyle=hi;x.lineWidth=2;x.stroke(new Path2D(d))}
rect(x,770,370,180,270,k);shape(x,'M755 372a105 105 0 0 1 210 0Z',grad(x,755,0,965,0,['#4a58a8','#141a3c']));shape(x,'M850 268Q872 266 884 272L886 372H848Z','#c8d2ff');line(x,[866,345,920,290,975,245],20,k);rect(x,755,370,210,6,hi);for(let a=790;a<940;a+=34)rect(x,a,405,9,16,'#ffd98a');
for(const[a,h]of[[360,190],[415,120],[315,100]]){shape(x,`M${a-28} 640L${a-8} ${590-h}L${a+18} ${630-h}L${a+32} 640Z`,'#3d4a92');shape(x,`M${a-8} ${590-h}L${a+2} 640H${a-28}Z`,'#8f9ef0')}},
live(t,p){const m=p(.05);glow(g,300+m,180,240,'#a9b8ff',.35);shape(g,`M${300+m} 90a90 90 0 1 0 85 118a72 72 0 0 1 -85 -118Z`,grad(g,220,100,340,270,['#ffffff','#a9b8ff']));
g.save();g.globalAlpha=.16;line(g,[-100,330,350,120,700,330,1400,60],60,'#6a5ad0');line(g,[-100,350,380,160,720,350,1400,100],18,'#a9b8ff');g.restore();
[[690,405,0],[1090,385,1.9],[520,425,3.6]].forEach(([ix,iy,off],i)=>{const c=(t+off)%5.4,x=ix+p(.4);
if(c<1.2){const u=(c/1.2)**1.5,hx=x+420*(1-u),hy=iy-430*(1-u),tx=hx+150,ty=hy-154;for(const[w,col]of[[13,['#a9b8ff00','#8f7cffaa']],[4,['#a9b8ff00','#ffffff']]])poly(g,[[tx,ty],[hx-w*.7,hy-w*.7],[hx+w*.7,hy+w*.7]],grad(g,tx,ty,hx,hy,col));glow(g,hx,hy,34,'#a9b8ff');dot(g,hx,hy,5,'#ffffff');for(let j=1;j<7;j++)dot(g,hx+j*21+Math.sin(j*9+t*8)*7,hy-j*21.5,2.4-j*.3,'#dfe6ff')}
else if(c<2.4){const u=(c-1.2)/1.2,f=1-u;glow(g,x,iy,60+u*200,'#a9b8ff',f);g.save();g.globalAlpha=f;rect(g,x-9*f,iy-200*f,18*f,200*f,grad(g,0,iy-200*f,0,iy,['#dfe6ff00','#ffffff']));g.strokeStyle='#dfe6ff';g.lineWidth=3*f+1;g.beginPath();g.ellipse(x,iy,15+u*140,4+u*30,0,0,TAU);g.stroke();for(let j=0;j<9;j++){const a=3.4+j*.33;dot(g,x+Math.cos(a)*u*110,iy+Math.sin(a)*u*120+u*u*70,3*f,'#ffffff')}g.restore()}});
for(const a of[360,415,315])glow(g,a+p(.4),450,55,'#a9b8ff',.25+.15*Math.sin(t+a))},
text:['Lit observatory in an impact crater under a crescent and a nebula band.','Meteors fall on tapered trails and land with a flash, shock ring and light column behind the play line.','Broken crater rim on both sides.','Near-black navy with periwinkle. Impacts are scenery: keep them dimmer than real hits.']});
L[5].text=[...L[5].text];L[5].text[2]='Sagging cables and a street lamp.';

// ===== V4: atmosphere helpers, Practice Slope rebuild, detail pass, meteor occlusion =====
const fog=(t,y,col,al,v=10)=>{for(let i=0;i<9;i++){g.save();g.translate(((i*230+t*v*(1+i%3*.4))%1900+1900)%1900-300,y+(i%3)*18);g.scale(3.2,.55);glow(g,0,0,80,col,al);g.restore()}};
const rays=(t,a,b,col,al)=>{g.save();g.translate(a,b);g.globalAlpha*=al;for(let i=0;i<9;i++){g.save();g.rotate(i*TAU/9+t*.03+(i%2)*.2);poly(g,[[0,0],[900,-45-(i%3)*18],[900,45+(i%3)*18]],grad(g,0,0,900,0,[col+'ff',col+'00']));g.restore()}g.restore()};
const birds=(t,y,col,n,v=26)=>{for(let i=0;i<n;i++){const a=(t*v+i*37+(i%3)*11)%1700-200,b=y+(i%4)*13+Math.sin(t+i)*6,w=Math.sin(t*6+i)*6;line(g,[a-10,b-w,a-4,b-4,a,b],2.5,col);line(g,[a,b,a+4,b-4,a+10,b-w],2.5,col)}};
// Practice Slope
const cumulus=(a,b,s,al=1)=>{g.save();g.translate(a,b);g.scale(s,s);g.globalAlpha*=al;const d='M-110 20C-140 18-135-20-100-18C-100-52-52-62-34-36C-22-82 48-82 58-34C78-54 118-40 110-12C142-12 145 20 112 20Z';shape(g,d,grad(g,0,-70,0,22,['#ffffff','#f4f0ff','#b9b6ee']));g.clip(new Path2D(d));glow(g,-20,-55,75,'#ffffff');glow(g,45,32,90,'#8f9be0',.5);g.restore()};
const MILLS=[[1010,215,1.25],[640,310,.72],[420,345,.55]];
Object.assign(L[8],{sun:[250,160,55],
far(x){const h=(d,a,b,y0)=>shape(x,d,grad(x,0,y0,0,y0+150,[a,b]));h('M-240 720V340L-60 300L80 345L240 262L390 352L520 318L700 370L880 268L1010 335L1130 290L1300 350L1520 300V720Z','#8fb2e0','#c4dcee',270);h('M-240 720V390C0 310 210 350 380 385S700 320 920 370S1300 330 1520 365V720Z','#79b9a4','#b9dfb0',330)},
mid(x){const d='M-240 720V420C-20 350 220 380 420 415S780 350 1010 385S1330 420 1520 370V720Z';shape(x,d,grad(x,0,360,0,520,['#93c957','#3f8a3c']));x.save();x.clip(new Path2D(d));for(let i=0;i<9;i++)poly(x,[[-200+i*200,340],[-130+i*200,340],[-260+i*215,640],[-370+i*215,640]],i%2?'#e9d96a55':'#2f7a3a44');x.restore();
for(let a=-220;a<1500;a+=27){if((a+220)%290>120)continue;const y=418+Math.sin(a*.011)*16,r=11+R()*15;dot(x,a,y-r,r,'#2f6f3a');dot(x,a-r*.3,y-r*1.3,r*.55,'#5a9e45')}
for(const[a,y,s]of MILLS){const w=46*s;shape(x,`M${a-w} 520L${a-w*.55} ${y}H${a+w*.55}L${a+w} 520Z`,grad(x,a-w,0,a+w,0,['#fff3d6','#e8dcc4','#8d8fb0']));shape(x,`M${a-w*.7} ${y+4}Q${a} ${y-w*1.25} ${a+w*.7} ${y+4}Z`,'#a84f55');for(let j=0;j<3;j++)shape(x,`M${a-6*s} ${y+(38+j*46)*s}v${-14*s}a${6*s} ${6*s} 0 0 1 ${12*s} 0v${14*s}z`,'#54486a')}},
live(t,p){const q=p(.4);rays(t,250+p(.05),160,'#fff3b0',.16);for(const[a,y,s,v]of[[180,105,.85,6],[700,90,.55,3.5],[1150,140,1,8],[430,215,.4,2.5]])cumulus((a+t*v)%1700-200+p(.1),y,s,.95);birds(t,205,'#3a4a78',7);
MILLS.forEach(([a,y,s],n)=>{g.save();g.translate(a+q,y);g.scale(s,s);g.rotate(t*(.35+n*.08)+n);for(let i=0;i<4;i++){g.rotate(TAU/4);rect(g,0,-3,150,6,'#4a3d55');poly(g,[[34,3],[146,3],[146,36],[34,24]],'#fff4dc');for(let j=34;j<150;j+=22)rect(g,j,3,2.5,21+(j-34)*.11,'#b8a58c');line(g,[34,14,90,17,146,21],2,'#b8a58c')}dot(g,0,0,11,'#4a3d55');dot(g,0,0,4,'#fff27a');g.restore()});
fog(t,440,'#f2ffd8',.3,8);for(let i=0;i<9;i++){const a=(i*173+t*14)%1500-100+Math.sin(t*1.3+i)*30,b=380+(i*41)%90+Math.sin(t*2+i*2)*18,w=2+Math.abs(Math.sin(t*11+i))*6;dot(g,a-w,b,3.5,i%2?'#fff27a':'#ffffff');dot(g,a+w,b,3.5,i%2?'#fff27a':'#ffffff');rect(g,a-1,b-3,2,7,'#4a3d55')}},
front(x){shape(x,'M-240 720V-10H-10C20 90 10 180 35 260C55 420 30 600 110 720Z',K);line(x,[20,190,110,100,265,90],18,K);line(x,[1480,10,1340,40,1220,50],16,K);line(x,[10,100,60,30,170,10],14,K);for(const[cx,cy,rx,ry,n]of[[70,30,190,95,240],[250,75,90,50,90],[1220,20,150,80,160]]){x.save();x.translate(cx,cy);x.scale(rx/ry,1);dot(x,0,0,ry*.7,K);x.restore();for(let i=0;i<n;i++){const u=R()*TAU,m=Math.sqrt(R());x.save();x.translate(cx+Math.cos(u)*m*rx,cy+Math.sin(u)*m*ry);x.rotate(R()*TAU);shape(x,'M-13 0Q0-9 13 0Q0 9-13 0Z',K);x.restore()}}
for(const a of[1190,1270,1350])poly(x,[[a,720],[a+3,552],[a+14,538],[a+25,552],[a+28,720]],K);for(const y of[578,622])line(x,[1150,y+8,1290,y-6,1460,y],10,K);for(let a=-200;a<1480;a+=9)if(a<190||a>1130){const h=30+R()*75;line(x,[a,720,a+4,720-h*.7,a+R()*36-18,720-h],3,K)}},
prop(x,a,y,i){if(i%3==0)for(const d of[-5,0,5])line(x,[a,y+3,a+d*.4,y-5,a+d,y-9-(i%7)],1.6,K)},air:t=>motes(t,45,'#fffbe0',22,-9,1.8,.85),
text:['Patchwork hills under a far blue range, with three cloth-sailed windmills.','Sails turn, cumulus clouds drift, birds and butterflies cross, sun rays and valley haze move.','One oak on the left, a leaf spray top right, a fence and seeding grass.','Bright blue and green with a yellow shadow. Keep the sky center clear.']});
// detail on the other newer levels
const more=(n,fn)=>{const o=L[n].live;L[n].live=(t,p)=>{o.call(L[n],t,p);fn(t,p)}};
more(6,(t,p)=>{rays(t,620+p(.05),480,'#ffe3c4',.14);birds(t,180,'#4d2a48',6);for(let i=0;i<60;i++)if(Math.sin(t*3+i*5)>.4)rect(g,620+Math.sin(i*7)*(20+i*3)+p(.2),535+(i*29)%90,14,2,'#fff0e0');fog(t,525,'#ffd8d0',.4,12);for(const a of[400,1000])for(let i=0;i<8;i++){const u=(t*.6+i/8)%1;dot(g,a+p(.4)+(i-4)*14*u,585-Math.sin(u*3.14)*35,2.5*(1-u)+1,'#fff0e0')}});
L[7].far=x=>{glow(x,960,210,260,'#ffd9a0',.7);dot(x,960,210,105,'#fff0c4');for(const[a,y,w]of[[-160,300,260],[150,355,170],[700,340,150],[1200,270,280]]){shape(x,`M${a-60} 640L${a} ${y+60}L${a+18} ${y}H${a+w-18}L${a+w} ${y+70}L${a+w+60} 640Z`,grad(x,0,y,0,560,['#b9604c','#e3a676']));for(let i=1;i<5;i++)rect(x,a+5,y+i*24,w-10,3,'#f6c99466')}};
more(7,(t,p)=>{rays(t,960+p(.15),210,'#ffe9b0',.13);birds(t,245,'#7a3f28',5,-0+22);fog(t,455,'#ffd9a0',.35,26);for(let i=0;i<14;i++){const u=(t*.4+i/14)%1;dot(g,640+p(.4)+Math.sin(i*9+t)*22*u,115-u*90,2.5*(1-u),'#ffd04a')}for(let i=0;i<12;i++)glow(g,185+i*97+p(.4),505+(i*31)%45,16,'#ffd98a',.5+.4*Math.sin(t*3+i*2));const s=Math.sin(t*3)*6;poly(g,[[640+p(.4),190],[700+p(.4),198+s],[688+p(.4),208],[700+p(.4),220-s],[640+p(.4),214]],'#c9573a')});
more(10,(t,p)=>{const q=p(.4);for(const[a,d]of[[230,0],[1000,2.4]]){g.save();g.translate(a+p(.2),640);g.rotate(Math.sin(t*.25+d)*.45);g.globalAlpha=.2;poly(g,[[-8,0],[-75,-640],[75,-640],[8,0]],grad(g,0,0,0,-640,['#ffffffff','#ffffff00']));g.restore()}birds(t,215,'#1d2328',5,18);fog(t,470,'#c9d2d6',.3,9);fog(t+40,540,'#8f9ca3',.35,-14);for(let a=880;a<1090;a+=55)glow(g,a+12+q,437,28,'#ffb45a',.5+.3*Math.sin(t*4+a));for(let i=0;i<22;i++){const u=(t*.9+i*.137)%1;dot(g,852+q-u*(40+(i%5)*18),575-Math.sin(u*2.6)*(50+(i%4)*20),2.4*(1-u),'#ffb45a')}});
// Starfall: meteors drop BEHIND the crater rim; only their bloom shows over it
const RIM='M-240 720V430L-40 385L110 440L250 400L380 455L520 405L640 445L760 415L900 465L1040 410L1160 440L1300 380L1520 420V720Z';
const m9=L[9].mid;L[9].mid=x=>{shape(x,RIM,grad(x,0,380,0,580,['#2a3474','#141a3c']));x.strokeStyle='#7f8ee8';x.lineWidth=2.5;x.stroke(new Path2D(RIM));m9(x)};
const l9=L[9].live;L[9].live=(t,p)=>{const m=p(.05),q=p(.4);glow(g,300+m,180,240,'#a9b8ff',.35);shape(g,`M${300+m} 90a90 90 0 1 0 85 118a72 72 0 0 1 -85 -118Z`,grad(g,220,100,340,270,['#ffffff','#a9b8ff']));
for(let i=0;i<40;i++)glow(g,(i*211)%1400-40+m,(i*97)%340+20,7,'#ffffff',Math.max(0,Math.sin(t*2+i*3)));fog(t,250,'#6a5ad0',.22,5);
[[250,425,0],[520,432,1.9],[1160,465,3.6]].forEach(([ix,iy,off])=>{const c=(t+off)%5.4,x=ix+q;if(c<1.2){const u=(c/1.2)**1.5,hx=x+420*(1-u),hy=iy-430*(1-u),tx=hx+150,ty=hy-154;for(const[w,a]of[[13,'#8f7cffaa'],[4,'#ffffff']])poly(g,[[tx,ty],[hx-w*.7,hy-w*.7],[hx+w*.7,hy+w*.7]],grad(g,tx,ty,hx,hy,['#a9b8ff00',a]));glow(g,hx,hy,34,'#a9b8ff');dot(g,hx,hy,5,'#ffffff')}else if(c<2.6){const f=1-(c-1.2)/1.4;glow(g,x,iy,170,'#c8d2ff',f*f);glow(g,x,iy,70,'#ffffff',f*f)}});
g.drawImage(B.mid,q-240,0,1760,H);for(const a of[360,415,315])glow(g,a+q,450,55,'#a9b8ff',.25+.15*Math.sin(t+a));fog(t,500,'#5a68c0',.35,11)};
L[9].text[1]='Meteors fall behind the far crater rim and bloom light over it. Stars twinkle and low fog drifts.';
  // The bake — the mock-up's own: draw small, scale up. The far layer at
  // a third, the middle at a half, the front at a third, each seeded so
  // the noise is the same every time.
  let B = {};
  let cur = 0;
  let l = L[0];
  const bake = (f, k, n) => {
    const s = createCanvas(Math.ceil(1760 / k), Math.ceil(H / k));
    const x = s.getContext("2d");
    x.scale(1 / k, 1 / k);
    x.translate(240, 0);
    seed(n);
    f(x);
    return s;
  };
  const load = (n) => {
    cur = n;
    l = L[n];
    B = {
      far: bake((x) => l.far(x), 3, 11 + n),
      mid: bake((x) => l.mid(x), 2, 23 + n),
      front: bake((x) => l.front(x), 3, 37 + n),
    };
  };
  // Switch the runtime to a level WITHOUT rebaking: the game keeps one
  // bake set per level and swaps it in, so the mock-up's own live layer
  // (which redraws the middle bake for Starfall) sees the right one.
  const useLevel = (n, bakes) => {
    cur = n;
    l = L[n];
    if (bakes) B = bakes;
  };

  return {
    setTarget(ctx) {
      g = ctx;
    },
    get target() {
      return g;
    },
    get level() {
      return l;
    },
    get bakes() {
      return B;
    },
    themes: T,
    levels: L,
    order: ORDER,
    names: NAMES,
    load,
    useLevel,
    bake,
    helpers: { poly, rect, dot, line, glow, ridge, leaf, motes, seed, grad, shape, arc, boat, bar, cloud, puff, fog, rays, birds, cumulus, MILLS },
  };
}

export default createMockRuntime;
