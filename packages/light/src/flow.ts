// The light outside the composer: a second canvas over the chat and under the composer.
// It is simulated on a small grid first (one cell is 4 pixels, half floats):
//   r   light that flows with the stream
//   g   light that rests on shapes: grows where the stream has been, fills up, sharpens, splits with the layout
//   ba  where the colour here came from, so that colour flows as well
// and then drawn at full size, with the real edges of the shapes and the lines of text.
// Needs WebGL 2 and float render targets. Without them, or before the shaders are ready, ready() is false.

/** Most shapes at once */
export const FN = 36;
/** One cell of the simulation, in CSS pixels */
const CELL = 4;
const HEAD = '#version 300 es\nprecision highp float;precision highp sampler2D;\n';
const NOISE = `float h21(vec2 p){vec3 q=fract(vec3(p.xyx+17.13)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.7+vn(mat2(1.5,1.1,-1.1,1.5)*p+7.3)*.3;}
float sdR(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
uniform vec4 uB[${FN}],uS[${FN}];uniform float uN,uGoo;
// Union of the shapes: distance to its edge; al how lit the shape here is; bo its lower edge
float uni(vec2 p,out float al,out float bo){float sd=1e3,wa=0.,wb=0.,wt=1e-4;for(int i=0;i<${FN};i++){if(float(i)>=uN)break;if(uS[i].y<.5)continue;float d=sdR(p-uB[i].xy,uB[i].zw,min(uS[i].x,min(uB[i].z,uB[i].w)));sd=smin(sd,d,uGoo);float k=exp(-max(d,0.)/9.);wa+=k*uS[i].z;wb+=k*(uB[i].y+uB[i].w);wt+=k;}al=wa/wt;bo=wb/wt;return sd;}`;
const SIM = `${HEAD}uniform sampler2D uPrev;uniform vec2 uSize;uniform float uDt,uT,uShift,uLv,uSo,uFm,uAmt,uDp,uSd;uniform vec4 uSf[2];uniform vec4 uBox,uRg,uW,uWl;uniform vec3 uV,uE;${NOISE}
out vec4 o;
// Height of the surface along the way: eight points, a smooth line through them
float srf(float x){float q=clamp(((x-uBox.x)/uBox.z*.5+.5)*7.,0.,6.999);int i=int(q);float f=fract(q);f=f*f*(3.-2.*f);return mix(uSf[i/4][i%4],uSf[(i+1)/4][(i+1)%4],f);}
float psi(vec2 p){return vn(p*.0062+vec2(uT*.16,-uT*.21))+.42*vn(p*.0150+vec2(-uT*.24,uT*.19)+9.);}
void main(){vec2 p=vec2(gl_FragCoord.x*${CELL}.,uSize.y-gl_FragCoord.y*${CELL}.);
 float bt=uBox.y-uBox.w,bb=uBox.y+uBox.w,rt=uRg.y-uRg.w,rb=uRg.y+uRg.w;
 // The stream: it swirls, rises or falls, and is pushed back at the edges of its area
 float e=3.;vec2 g=vec2(psi(p+vec2(0.,e))-psi(p-vec2(0.,e)),psi(p-vec2(e,0.))-psi(p+vec2(e,0.)))/(2.*e);
 float n1=vn(vec2(p.x*.0085+3.,p.y*.0028+uT*.55)),n0=vn(vec2(p.x*.021-7.,p.y*.006+uT*.8));
 vec2 v=g*uV.z*uV.y*smoothstep(bt+4.,bt-50.,p.y);
 if(uV.x>0.){float in_=1.-smoothstep(rt+uRg.w*.5,rb+uRg.w*.5+20.,p.y);v.y-=uV.x*(.30+1.15*n1*n1*1.6+.25*n0)*(1.-in_*.96);v.x+=uV.x*.9*(vn(vec2(p.x*.0058+uT*.6,p.y*.0105-uT*1.1)+50.)-.5)*(1.-in_*.9)*smoothstep(bt+4.,bt-60.,p.y);v.y+=max(rt+4.+min(uRg.w,90.)*.95*(vn(vec2(p.x*.0105+9.,uT*.45))-.22)-p.y,0.)*3.2;float ox=abs(p.x-uRg.x)-uRg.z+16.+70.*(vn(vec2(p.y*.013+sign(p.x-uRg.x)*5.,uT*.5))-.35);v.x-=sign(p.x-uRg.x)*max(ox,0.)*2.6*smoothstep(rb+90.,rb,p.y);}
 else{v.y-=uV.x*(.62+.62*n1)*(1.-smoothstep(bt+8.,bb-10.,p.y));}
 float sd=sdR(p-uRg.xy,uRg.zw,min(34.,min(uRg.z,uRg.w))),ab=smoothstep(bt+2.,bt-24.,p.y);
 vec2 q=p-v*uDt;q.y-=uShift*(1.-smoothstep(bt-40.,bt,p.y));
 vec2 at=vec2(q.x,uSize.y-q.y),e2=vec2(9.,0.);vec4 s=texture(uPrev,at/uSize);
 // Spread a little, or the swirl leaves hard edges and threads
 vec4 nb=vec4(texture(uPrev,(at+e2)/uSize).r,texture(uPrev,(at-e2)/uSize).r,texture(uPrev,(at+e2.yx)/uSize).r,texture(uPrev,(at-e2.yx)/uSize).r);
 float F=mix(s.r,dot(nb,vec4(.25)),(1.-exp(-uDt*7.))*ab);
 vec2 dc=(s.ba+(q-p)/100.)*exp(-uDt*mix(.55,1.5,uDp));dc=clamp(dc,-2.,2.);
 float ib=1.-smoothstep(-3.,3.,sdR(p-uBox.xy,uBox.zw,21.));
 // Out of the composer: a layer of water on its floor, uneven along the way
 float yb=bb-p.y,pool=exp(-pow(max(yb,0.)/34.,1.5))*ib*smoothstep(0.,26.,yb)*1.25,pt=smoothstep(.22,.72,vn(vec2(p.x*.0105+uT*.4,uT*.9))+.25*(n0-.5));
 // Less near its two sides, unevenly, so it does not look cut off
 float sx0=uBox.z-abs(p.x-uBox.x),in0=24.+120.*vn(vec2(p.y*.011+uT*.35,sign(p.x-uBox.x)*7.+uT*.22))+30.*(n0-.5),sw=smoothstep(0.,1.,clamp(sx0/max(in0,20.),0.,1.));
 F+=uE.x*uDt*pool*(.25+pt)*mix(.12,1.,sw);
 float w=fbm(p*.0078+dc*.70+vec2(uT*.07,-uT*.11)),w2=fbm(p*.0052+dc*.30+vec2(1.3,-1.1)*(w-.5)*1.5+vec2(-uT*.09,uT*.06)+21.);
 // Tide: the surface rises out of the composer and is bright; what was above it fades slowly
 if(uW.y>.01){float X=p.x-uBox.x,yl=uLv+srf(p.x)+(9.*sin(X*.0115+uT*1.5)+6.*sin(X*.0240-uT*1.05+1.)+(w-.5)*mix(46.,30.,uDp))*mix(1.,.8,uDp)*smoothstep(0.,.12,uW.x);float d=p.y-yl,nr=smoothstep(bt+4.,bt-170.,p.y),sx=1.-smoothstep(-mix(90.,150.,uDp),10.,abs(X)-uBox.z-uSd*nr+(w2-.5)*110.*smoothstep(bt,bt-60.,p.y));
  float Ti=smoothstep(-3.,20.,d)*(.20+.34*smoothstep(.35,.75,w2)+.78*exp(-max(d,0.)/(46.+50.*w)))*sx*(1.-smoothstep(bb-24.,bb-4.,p.y)*.6)*uW.y;Ti=mix(Ti,(smoothstep(-6.,16.,d)*(.62*exp(-max(d,0.)/20.)+.62*exp(-max(d,0.)/(58.+60.*w)))+smoothstep(0.,60.,d)*.30*smoothstep(.30,.75,w2)*exp(-max(d,0.)/230.))*sx*(1.-smoothstep(bb-24.,bb-4.,p.y)*.6)*uW.y,uDp);Ti*=mix(ib,1.,smoothstep(bt+2.,bt-2.,p.y))*(1.+.45*uW.w);F=mix(F,Ti,1.-exp(-uDt*mix(mix(2.6,5.5,uDp),mix(9.,22.+44.*uW.w,uDp),smoothstep(-14.,18.,d))));}
 // Spring: light stays once it gets to the area, and only lights up next to light; elsewhere it fades
 if(uWl.x+uWl.z>0.){float am=clamp(min(uRg.z,uRg.w)*1.15,34.,130.),si=sd+(w2-.5)*am*1.7+(w-.5)*am*.8-am*.06+max(rt+10.-p.y,0.)*2.2;
  float Tw=(1.-smoothstep(-.62*am,.44*am,si))*(.22+.92*smoothstep(.24,.72,w))*uWl.y*ab;
  float hn=max(max(nb.x,nb.y),max(nb.z,nb.w)),pr=max(smoothstep(.012,.12,max(F,hn)),.08*min(uWl.z,1.));
  F+=max(Tw-F,0.)*(1.-exp(-uDt*uWl.x*pr))-max(F-Tw,0.)*(1.-exp(-uDt*uWl.z*ab*(.55+.9*n1)*mix(.55,1.,smoothstep(-30.,40.,sd))));}
 // Light resting on shapes: grows where the stream has been, then fills up
 float al,bo;float su=uni(p,al,bo),so=uSo,si=su+mix((w2-.5)*170.+(w-.5)*70.+30.,0.,so),mk=1.-smoothstep(mix(-44.,2.5,uFm),mix(10.,9.,uFm),si);
 float pl=exp(-pow(max(bo-p.y,0.)/(24.+22.*w+7.*sin(p.x*.021-uT*.9)),1.5)),fd=max(mix(smoothstep(.25,.64,w)*1.08,1.,so),.13);
 float Th=mk*fd*mix(1.,.24+.38*smoothstep(.25,.75,w2)+.62*pl,so*.92)*al*uAmt;
 vec2 a2=vec2(p.x,uSize.y-p.y+uShift);float H=texture(uPrev,a2/uSize).g,hn=max(max(texture(uPrev,(a2+e2)/uSize).g,texture(uPrev,(a2-e2)/uSize).g),max(texture(uPrev,(a2+e2.yx)/uSize).g,texture(uPrev,(a2-e2.yx)/uSize).g));
 float H2=mix(H,Th,1.-exp(-uDt*(Th<H?max(uE.z,9.):uE.z*max(smoothstep(.012,.10,max(F,hn)),so*so*so))));F+=max(H-H2,0.)*uW.z;F-=min(F,max(H2-H,0.)*1.1);
 F*=exp(-uDt*9.*(1.-sw)*smoothstep(bt+6.,bt-30.,p.y));
 F*=exp(-uDt*(uE.y+(uV.x<0.?3.2*ib:0.)));
 o=vec4(clamp(F,0.,1.6),clamp(H2,0.,1.4),dc);}`;
const DRAW = `${HEAD}uniform sampler2D uPrev;uniform vec2 uSize,uRes;uniform float uDpr,uT,uDark,uFm,uTop,uK,uDp;uniform vec4 uBox;uniform vec3 cA,cB,cC;${NOISE}
out vec4 o;
vec4 tx(vec2 p){return texture(uPrev,vec2(p.x,uSize.y-p.y)/uSize);}
void main(){vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uDpr;float t=2.6;vec4 s=tx(p)*.28+(tx(p+vec2(t,t))+tx(p+vec2(-t,t))+tx(p+vec2(t,-t))+tx(p+vec2(-t,-t)))*.18;
 // Colour: the same as in the composer; its coordinates travel with the light
 vec2 c0=vec2(uBox.x,uBox.y-uBox.w),fp=p-c0+s.ba*100.;vec2 w=vec2(fbm(fp*.0044+vec2(0.,uT*.10)),fbm(fp*.0044+vec2(5.2,-uT*.08)));
 float n=fbm(fp*vec2(.0040,.0058)+.85*w+vec2(uT*.075,-uT*.03)),n2=fbm(fp*vec2(.0046,.0062)-.7*w+vec2(-uT*.055,9.+uT*.04));
 float ph=fp.x/max(uBox.z,1.)*3.1+fp.y*.006+4.2*(w.x-.5)-uT*.30;n=.5+.34*sin(ph)+.62*(n-.5);n2=.5+.32*sin(ph*.9+2.6+uT*.09)+.62*(n2-.5);
 vec3 col=mix(cA,cB,smoothstep(.40,.84,n)*.85);col=mix(col,cC,smoothstep(.50,.84,n2)*.72);float br=clamp(.5+1.5*(n2-.5)-.6*(n-.5),0.,1.);
 float al,bo;float sd=uni(p,al,bo),w0=mix(30.,.55,uFm),C=mix(1.,1.-smoothstep(-w0,w0,sd),smoothstep(0.,.5,uFm));
 float aF=min((1.-exp(-s.r*1.55))*(.62+.54*br)*uK*1.30,1.);
 // A large light on a dark page: brighter and purer where it is strong, clear where it is weak, or it turns brown
 float dk=uDp*uDark;if(dk>0.){float g=mix(.34,1.30,smoothstep(.10,.60,aF));aF=min(aF*mix(1.,g,dk),1.);col=mix(col,clamp(pow(col,vec3(1.5))*1.30+.10*smoothstep(.4,.8,aF),0.,1.),dk);}
 float aH=min(clamp(s.g,0.,1.2)*(.60+.46*br)*uK*1.04*C,1.);
 // Lines of text
 float fl=0.;for(int i=0;i<${FN};i++){if(float(i)>=uN)break;if(uS[i].y>.5)continue;float d=sdR(p-uB[i].xy,uB[i].zw,min(uS[i].x,min(uB[i].z,uB[i].w)));fl=max(fl,(1.-smoothstep(-.8,.8,d))*uS[i].z);}
 float sh=.5+.5*sin(p.x*.012+p.y*.006-uT*1.5),aL=min(fl*(.12+.15*sh*sh)*(.6+uK),1.),a1=1.-(1.-aF)*(1.-aH)*(1.-aL);
 vec4 r=vec4(col*a1,a1*mix(1.,.80,uDark))*smoothstep(uTop,uTop+18.,p.y);r.rgb+=(h21(gl_FragCoord.xy+fract(uT)*61.)-.5)/255.*step(.004,r.a);o=r;}`;
const VS = '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

/** A rectangle: CSS pixels from the top left of the page, or of the place */
export interface Blob4 {
  l: number;
  t: number;
  r: number;
  b: number;
}
/** A shape that light rests on */
export interface Lamp extends Blob4 {
  rad: number;
  /** A line of text rather than a block */
  bar: boolean;
  /** How bright */
  a: number;
}
type Vec = readonly number[];
interface Both {
  uT: number;
  /** How much the shapes cling to each other, in pixels */
  uGoo: number;
  /** How sharp their edges are, 0..1 */
  uFm: number;
  uBox: Vec;
}
export interface SimFrame extends Both {
  uDt: number;
  /** How far the place moved down in this step */
  uShift: number;
  /** The surface of the tide, and how much lower it is at eight points along the way */
  uLv: number;
  uSf: Vec;
  /** Less light deep down; how far it goes past the sides of the composer */
  uDp: number;
  uSd: number;
  /** Where the stream should be */
  uRg: Vec;
  /** How full the shapes are; whether they are wanted at all */
  uSo: number;
  uAmt: number;
  /** Speed upwards, swirl, its size */
  uV: Vec;
  /** How much comes out of the composer; how fast it fades; how fast the shapes follow */
  uE: Vec;
  /** Tide: how far up, how dense; how much of a leaving shape turns back into stream; how fast it rises, 0..1 */
  uW: Vec;
  /** Spring: how fast it fills, how bright; how fast it fades outside */
  uWl: Vec;
}
export interface DrawFrame extends Both {
  uDpr: number;
  uDark: number;
  /** Upper edge of the chat: nothing is drawn above it */
  uTop: number;
  /** The light is a tide */
  uDp: number;
  uK: number;
  cA: Vec;
  cB: Vec;
  cC: Vec;
}
interface Prog {
  pg: WebGLProgram;
  at: Record<string, readonly [WebGLUniformLocation, number]> | null;
}

export class Flow {
  frames = 0;
  private gl: WebGL2RenderingContext | null;
  private sims: Prog | null = null;
  private draws: Prog | null = null;
  private par: { COMPLETION_STATUS_KHR: number } | null = null;
  private dead = false;
  private tex: WebGLTexture[] = [];
  private fbo: WebGLFramebuffer[] = [];
  private w = 0;
  private h = 0;
  private cur = 0;
  private readonly fb = new Float32Array(FN * 4);
  private readonly fs = new Float32Array(FN * 4);
  private fn = 0;

  constructor(
    readonly cv: HTMLCanvasElement,
    onBack: () => void,
  ) {
    this.gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    cv.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.forget();
      onBack();
    });
    cv.addEventListener('webglcontextrestored', () => {
      this.setup();
      onBack();
    });
    this.setup();
  }

  private forget(): void {
    this.sims = this.draws = null;
    this.tex = [];
    this.fbo = [];
    this.w = this.h = 0;
  }

  private setup(): void {
    const { gl } = this;
    if (!gl || this.dead || gl.isContextLost()) return;
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
      this.dead = true;
      return;
    }
    this.par = gl.getExtension('KHR_parallel_shader_compile');
    this.sims = this.make(gl, SIM);
    this.draws = this.make(gl, DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  private make(gl: WebGL2RenderingContext, fs: string): Prog {
    const pg = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VS],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const s = gl.createShader(type);
      if (!s) continue;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(pg, s);
    }
    gl.bindAttribLocation(pg, 0, 'a');
    gl.linkProgram(pg);
    return { pg, at: null };
  }

  /** Compiled? wait: until it is */
  ready(wait = false): boolean {
    return this.made([this.sims, this.draws], wait);
  }
  private made(list: readonly (Prog | null)[], wait = false): boolean {
    const { gl, par } = this;
    if (!gl || this.dead || gl.isContextLost()) return false;
    for (const p of list) {
      if (!p) return false;
      if (p.at) continue;
      if (!wait && par && !gl.getProgramParameter(p.pg, par.COMPLETION_STATUS_KHR)) return false;
      if (!gl.getProgramParameter(p.pg, gl.LINK_STATUS)) {
        console.warn('[tideglow] the flowing light cannot be drawn:', gl.getProgramInfoLog(p.pg) || gl.getAttachedShaders(p.pg)?.map((s) => gl.getShaderInfoLog(s)).join(' '));
        this.dead = true;
        return false;
      }
      const at: NonNullable<Prog['at']> = {};
      const count = gl.getProgramParameter(p.pg, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < count; i++) {
        const u = gl.getActiveUniform(p.pg, i)!;
        const l = gl.getUniformLocation(p.pg, u.name);
        if (l) at[u.name.replace('[0]', '')] = [l, u.type];
      }
      p.at = at;
    }
    return true;
  }

  private use(p: Prog, u: object): void {
    const gl = this.gl!;
    gl.useProgram(p.pg);
    gl.uniform4fv(p.at!.uB![0], this.fb);
    gl.uniform4fv(p.at!.uS![0], this.fs);
    gl.uniform1f(p.at!.uN![0], this.fn);
    for (const [k, [l, type]] of Object.entries(p.at!)) {
      const v = (u as Record<string, number | number[] | Float32Array | undefined>)[k];
      if (v === undefined) continue;
      if (type === gl.FLOAT) gl.uniform1f(l, v as number);
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(l, v as number[]);
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(l, v as number[]);
      else if (type === gl.FLOAT_VEC4) gl.uniform4fv(l, v as number[]);
      else gl.uniform1i(l, v as number);
    }
  }

  /** The shapes for the next sim() and draw() */
  lamps(list: readonly Lamp[]): void {
    this.fn = Math.min(list.length, FN);
    for (let i = 0; i < this.fn; i++) {
      const r = list[i]!;
      this.fb.set([(r.l + r.r) / 2, (r.t + r.b) / 2, Math.max((r.r - r.l) / 2, 0.5), Math.max((r.b - r.t) / 2, 0.5)], i * 4);
      this.fs.set([r.rad, r.bar ? 0 : 1, r.a, 0], i * 4);
    }
  }

  /** In CSS pixels. A new size starts empty */
  size(W: number, H: number): void {
    const { gl } = this;
    const a = Math.max(2, Math.ceil(W / CELL));
    const b = Math.max(2, Math.ceil(H / CELL));
    if (!gl || (a === this.w && b === this.h)) return;
    for (const t of this.tex) gl.deleteTexture(t);
    for (const f of this.fbo) gl.deleteFramebuffer(f);
    this.tex = [];
    this.fbo = [];
    this.w = a;
    this.h = b;
    for (let i = 0; i < 2; i++) {
      const t = gl.createTexture();
      const f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, a, b, 0, gl.RGBA, gl.HALF_FLOAT, null);
      for (const [k, v] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ] as const)
        gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      this.tex.push(t);
      this.fbo.push(f);
    }
    this.wipe();
  }

  /** All light gone */
  wipe(): void {
    const { gl } = this;
    if (!gl || gl.isContextLost()) return;
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    for (const f of this.fbo) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  clear(): void {
    const { gl } = this;
    if (!gl || gl.isContextLost()) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  sim(u: SimFrame): void {
    this.go(this.sims, u);
  }
  private go(p: Prog | null, u: object): void {
    const { gl } = this;
    if (!gl || !p || !this.ready() || !this.fbo.length) return;
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, this.w, this.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[1 - this.cur]!);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[this.cur]!);
    this.use(p, { ...u, uPrev: 0, uSize: [this.w * CELL, this.h * CELL] });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.cur = 1 - this.cur;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** area: left, top, right, bottom; the rest stays transparent */
  draw(u: DrawFrame, area: readonly [number, number, number, number]): void {
    const { gl } = this;
    this.clear();
    if (!gl || !this.ready() || !this.tex.length) return;
    const { width: W, height: H } = this.cv;
    const d = u.uDpr;
    const x = Math.max(0, Math.floor(area[0] * d));
    const y = Math.max(0, Math.floor(H - area[3] * d));
    const x2 = Math.min(W, Math.ceil(area[2] * d));
    const y2 = Math.min(H, Math.ceil(H - area[1] * d));
    if (x2 <= x || y2 <= y) return;
    gl.viewport(0, 0, W, H);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x, y, x2 - x, y2 - y);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[this.cur]!);
    this.use(this.draws!, { ...u, uPrev: 0, uSize: [this.w * CELL, this.h * CELL], uRes: [W, H] });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.frames++;
  }

  dispose(): void {
    this.dead = true;
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
  }
}
