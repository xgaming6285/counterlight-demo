/*! Parts of the shape formulas follow Inigo Quilez (https://iquilezles.org/articles/distfunctions/).
 * The MIT License. Copyright (c) Inigo Quilez
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
const PAPER = '#fbf8f2', CREAM = '#f6f1e7', FOREST = '#243152', MOSS = '#3a4f80', ESPRESSO = '#2b1d16';

/* ---------------------------------------------------------------- helpers */
const f = x => {
const s = String(+Number(x).toFixed(4));
const t = s.indexOf('.') < 0 ? s + '.0' : s;
return t.charAt(0) === '-' ? '(' + t + ')' : t;             
};
/* tagged template for GLSL source: numbers are formatted as float literals, strings pass through */
const G = (s, ...v) => {
let o = s[0];
for (let i = 0; i < v.length; i++) o += (typeof v[i] === 'number' ? f(v[i]) : v[i]) + s[i + 1];
return o;
};
const lin = h => {
const s = String(h || '#888888').replace('#', '');
return [0, 2, 4].map(i => Math.pow(parseInt(s.substr(i, 2), 16) / 255, 2.2));
};
const v3 = a => 'vec3(' + a.map(f).join(',') + ')';
const C = h => String(h).startsWith('vec3(') ? h : v3(lin(h));
const GAIN = 1.55;                                   
const CG = h => v3(lin(h).map(x => x * GAIN));
const clampf = (x, a, b) => Math.min(Math.max(x, a), b);
const coneR = (r1, r2, y0, y1, y) => r1 + (r2 - r1) * clampf((y - y0) / (y1 - y0), 0, 1);
const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };

/* deterministic pseudo-random (mulberry32) so scatter matches between loads */
const rng = seed => {
let s = seed >>> 0;
return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};

/* ---------------------------------------------------------------- GLSL: math + SDF primitives (render/sdf.py) */
const PRELUDE = G`
precision highp float;
uniform vec2 uRes;
uniform vec2 uOrb;
uniform int uSteps;
uniform int uSh;
const vec3 LDIR=${v3(nrm([-0.55, 0.85, 0.65]))};
const vec3 BGTOP=${CG('#fbf1df')};
const vec3 BGBOT=${CG('#ecd9bd')};
const vec3 GND=${CG('#f1e2c9')};
const float KEY=3.0;
#define Z(e,k) q=e;if(q<d){d=q;m=k;}
#define S(a,b) sp=a;shn=b;
const float FOC=${1 / Math.tan(Math.PI / 12)};

float b2f(bool x){return x?1.0:0.0;}
float sstep(float a,float b,float x){float t=clamp((x-a)/(b-a),0.0,1.0);return t*t*(3.0-2.0*t);}
float smin(float a,float b,float k){float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0);return mix(b,a,h)-k*h*(1.0-h);}
float frac(float x){return x-floor(x);}
float hash(vec3 p){return frac(sin(p.x*127.1+p.y*311.7+p.z*74.7)*43758.5453);}
float vnoise(vec3 p){
vec3 i=floor(p),fr=p-i,u=fr*fr*(3.0-2.0*fr);
float a=mix(mix(hash(i),hash(i+vec3(1.0,0.0,0.0)),u.x),mix(hash(i+vec3(0.0,1.0,0.0)),hash(i+vec3(1.0,1.0,0.0)),u.x),u.y);
float b=mix(mix(hash(i+vec3(0.0,0.0,1.0)),hash(i+vec3(1.0,0.0,1.0)),u.x),mix(hash(i+vec3(0.0,1.0,1.0)),hash(i+vec3(1.0,1.0,1.0)),u.x),u.y);
return mix(a,b,u.z);
}
float fbm(vec3 p){float s=0.0,a=0.5;for(int i=0;i<3;i++){s+=a*vnoise(p);a*=0.5;p*=2.03;}return s;}
float sdCyl(vec3 p,float r,float y0,float y1,float rb){
float hh=(y1-y0)*0.5,cy=y0+hh,dx=length(p.xz)-(r-rb),dy=abs(p.y-cy)-(hh-rb);
return min(max(dx,dy),0.0)+length(max(vec2(dx,dy),0.0))-rb;
}
float sdCyl(vec3 p,float r,float y0,float y1){return sdCyl(p,r,y0,y1,0.0);}
float sdCone(vec3 p,float r1,float r2,float y0,float y1){
float h=(y1-y0)*0.5,qx=length(p.xz),qy=p.y-(y0+h),k2x=r2-r1,k2y=2.0*h;
float cax=qx-min(qx,qy<0.0?r1:r2),cay=abs(qy)-h;
float t=clamp(((r2-qx)*k2x+(h-qy)*k2y)/(k2x*k2x+k2y*k2y),0.0,1.0);
float cbx=qx-r2+k2x*t,cby=qy-h+k2y*t,s=(cbx<0.0&&cay<0.0)?-1.0:1.0;
return s*sqrt(min(cax*cax+cay*cay,cbx*cbx+cby*cby));
}
float coneR(float r1,float r2,float y0,float y1,float y){return r1+(r2-r1)*clamp((y-y0)/(y1-y0),0.0,1.0);}
float sdSph(vec3 p,vec3 c,float r){return length(p-c)-r;}
float sdEllip(vec3 p,vec3 r){float k0=length(p/r),k1=length(p/(r*r));return k0*(k0-1.0)/max(k1,1e-6);}
float sdBox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0)-r;}
float sdTorusXY(vec3 p,float R,float r){return length(vec2(length(p.xy)-R,p.z))-r;}
float sdCap(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0);return length(pa-ba*h)-r;}
vec2 rotY(float x,float z,float a){float c=cos(a),s=sin(a);return vec2(c*x-s*z,s*x+c*z);}
vec2 rotX(float y,float z,float a){float c=cos(a),s=sin(a);return vec2(c*y-s*z,s*y+c*z);}
`;

/* ---------------------------------------------------------------- GLSL: raymarcher + shading (render/sdf.py renderer) */
const ENGINE = `
vec2 mapS(vec3 p,bool skipG){return scenePart(p,skipG);}
vec3 calcN(vec3 p,bool skipG){
const vec2 k=vec2(1.0,-1.0);
const float e=0.0012;
return normalize(k.xyy*mapS(p+k.xyy*e,skipG).x+k.yyx*mapS(p+k.yyx*e,skipG).x+
k.yxy*mapS(p+k.yxy*e,skipG).x+k.xxx*mapS(p+k.xxx*e,skipG).x);
}
vec2 march(vec3 ro,vec3 rd,bool skipG){
float t=0.0,m=-1.0;
for(int i=0;i<96;i++){
if(i>=uSteps) break;
vec2 dm=mapS(ro+rd*t,skipG);
if(dm.x<0.0007*(1.0+t)){m=dm.y;break;}
t+=dm.x*0.85;
if(t>40.0) break;
}
if(m<0.0&&rd.y<-1e-4) return vec2(-ro.y/rd.y,0.0);   // analytic ground plane
return vec2(t,m);
}
float shadow(vec3 p,vec3 l){
float res=1.0,t=0.02;
for(int i=0;i<24;i++){
if(i>=uSh) break;
float d=mapS(p+l*t,true).x;
res=min(res,9.0*d/t);
if(d<=0.0005){res=0.0;break;}
t+=clamp(d,0.02,0.25);
if(t>4.0) break;
}
return clamp(res,0.0,1.0);
}
float ao(vec3 p,vec3 n){
float occ=0.0,sca=1.0;
for(int i=0;i<5;i++){float h=0.02+0.07*float(i);occ+=(h-mapS(p+n*h,true).x)*sca;sca*=0.75;}
return clamp(1.0-1.6*occ,0.0,1.0);
}
vec3 bgC(float dy){return mix(BGBOT,BGTOP,clamp(dy*1.6+0.5,0.0,1.0));}
vec3 envC(vec3 rd){
float s=max(dot(rd,LDIR),0.0);
return bgC(rd.y)*0.85+vec3(sstep(0.88,0.97,s)*2.6+sstep(0.5,1.0,rd.y)*0.6);
}
vec3 shade(vec3 p,vec3 rd,float m,bool skipG){
vec3 n=vec3(0.0,1.0,0.0);
if(m>0.5) n=calcN(p,skipG);
float sh=shadow(p+n*0.003,LDIR),occ=ao(p,n);
if(m<0.5) return mix((0.62+0.38*sh*occ)*GND,bgC(-0.08),sstep(1.2,5.0,length(p.xz)));
float dif=max(dot(n,LDIR),0.0)*sh,sky=0.5+0.5*n.y,bnc=max(-n.y,0.0)*0.3+0.12;
vec3 hv=normalize(LDIR-rd);
float ndh=max(dot(n,hv),0.0),fres=pow(1.0-max(-dot(n,rd),0.0),4.0);
vec3 base;float sp=0.3;float shn=30.0;
matLook(m,p,n,base,sp,shn);
float spec=sp*pow(ndh,shn)*sh*(shn+8.0)/40.0;
return base*vec3(KEY*dif*0.55+sky*0.55*occ+bnc*occ)+vec3(spec)+fres*0.35*occ*bgC(n.y);
}
vec3 glassCol(vec3 p,vec3 rd,float m){
vec3 n=calcN(p,false);
float cosv=max(-dot(n,rd),0.0),fr=0.04+0.96*pow(1.0-cosv,5.0);
vec3 o2=p+rd*0.004,inner=bgC(rd.y);
vec2 h2=march(o2,rd,true);
if(h2.y>=0.0) inner=shade(o2+rd*h2.x,rd,h2.y,true);
float edge=1.0-cosv;
vec3 tr=inner*glassTint(m)*(0.93-0.35*edge*edge);
return tr*(1.0-fr)+envC(reflect(rd,n))*(fr+0.06)+vec3(pow(edge,6.0)*0.25);
}
`;

/* ---------------------------------------------------------------- GLSL: shared pattern generators */
/* latte art mask on the foam surface (scenes.art_mask) */
function artFn(kind) {
let body = '';
if (kind === 'heart') {
body = 'float hu=q.x*1.75,hv=-q.y*1.75+0.35,bb=hu*hu+hv*hv-1.0;'
+ 'm=sstep(0.02,-0.02,bb*bb*bb-hu*hu*hv*hv*hv)*b2f(r<0.8);';
} else if (kind === 'tulip') {
body = 'm=max(m,sstep(0.33,0.30,length(vec2(q.x,(q.y-0.35)*1.2))));'
+ 'm=max(m,sstep(0.27,0.24,length(vec2(q.x,q.y*1.2))));'
+ 'm=max(m,sstep(0.20,0.17,length(vec2(q.x,(q.y+0.32)*1.2))));'
+ 'm=max(m,b2f(abs(q.x)<0.025)*b2f(q.y<0.5)*b2f(q.y>-0.55));';
} else if (kind === 'rosetta') {
body = 'float vv=q.y+0.05,qv=vv/0.72,wd=0.5*sqrt(clamp(1.0-qv*qv,0.0,1.0));'
+ 'm=b2f((q.x/0.5)*(q.x/0.5)+qv*qv<1.0)*b2f(frac((-vv+2.2*q.x*q.x)/0.13)<0.62)'
+ '*b2f(vv>-0.62)*b2f(abs(q.x)<wd);'
+ 'm=max(m,b2f(abs(q.x)<0.018)*b2f(vv>-0.75)*b2f(vv<0.7));'
+ 'm=max(m,sstep(0.1,0.085,length(vec2(q.x,vv+0.62))));m*=b2f(r<0.82);';
}
return 'float artM(vec2 q){float r=length(q),m=0.0,ring=sstep(0.80,0.90,r);' + body
+ 'return clamp(max(ring,m),0.0,1.0);}';
}

/* coffee-bean emblem (scenes.emblem) */
const EMBLEM_FN = `float emblem(vec2 q,float R){
float bean=sstep(1.03,0.97,length(vec2(q.x/(R*0.55),q.y/(R*0.78))));
float crease=sstep(R*0.075,R*0.11,abs(q.x-R*0.14*sin(q.y/(R*0.78)*3.14159)));
return clamp(bean*crease,0.0,1.0);
}`;

/* layered drink gradient (scenes._layers_col) -> returns GLSL that sets "lc" */
function layersCode(layers, y0, y1) {
const list = (layers && layers.length ? layers : []).map(l => ({ c: lin(l.color), h: l.h == null ? 1 : l.h }));
if (!list.length) list.push({ c: lin('#5a3520'), h: 1 });
const tot = list.reduce((a, l) => a + l.h, 0);
let acc = 0;
const cum = list.map(l => (acc += l.h) / tot);
let s = 'float lt=clamp((p.y-' + f(y0) + ')/' + f(y1 - y0) + ',0.0,1.0);'
+ 'float ln=vnoise(vec3(p.x*9.0,p.y*3.0,p.z*9.0));vec3 lc=' + v3(list[0].c) + ';';
for (let i = 1; i < list.length; i++) {
s += 'lc=mix(lc,' + v3(list[i].c) + ',sstep(' + f(cum[i - 1] - 0.04) + ',' + f(cum[i - 1] + 0.04) + ',lt+(ln-0.5)*0.05));';
}
return s;
}

/* scenes.noisy(): mix(dark, base, clamp(0.85 + (fbm-0.5)*k)) */
function noisyExpr(hex, amt, sc, dark) {
const c = lin(hex), dk = dark ? lin(dark) : c.map(x => x * 0.55);
const k = 0.3 / Math.max(amt == null ? 0.15 : amt, 1e-3);
return 'mix(' + v3(dk) + ',' + v3(c) + ',clamp(0.85+(fbm(p*' + f(sc) + ')-0.5)*' + f(k) + ',0.0,1.0))';
}

/* ice cubes (scenes._ice): deterministic scatter, same ranges as the Python rng */
function iceCode(top, rad, n) {
const r = rng(3);
let s = '';
for (let i = 0; i < n; i++) {
const a = i / n * 6.283 + (r() - 0.5) * 0.6;
const rr = rad * (0.25 + r() * 0.3);
const cx = Math.cos(a) * rr, cz = Math.sin(a) * rr;
const cy = top - (-0.02 + r() * 0.14);
const ay = r() * 1.5, ax = -0.5 + r();
s += 'q2=rotY(p.x-' + f(cx) + ',p.z-' + f(cz) + ',' + f(ay) + ');'
+ 'q3=rotX(p.y-' + f(cy) + ',q2.y,' + f(ax) + ');'
+ 'Z(sdBox(vec3(q2.x,q3.x,q3.y),vec3(0.11,0.11,0.11),0.035),6.0);\n';
}
return s;
}

/* ---------------------------------------------------------------- GLSL: scene per kind (render/scenes.py KINDS) */
const GEN = {};

GEN.mug = sp => {
const glaze = sp.accent || PAPER, r0 = 0.48, r1 = 0.58, h = 1.0, wl = 0.045;
const ly = 0.12 + (0.86 - 0.12) * (sp._fill == null ? 1 : sp._fill);
const rl = coneR(r0 - wl, r1 - wl, 0.07, h + 0.2, ly);
return {
ty: 0.55,
consts: { GLAZE: glaze, LIQ: sp.liquid || '#8a5a35', FOAM: sp.foam || '#f1e6d4' },
funcs: artFn(sp.art || 'rosetta'),
part: G`
float d=1e5,m=0.0,q;
Z(max(sdCone(p,${r0},${r1},0.0,${h}),-sdCone(p,${r0 - wl},${r1 - wl},0.07,${h + 0.2}))-0.012,1.0);
Z(max(sdTorusXY(p-vec3(${(r0 + r1) / 2 + 0.08},0.5,0.0),0.26,0.05),-(p.x-0.52)),1.0);
Z(sdCyl(p,${rl + 0.005},0.1,${ly}),2.0);
` + (sp.saucer === false ? '' : `  Z(sdCyl(p,0.95,-0.05,0.035,0.03),3.0);`),
mat: G`
if(m<1.5){base=C_GLAZE;S(0.9,90.0);}
else if(m<2.5){float a=artM(vec2(p.x,p.z)/${rl});base=mix(C_LIQ,C_FOAM,a)*(0.96+vnoise(p*60.0)*0.08);S(0.35,40.0);}
else{base=C_GLAZE;S(0.9,90.0);}`
};
};

GEN.espresso = sp => {
const glaze = sp.accent || PAPER, r0 = 0.32, r1 = 0.4, h = 0.62, wl = 0.04, ly = 0.52;
const rl = coneR(r0 - wl, r1 - wl, 0.12, h + 0.2, ly);
const art = sp.art && sp.art !== 'none' ? sp.art : 'crema';
return {
ty: 0.35,
consts: { GLAZE: glaze, LIQ: sp.liquid || '#6b3e1f', FOAM: sp.foam || '#c08a55' },
funcs: artFn(art),
part: G`
float d=1e5,m=0.0,q;
Z(max(sdCone(p,${r0},${r1},0.06,${h}),-sdCone(p,${r0 - wl},${r1 - wl},0.12,${h + 0.2}))-0.01,1.0);
Z(max(sdTorusXY(p-vec3(0.44,0.38,0.0),0.15,0.035),-(p.x-0.38)),1.0);
Z(sdCyl(p,0.72,-0.05,0.06,0.03),1.0);
Z(sdCyl(p,${rl + 0.004},0.13,${ly}),2.0);`,
mat: G`
if(m<1.5){base=C_GLAZE;S(0.9,90.0);}
else{float a=artM(vec2(p.x,p.z)/${rl});base=mix(C_LIQ,C_FOAM,a)*(0.96+vnoise(p*60.0)*0.08);S(0.5,60.0);}`
};
};

GEN.teacup = sp => {
const glaze = sp.accent || PAPER, r0 = 0.33, r1 = 0.62, h = 0.55, wl = 0.035, ly = 0.46;
const rl = coneR(r0 - wl, r1 - wl, 0.11, h + 0.15, ly);
return {
ty: 0.32,
consts: { GLAZE: glaze, BAND: sp.band || MOSS, LIQ: sp.liquid || '#a8641e' },

part: G`
float d=1e5,m=0.0,q;
Z(max(sdCone(p,${r0},${r1},0.06,${h}),-sdCone(p,${r0 - wl},${r1 - wl},0.11,${h + 0.15}))-0.008,1.0);
Z(max(sdTorusXY(p-vec3(0.62,0.36,0.0),0.15,0.035),-(p.x-0.55)),1.0);
Z(sdCyl(p,0.95,-0.05,0.06,0.03),1.0);
Z(sdCyl(p,${rl + 0.004},0.12,${ly}),2.0);`,
mat: `
if(m<1.5){base=mix(C_GLAZE,C_BAND,clamp(b2f(abs(p.y-0.47)<0.025)+b2f(abs(p.y-0.02)<0.02),0.0,1.0));S(0.9,90.0);}
else{base=C_LIQ*0.8;S(1.4,160.0);}`
};
};

GEN.togo = sp => {
const acc = sp.accent || MOSS, r0 = 0.38, r1 = 0.52, h = 1.25;
const s0 = coneR(r0, r1, 0, h, 0.33) + 0.022, s1 = coneR(r0, r1, 0, h, 0.85) + 0.022;
return {
ty: 0.7,
consts: { ACC: acc, INK: CREAM, LID: sp.lid || '#f4efe6', PAP: '#fbf8f2', DARK: ESPRESSO },
funcs: EMBLEM_FN,
part: G`
float d=1e5,m=0.0,q;
Z(sdCone(p,${r0},${r1},0.0,${h})-0.006,1.0);
Z(sdCone(p,${s0},${s1},0.33,0.85)-0.004,2.0);
Z(smin(sdCyl(p,${r1 + 0.03},${h - 0.02},${h + 0.07},0.03),sdCyl(p,${r1 - 0.06},${h + 0.03},${h + 0.16},0.05),0.03),3.0);
Z(sdEllip(p-vec3(0.0,${h + 0.165},${r1 - 0.2}),vec3(0.07,0.02,0.035)),4.0);`,
mat: G`
if(m<1.5){base=C_PAP;S(0.25,20.0);}
else if(m<2.5){float ea=atan(p.x,p.z)*coneR(${r0},${r1},0.0,${h},p.y);
float em=emblem(vec2(ea,p.y-0.59),0.17);
base=mix(C_ACC,C_INK,em)*(0.95+vnoise(p*80.0)*0.06);S(0.15,14.0);}
else if(m<3.5){base=C_LID;S(0.6,60.0);}
else{base=C_DARK;S(0.3,30.0);}`
};
};

GEN.glass = sp => {
const r0 = 0.4, r1 = 0.52, h = 1.35, wl = 0.03, top = h * 0.82;
const rt = coneR(r0, r1, 0, h, top);
const layers = sp.layers && sp.layers.length ? sp.layers : [{ color: sp.liquid || '#5a3520', h: 1 }];
let part = G`
float d=1e5,m=0.0,q;vec2 q2,q3;
q=max(sdCone(p,${r0},${r1},0.0,${h}),-sdCone(p,${r0 - wl},${r1 - wl},0.08,${h + 0.3}));
if(q<d&&!skipG){d=q;m=1.0;}
Z(sdCone(p,${r0 - wl - 0.004},${rt - wl - 0.004},0.08,${top}),2.0);
`;
if (sp.ice !== false) part += iceCode(top, r1, 5);
if (sp.foam) part += G`  Z(sdCyl(p,${rt - wl - 0.004},${top - 0.01},${top + 0.06},0.03),3.0);
`;
if (sp.straw !== false) part += G`  Z(sdCap(p,vec3(0.05,0.15,0.0),vec3(0.26,${h + 0.45},-0.08),0.028),7.0);`;
return {
ty: 0.75, glass: true, glassTint: '#f4fbff',
consts: { ACC: sp.accent || MOSS, ICE: '#e8f1f3', FOMM: sp.foam || '#f4efe6' },
part,
mat: `
if(m<1.5){base=vec3(1.0);S(0.0,30.0);}
else if(m<2.5){${layersCode(layers, 0.08, top)}base=lc;S(1.0,120.0);}
else if(m<3.5){base=C_FOMM;S(0.3,30.0);}
else if(m<6.5){base=C_ICE;S(1.6,180.0);}
else{base=C_ACC;S(0.6,60.0);}`
};
};

GEN.blended = sp => {
const r0 = 0.36, r1 = 0.5, h = 1.25, wl = 0.022, top = h - 0.02;
const rt = coneR(r0, r1, 0, h, top);
const layers = sp.layers && sp.layers.length ? sp.layers : [{ color: sp.liquid || '#b98a5e', h: 1 }];
const dr = sp.drizzle, wR = r1 - 0.07, wb = top - 0.02;
let part = G`
float d=1e5,m=0.0,q;
q=max(sdCone(p,${r0},${r1},0.0,${h}),-sdCone(p,${r0 - wl},${r1 - wl},0.06,${h + 0.5}));
if(q<d&&!skipG){d=q;m=1.0;}
q=max(max(abs(sdSph(p,vec3(0.0,${h - 0.04},0.0),${r1 + 0.02}))-0.012,-(p.y-${h})),-(length(p.xz)-0.06));
if(q<d&&!skipG){d=q;m=1.0;}
Z(sdCone(p,${r0 - wl - 0.003},${rt - wl - 0.003},0.06,${top}),2.0);
`;
if (sp.whip !== false) part += G`  {float wy=p.y-${wb},wa=atan(p.z,p.x);
float wr=${wR}*pow(1.0-clamp(wy/${wR * 1.5},0.0,1.0),0.8)+0.03;
Z(max(length(p.xz)-wr-0.035*sin(wa*7.0+wy*26.0),max(-wy,wy-${wR * 1.45}))*0.6,3.0);}
`;
part += G`  Z(sdCap(p,vec3(0.06,0.4,0.02),vec3(0.2,${h + 0.75},-0.1),0.04),7.0);`;
let mat = `
if(m<1.5){base=vec3(1.0);S(0.0,30.0);}
else if(m<2.5){${layersCode(layers, 0.06, top)}base=lc*(0.85+0.3*fbm(p*40.0));`;
if (dr) mat += G`float da=atan(p.z,p.x);
base=mix(base,${C(dr)},sstep(0.25,0.0,abs(sin(da*6.0+sin(p.y*7.0)*0.8)))*b2f(p.y>${top - 0.55})*0.9);`;
mat += `S(0.3,20.0);}
else if(m<3.5){vec3 wc=${C('#fbf6ee')};`;
if (dr) mat += G`float wa=atan(p.z,p.x);
base=mix(wc,${C(dr)},sstep(0.12,0.0,abs(sin(wa*3.0+(p.y-${wb})*30.0+sin(wa*5.0)*0.6)))*b2f(p.y>${wb + 0.05}));`;
else mat += `base=wc;`;
mat += `S(0.35,20.0);}
else{base=C_ACC;S(0.6,60.0);}`;
return { ty: 0.85, glass: true, glassTint: '#f6fbff', consts: { ACC: sp.accent || MOSS },part, mat };
};

GEN.croissant = sp => {
const n = 7; let s = '  float d=1e5,m=0.0,q;vec2 q2;\n';
const angs = [];
for (let i = 0; i < n; i++) {
const t = i / (n - 1), ai = (t - 0.5) * 2.5, w = 1 - Math.abs(t - 0.5) * 1.7;
const cx = Math.sin(ai) * 0.62, cz = -Math.cos(ai) * 0.62 + 0.4;
const rt = 0.09 + 0.1 * w, hh = 0.06 + 0.22 * w, rr = 0.1 + 0.2 * w;
angs.push(-ai);
s += '  q2=rotY(p.x-' + f(cx) + ',p.z-' + f(cz) + ',' + f(ai) + ');\n'
+ '  q=sdEllip(vec3(q2.x,p.y-' + f(hh * 0.9) + ',q2.y),vec3(' + f(rt * 1.25) + ',' + f(hh) + ',' + f(rr) + '));\n'
+ '  d=' + (i ? 'smin(d,q,0.035)' : 'q') + ';\n';
}
const d0 = -1.25, dd = angs[1] - angs[0];
return {
ty: 0.2, cam: [2.6, 3.4],
consts: { DOUGH: v3(lin(sp.dough || '#c98a3e').map(x => x * 0.62)), DK: '#5a2c0c', LT: '#d99a48' },

part: s + '  m=1.0;',
mat: G`
{float ca=-atan(p.x,-(p.z-0.4)),nz=fbm(p*14.0);
float kk=abs(frac((ca-${d0})/${dd}+0.5)-0.5),sm=sstep(0.32,0.5,kk);
base=mix(C_DOUGH,C_DK,sm*0.85);
base=mix(base,C_LT,(1.0-sm)*(1.0-clamp(n.y,0.0,1.0))*0.35);
base*=(0.82+0.36*nz);S(0.3,18.0);}`
};
};

GEN.muffin = sp => {
const tp = sp.topping, fil = sp.filling;
let part = `
float d=1e5,m=0.0,q;
Z(sdCone(p,0.42,0.55,0.0,0.55)+0.012*cos(atan(p.z,p.x)*30.0),1.0);
Z(max(sdEllip(vec3(p.x,p.y-0.55,p.z),vec3(0.68,0.45,0.68))*0.9+(fbm(p*6.0)-0.5)*0.07,-(p.y-0.45)),2.0);
`;
if (fil) {
const r = rng(7);
part += '  {\n';
for (let i = 0; i < 9; i++) {
const a = r() * 6.283, rad = 0.1 + r() * 0.45;
const yy = 0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - Math.pow(rad / 0.68, 2))) - 0.03;
part += '  q=sdSph(p,vec3(' + f(Math.cos(a) * rad) + ',' + f(yy) + ',' + f(Math.sin(a) * rad) + '),0.065);\n'
+ '  if(q<d){d=q;m=3.0;}\n';
}
part += '  }';
}
let mat = `
if(m<1.5){base=C_LINER;S(0.2,10.0);}
else if(m<2.5){float nz=fbm(p*12.0);base=mix(${C('#8a5426')},C_DOUGH,clamp(nz*1.6-0.1,0.0,1.0));`;
if (tp) mat += `if(fbm(p*30.0)>0.58) base=${C(tp)}*(0.8+0.4*nz);`;
mat += `S(0.3,16.0);}
else{base=C_FILL;S(1.0,80.0);}`;
return {
ty: 0.55,
consts: { LINER: sp.accent || '#f3ead8', DOUGH: sp.dough || '#c48a4a', FILL: fil || '#3b3f8f' },
part, mat
};
};

GEN.cookie = sp => {
const stack = [[0, 0, 0, 0], [0.06, 0.13, -0.04, 0.6], [-0.04, 0.26, 0.03, 1.7]];
let s = '  float d=1e5,m=0.0,q,nz,rr;vec2 q2;\n';
for (const [cx, cy, cz, a] of stack) {
s += '  q2=rotY(p.x-' + f(cx) + ',p.z-' + f(cz) + ',' + f(a) + ');\n'
+ '  nz=fbm(vec3(q2.x*7.0+' + f(a) + ',p.y*7.0,q2.y*7.0));rr=0.62+(nz-0.5)*0.08;\n'
+ '  q=sdCyl(vec3(q2.x,p.y-' + f(cy) + ',q2.y),rr,0.0,0.12,0.05)-(nz-0.5)*0.025;\n'
+ '  if(q<d){d=q;m=1.0;}\n';
}
return {
ty: 0.2,
consts: { DOUGH: sp.dough || '#c98f4e', CHIP: sp.filling || '#3a2216' },
part: s,
mat: `
{float nz=fbm(p*16.0),ch=fbm(vec3(p.x*9.0+3.0,p.y*9.0,p.z*9.0));
base=C_DOUGH*(0.8+0.4*nz);
base*=(1.0-clamp(1.0-abs(n.y),0.0,1.0)*0.25);
if(ch>0.6) base=C_CHIP*(0.9+0.3*nz);
S(0.3,14.0);}`
};
};

GEN.cake = sp => {
return {
ty: 0.35,
consts: { SPONGE: sp.dough || '#e6c08a', FILL: sp.filling || '#f3e3c8', TOP: sp.topping || '#5a3a28', ACC: sp.accent || '#a3122a' },

part: `
float d=1e5,m=0.0,q;vec3 st=p+vec3(0.0,0.0,0.45);
q=sdCyl(st,0.95,0.0,0.62,0.015);
float ca=cos(0.42),sa=sin(0.42);
Z(max(q,max(st.x*ca-st.z*sa,-st.x*ca-st.z*sa)),1.0);
Z(sdSph(p,vec3(0.0,0.70,0.15),0.09),2.0);`,
mat: `
if(m<1.5){float t=p.y/0.62,nz=fbm(p*30.0),ly=0.0;
if(abs(t-0.32)<0.06||abs(t-0.62)<0.06) ly=1.0;
if(t>0.88) ly=2.0;
vec3 c=mix(C_SPONGE,C_FILL,b2f(ly>0.5)*b2f(ly<1.5));
c=mix(c,C_TOP,b2f(ly>1.5));
float outer=b2f(ly<0.5)*b2f(length(vec2(p.x,p.z+0.45))>0.93);
base=mix(c,C_TOP*0.95,outer)*(0.85+0.3*nz);S(0.35,24.0);}
else{base=C_ACC;S(1.2,90.0);}`
};
};

GEN.sandwich = sp => {
return {
ty: 0.3,
consts: { BREAD: sp.dough || '#d39a55', CRUMB: '#f0d7a8', FILL: sp.filling || '#f2c94c', TOP: sp.topping || '#f0a830', ACC: sp.accent || '#5f9a3a' },

part: `
float d=1e5,m=0.0,q;vec2 q2;
Z(sdCyl(p,0.62,0.0,0.2,0.09),1.0);
Z(sdCyl(p,0.62,0.36,0.6,0.09)-0.08*sstep(0.62,0.0,length(p.xz))*b2f(p.y>0.48),1.0);
Z(sdCyl(p,0.6,0.2,0.27,0.03)+0.02*sin(atan(p.z,p.x)*5.0),2.0);
q2=rotY(p.x,p.z,0.785);
Z(sdBox(vec3(q2.x,p.y-0.3,q2.y),vec3(0.5,0.012,0.5),0.01),3.0);
Z(sdCyl(p,0.66,0.32,0.36,0.015)+0.03*sin(atan(p.z,p.x)*11.0),4.0);`,
mat: `
if(m<1.5){float nz=fbm(p*15.0),sd=clamp(1.0-abs(n.y),0.0,1.0);
base=mix(C_BREAD*0.8,C_CRUMB,sd*0.5)*(0.8+0.35*nz);S(0.3,16.0);}
else if(m<2.5){base=C_FILL;S(0.5,30.0);}
else if(m<3.5){base=C_TOP;S(0.6,40.0);}
else{base=${noisyExpr(sp.accent || '#5f9a3a', 0.15, 25)};S(0.5,30.0);}`
};
};

GEN.roll = sp => {
return {
ty: 0.22,
consts: { DOUGH: sp.dough || '#c8894a', GLAZE: sp.topping || '#f7efe2', DARK: '#6e3a18' },

part: `
float d=1e5,m=0.0,q;
float rl=length(p.xz),ra=atan(p.z,p.x);
float rs=frac((rl-ra/6.283*0.16)/0.16);
float gr=sstep(0.0,0.25,rs)*sstep(1.0,0.75,rs);
Z(sdCyl(p,0.65,0.0,0.42,0.12)+(1.0-gr)*0.03*b2f(p.y>0.25),1.0);`,
mat: `
{float rl=length(p.xz),ra=atan(p.z,p.x),rs=frac((rl-ra/6.283*0.16)/0.16),nz=fbm(p*14.0);
vec3 c=mix(C_DOUGH,C_DARK,b2f(abs(rs-0.5)>0.4))*(0.8+0.4*nz);
if(fbm(vec3(p.x*5.0,0.0,p.z*5.0))>0.47&&n.y>0.5) c=C_GLAZE*(0.95+0.1*nz);
base=c;S(0.6,40.0);}`
};
};

GEN.loaf = sp => {
return {
ty: 0.35,
consts: { CRUST: sp.dough || '#8a5229', CRUMB: sp.filling || '#d9a868' },

part: `
float d=1e5,m=0.0,q;
float b=sdBox(vec3(p.x,p.y-0.3,p.z),vec3(0.42,0.3,0.75),0.12);
float dm=sdEllip(vec3(p.x,p.y-0.55,p.z),vec3(0.4,0.2,0.72));
float ck=max(abs(p.x+0.04*sin(p.z*9.0))-0.03,-(p.y-0.68));
Z(max(max(smin(b,dm,0.08),-ck),p.z-0.55),1.0);`,
mat: `
{float nz=fbm(p*18.0),hz=fbm(p*40.0);
vec3 cc=(hz>0.62?C_CRUMB*0.7:C_CRUMB)*(0.9+0.2*nz);
base=mix(C_CRUST*(0.75+0.45*nz),cc,b2f(p.z>0.535));S(0.35,20.0);}`
};
};

GEN.bag = sp => {
return {
ty: 0.75,
consts: { ACC: sp.accent || FOREST, KRAFT: '#c9a77c', INK: CREAM, HANDLE: '#b08a60' },
funcs: EMBLEM_FN,
part: `
float d=1e5,m=0.0,q;
Z(sdBox(vec3(p.x,p.y-0.72,p.z),vec3(0.48,0.72,0.24),0.08)+(vnoise(p*4.0)-0.5)*0.02,1.0);
Z(sdBox(vec3(p.x,p.y-1.48,p.z),vec3(0.48,0.05,0.08),0.03),2.0);`,
mat: `
if(m<1.5){float nz=fbm(p*30.0);
float lab=b2f(p.y>0.35)*b2f(p.y<1.12)*b2f(abs(p.x)<0.4)*b2f(p.z>0.1);
float em=emblem(vec2(p.x,p.y-0.86),0.16);
float bar=b2f(abs(p.y-0.52)<0.03)*b2f(abs(p.x)<0.26);
base=mix(C_KRAFT*(0.85+0.25*nz),mix(C_ACC,C_INK,max(em,bar)),lab);S(0.25,18.0);}
else{base=C_HANDLE;S(0.3,20.0);}`
};
};

/* ---------------------------------------------------------------- GLSL: assembly */
const VERT = 'attribute vec2 aPos;void main(){gl_Position=vec4(aPos,0.0,1.0);}';
const MAIN = `
void main(){
float asp=uRes.x/uRes.y;
vec2 uv=vec2((gl_FragCoord.x/uRes.x*2.0-1.0)*asp,gl_FragCoord.y/uRes.y*2.0-1.0);
vec3 tg=vec3(0.0,TY,0.0);
float el=ELEV0+uOrb.y;
vec3 ro=tg+CAMR*vec3(sin(uOrb.x)*cos(el),sin(el),cos(uOrb.x)*cos(el));
vec3 fw=normalize(tg-ro);
vec3 rt=normalize(cross(fw,vec3(0.0,1.0,0.0)));
vec3 up=cross(rt,fw);
vec3 rd=normalize(fw*FOC+rt*uv.x+up*uv.y);
vec2 h=march(ro,rd,false);
vec3 c=bgC(rd.y);
if(h.y>=0.0){vec3 p=ro+rd*h.x;c=isGlass(h.y)?glassCol(p,rd,h.y):shade(p,rd,h.y,false);}
c*=1.25;
c=clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14),0.0,1.0);
gl_FragColor=vec4(pow(c,vec3(0.45454545)),1.0);
}`;

/* per-kind still camera from render/scenes.py CAM: cam = (0, target_y + el, di) */
const CAM = { mug: [2.3, 4.3], espresso: [1.9, 3.2], teacup: [2.2, 3.9], togo: [1.2, 4.5], glass: [1.3, 4.6],
blended: [1.2, 5.0], croissant: [2.6, 3.4], muffin: [1.6, 3.9], cookie: [1.9, 3.6], cake: [1.7, 3.8],
sandwich: [1.6, 3.8], roll: [2.0, 3.6], loaf: [1.5, 4.0], bag: [1.0, 4.7] };

function fragSource(spec) {
const g = GEN[spec.kind](spec);
const cam = CAM[spec.kind] || [1.5, 4.2];
let s = PRELUDE + '\nconst float TY=' + f(g.ty)
+ ';\nconst float CAMR=' + f(Math.hypot(cam[0], cam[1]))
+ ';\nconst float ELEV0=' + f(Math.atan2(cam[0], cam[1])) + ';\n';
for (const k in g.consts) s += 'const vec3 C_' + k + '=' + C(g.consts[k]) + ';\n';
s += (g.funcs || '');
s += g.glass
? 'bool isGlass(float m){return m>0.5&&m<1.5;}\nvec3 glassTint(float m){return ' + C(g.glassTint || '#f4fbff') + ';}\n'
: 'bool isGlass(float m){return false;}\nvec3 glassTint(float m){return vec3(1.0);}\n';
s += 'vec2 scenePart(vec3 p,bool skipG){\n' + g.part + '\n  return vec2(d,m);\n}\n';
s += 'void matLook(float m,vec3 p,vec3 n,out vec3 base,out float sp,out float shn){\n  base=vec3(0.8);S(0.3,30.0);\n'
+ g.mat + '\n}\n';
return s + ENGINE + MAIN;
}

/* ---------------------------------------------------------------- runtime */
const QS = [[96,24],[72,18],[48,14]];      
const face = x => (x < -0.35 ? -0.35 : x > 0.35 ? 0.35 : x);

function compile(gl, type, src) {
const sh = gl.createShader(type);
if (!sh) return null;
gl.shaderSource(sh, src);
gl.compileShader(sh);
if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); return null; }
return sh;
}

export function mount(el) {
if (!el || el.__fh3d) return;
let spec;
try { spec = JSON.parse(el.dataset.viewer3d || 'null'); } catch (e) { return; }
if (!spec || !GEN[spec.kind]) return;

const canvas = document.createElement('canvas');
canvas.tabIndex = 0;
canvas.setAttribute('role', 'img');
canvas.setAttribute('aria-label', '3D model. Use the arrow keys to rotate it.');
const attrs = { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false };
let gl = null;
try { gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs); } catch (e) { gl = null; }
if (!gl) return;                                    

let prog = null, buf = null, loc = -1, uRes = null, uOrb = null, uSteps = null, uSh = null;
function init() {
const vs = compile(gl, gl.VERTEX_SHADER, VERT);
const fs = compile(gl, gl.FRAGMENT_SHADER, fragSource(spec));
if (!vs || !fs) return false;
const p = gl.createProgram();
gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
gl.deleteShader(vs); gl.deleteShader(fs);
if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { gl.deleteProgram(p); return false; }
prog = p;
uRes = gl.getUniformLocation(p, 'uRes'); uOrb = gl.getUniformLocation(p, 'uOrb');
uSteps = gl.getUniformLocation(p, 'uSteps'); uSh = gl.getUniformLocation(p, 'uSh');
loc = gl.getAttribLocation(p, 'aPos');
buf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
return true;
}
if (!init()) return;                                
el.__fh3d = 1;
el.appendChild(canvas);

const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
let reduce = !!(mq && mq.matches);
let scale = 1, qi = 0, W = 0, H = 0;
let yaw = 0, pitch = 0, vyw = 0, vpt = 0;
let drag = false, pxs = 0, pys = 0, tmov = 0, moved = false;
let paused = false, vis = false, live = false, dirty = true, lost = false, raf = 0, last = 0;
let accT = 0, accN = 0;

function resize() {
const r = el.getBoundingClientRect();
if (r.width < 2 || r.height < 2) return;
const w = Math.max(2, Math.round(r.width * dpr * scale));
const h = Math.max(2, Math.round(r.height * dpr * scale));
if (w === W && h === H) return;
W = w; H = h; canvas.width = w; canvas.height = h;
gl.viewport(0, 0, w, h);
dirty = true;
if (live) draw(); // resizing clears the canvas: repaint at once, or it flashes black
}

function draw() {
if (lost || !prog || !W) return;
gl.useProgram(prog);
gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.enableVertexAttribArray(loc);
gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
gl.uniform2f(uRes, W, H);
gl.uniform2f(uOrb, yaw, pitch);
gl.uniform1i(uSteps, QS[qi][0]);
gl.uniform1i(uSh, QS[qi][1]);
gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
if (!live) { live = true; el.classList.add('is-live'); }
}

/* drop internal resolution (then march quality) when a frame costs more than 24 ms */
function adapt(dt) {
if (drag || reduce) return;
accT += dt; accN++;
if (accT < 0.8) return;
const avg = accT / accN;
accT = 0; accN = 0;
if (avg > 0.024) {
if (scale > 0.52) { scale = Math.max(0.5, scale * 0.85); resize(); }
else if (qi < QS.length - 1) { qi++; dirty = true; }
} else if (avg < 0.018 && scale < 1) { scale = Math.min(1, scale * 1.12); resize(); }
}

const spin = () => Math.abs(vyw) + Math.abs(vpt) > 0.004;
const busy = () => drag || spin() || (!reduce && !paused);

function frame(t) {
raf = 0;
if (!vis || document.hidden || lost) return;
const dt = last ? Math.min(Math.max((t - last) / 1000, 0.001), 0.1) : 0.016;
last = t;
if (!drag) {
if (spin()) {                                   
yaw += vyw * dt;
pitch = face(pitch + vpt * dt);
const k = Math.pow(0.1, dt);
vyw *= k; vpt *= k;
dirty = true;
} else if (!reduce && !paused) { yaw += 0.22 * dt; dirty = true; }   
}
if (dirty) { dirty = false; draw(); adapt(dt); }
if (vis && !document.hidden && !lost && busy()) raf = requestAnimationFrame(frame);
else last = 0;
}

function kick() {
if (!raf && vis && !document.hidden && !lost) { last = 0; raf = requestAnimationFrame(frame); }
}

/* ---- interaction: drag to orbit (no wheel / pinch capture, page scrolls freely) ---- */
canvas.addEventListener('pointerdown', e => {
if (e.button > 0) return;
drag = true; moved = false; vyw = 0; vpt = 0;
pxs = e.clientX; pys = e.clientY; tmov = performance.now();
try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
kick();
});
canvas.addEventListener('pointermove', e => {
if (!drag) return;
const now = performance.now();
const dx = e.clientX - pxs, dy = e.clientY - pys;
pxs = e.clientX; pys = e.clientY;
yaw += dx * 0.0085;
pitch = face(pitch - dy * 0.0055);
const dtm = Math.max(now - tmov, 10) / 1000;
tmov = now;
vyw = Math.max(-4, Math.min(4, dx * 0.0085 / dtm * 0.5));
vpt = Math.max(-3, Math.min(3, -dy * 0.0055 / dtm * 0.5));
dirty = true;
if (!moved && (dx || dy)) { moved = true; const h = el.querySelector('.viewer3d__hint'); if (h) h.remove(); }
kick();
});
const release = e => {
if (!drag) return;
drag = false;
try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
kick();
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

/* ---- keyboard: arrow keys rotate; a button pauses the turntable ---- */
canvas.addEventListener('keydown', e => {
const k = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key];
if (!k) return;
e.preventDefault();
yaw += k[0]; pitch = face(pitch + k[1]); dirty = true; kick();
});
if (!reduce) {
const btn = document.createElement('button');
btn.type = 'button'; btn.className = 'viewer3d__pause'; btn.textContent = 'Pause';
btn.addEventListener('click', () => { paused = !paused; btn.textContent = paused ? 'Rotate' : 'Pause'; kick(); });
el.appendChild(btn);
}

/* ---- lifecycle ---- */
canvas.addEventListener('webglcontextlost', e => {
e.preventDefault(); lost = true; live = false;
if (raf) { cancelAnimationFrame(raf); raf = 0; }
el.classList.remove('is-live');                   
});
canvas.addEventListener('webglcontextrestored', () => {
if (init()) { lost = false; W = H = 0; resize(); kick(); }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) { dirty = true; kick(); } });
if (mq) {
const on = () => { reduce = mq.matches; kick(); };
if (mq.addEventListener) mq.addEventListener('change', on);
else if (mq.addListener) mq.addListener(on);
}
if ('ResizeObserver' in window) new ResizeObserver(() => { resize(); kick(); }).observe(el);
else window.addEventListener('resize', () => { resize(); kick(); });

if ('IntersectionObserver' in window) {
const io = new IntersectionObserver(es => {
for (const e of es) vis = e.isIntersecting;
if (vis) { resize(); dirty = true; kick(); }
}, { rootMargin: '80px' });
io.observe(el);
} else { vis = true; resize(); kick(); }
}
