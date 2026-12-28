// The light of the composer. One shader for two canvases: a large one behind the composer for what is outside the box,
// a small one over its text for what is inside. The inside is written as "how much to multiply" (light) or "to screen" (dark),
// so with the matching mix-blend-mode the paper gets the colour and the text on it stays sharp.
// uR says how far the light has come from one point, and every pixel works out from that how far along it is,
// which makes going on and going off the same thing in two directions.
// Shaders compile in the background; until then, without WebGL or after a lost context, ready() is false.

const FRAG = `precision highp float;
uniform vec2 uRes,uOff,uSrc,uSl; uniform float uDpr,uRad,uSq,uT,uDark,uR,uK,uPool,uGrow;
uniform vec4 uBox,uW; uniform vec3 uReach,cA,cB,cC,cP;
float h21(vec2 p){vec3 q=fract(vec3(p.xyx+17.13)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.7+vn(mat2(1.5,1.1,-1.1,1.5)*p+7.3)*.3;}
float sdS(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r,m=max(q,0.),n=m*m;float l2=length(m),l4=sqrt(sqrt(dot(n,n))),e=min(max(q.x,q.y),0.)-r;return e+mix(l2,mix(l4,l2,smoothstep(0.,50.,l2-r)),uSq);}
// How far along the edge, once round is 0..1
float peri(vec2 p,vec2 b){vec2 q=clamp(p,-b,b);vec2 e=b-abs(q);float W=2.*b.x,H=2.*b.y,s;
 if(e.y<e.x)s=q.y<0.?q.x+b.x:W+H+(b.x-q.x);else s=q.x>0.?W+q.y+b.y:2.*W+H+(b.y-q.y);return s/(2.*(W+H));}
void main(){
 vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uDpr+uOff,c=uBox.xy,b=uBox.zw,o=p-c;
 float sd=sdS(o,b,uRad),ins=1.-smoothstep(-.5,.5,sd);
 // Colour: three of them pushing each other along
 vec2 w=vec2(fbm(o*.0042+vec2(0.,uT*.10)),fbm(o*.0042+vec2(5.2,-uT*.08)));
 float n=fbm(o*vec2(.0036,.0056)+.85*w+vec2(uT*.075,-uT*.03)),n2=fbm(o*vec2(.0042,.0060)-.7*w+vec2(-uT*.055,9.+uT*.04));
 float ph=o.x/b.x*3.1+o.y*.006+4.2*(w.x-.5)-uT*.30;n=.5+.34*sin(ph)+.62*(n-.5);n2=.5+.32*sin(ph*.9+2.6+uT*.09)+.62*(n2-.5);
 vec3 col=mix(cA,cB,smoothstep(.40,.84,n)*.85);col=mix(col,cC,smoothstep(.50,.84,n2)*.72);
 float br=clamp(.5+1.5*(n2-.5)-.6*(n-.5),0.,1.);
 // A: how long ago the light got here
 float dn=(fbm(p*.012+uT*.12)-.5)*90.*smoothstep(0.,200.,uR),d=length((p-uSrc)*vec2(1.,1.2))+dn,A=uR-d;
 float m=smoothstep(0.,170.,A),wave=smoothstep(-10.,95.,A)*exp(-max(A-95.,0.)/170.)*uW.w;
 // Glow: grows outwards from the edge
 vec2 dv=p-clamp(p,c-b+uRad,c+b-uRad);dv/=max(length(dv),.001);
 float rc=dv.y<0.?uReach.x:uReach.z;rc=mix(uReach.y,rc,smoothstep(0.,1.,abs(dv.y)));
 float n3=fbm(vec2(o.x*.0062,o.y*.006)+vec2(-uT*.10,uT*.13)+w*.6);
 float re=rc*uGrow*smoothstep(0.,380.,A)*(.72+.56*n3)+.01,x=max(sd,0.)/re;
 float aH=uW.y*m*exp(-pow(x,1.12))*(.52+.3*br);
 // Edge: a thin line with two bright spots walking round
 float pr=peri(o,b),run=.5+.5*cos(6.28318*(pr*2.-uT*.085)+2.2*(n-.5));run*=run;
 float line=exp(-sd*sd/1.5),soft=exp(-abs(sd)/(sd>0.?8.:6.));
 float aE=uW.x*m*(line*(.5+.5*run)+soft*(.1+.34*run));
 // Inner: a shallow layer of water on the floor of the box, sloshing by uSl
 float X=o.x/b.x,yb=b.y-o.y-uSl.x*X-uSl.y*cos(3.14159*X);
 float hg=20.+26.*n3,pool=exp(-pow(max(yb,0.)/hg,1.6))*(1.-smoothstep(0.,30.,-yb));
 float hug=exp(min(sd,0.)/15.)*.9,Pl=uPool*smoothstep(30.,420.,A);
 float aI=uW.z*m*mix(hug,pool,Pl)*(.58+.5*br);
 // Together
 float hot=clamp(wave,0.,1.);
 float out_=1.-(1.-aH*uK)*(1.-min(aE*(.45+.75*uK),1.))*(1.-hot*exp(-max(sd,0.)/9.)*.55*uK);
 float in_=1.-(1.-aI*uK*mix(1.,.8,uDark))*(1.-min(aE*(.45+.75*uK),1.))*(1.-hot*.62*uK);
 // Let the tail reach zero, or it is cut off at the edge of the canvas
 out_=max(out_-.006,0.)*1.006;
 vec3 hc=mix(col,cB,.25*line*uW.x),inn=mix(cP,hc,in_);
 vec3 lay=clamp(uDark>.5?(inn-cP)/(1.-cP):inn/max(cP,.01),0.,1.);
 vec4 r=mix(vec4(hc*out_,out_*mix(1.,.72,uDark)),vec4(lay,1.),ins);
 // Dither colour and alpha together: colour alone leaves rings in the glow
 r+=(h21(gl_FragCoord.xy+fract(uT)*61.)-.5)/255.*step(.0005,r.a)*vec4(1.,1.,1.,step(r.a,.998));
 gl_FragColor=r;}`;

const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

/** What the shader needs. Lengths are CSS pixels from the top left of the page */
export interface ComposerFrame {
  /** Device pixel ratio */
  uDpr: number;
  uRad: number;
  /** 1: continuous corners (squircle), 0: ordinary round ones */
  uSq: number;
  /** Time in the stream */
  uT: number;
  uDark: number;
  /** How far the light has come from uSrc */
  uR: number;
  /** Strength */
  uK: number;
  /** Inner light: how much of it lies on the floor rather than along the edge */
  uPool: number;
  /** How far the glow reaches, 0..1 */
  uGrow: number;
  uSrc: readonly number[];
  uSl: readonly number[];
  uBox: readonly number[];
  /** How much of each: edge, glow, inner, and the bright front while it spreads */
  uW: readonly number[];
  /** Reach of the glow: above, at the sides, below */
  uReach: readonly number[];
  cA: readonly number[];
  cB: readonly number[];
  cC: readonly number[];
  /** Colour of the composer itself */
  cP: readonly number[];
}
const NAMES = ['uDpr', 'uRad', 'uSq', 'uT', 'uDark', 'uR', 'uK', 'uPool', 'uGrow', 'uSrc', 'uSl', 'uBox', 'uW', 'uReach', 'cA', 'cB', 'cC', 'cP'] as const satisfies readonly (keyof ComposerFrame)[];

export class ComposerLight {
  private gl: WebGLRenderingContext | null;
  private pg: WebGLProgram | null = null;
  private par: { COMPLETION_STATUS_KHR: number } | null = null;
  private linked = false;
  private dead = false;
  private u: Record<string, WebGLUniformLocation | null> = {};

  constructor(
    readonly cv: HTMLCanvasElement,
    onBack: () => void,
  ) {
    this.gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    cv.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.pg = null;
      this.linked = false;
      onBack();
    });
    cv.addEventListener('webglcontextrestored', () => {
      this.setup();
      onBack();
    });
    this.setup();
  }

  private setup(): void {
    const gl = this.gl;
    if (!gl || this.dead || gl.isContextLost()) return;
    this.par = gl.getExtension('KHR_parallel_shader_compile');
    const pg = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VS],
      [gl.FRAGMENT_SHADER, FRAG],
    ] as const) {
      const s = gl.createShader(type);
      if (!s) return;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(pg, s);
    }
    gl.bindAttribLocation(pg, 0, 'a');
    gl.linkProgram(pg);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.pg = pg;
    this.linked = false;
  }

  /** Still compiling in the background */
  get pending(): boolean {
    return !!this.pg && !this.linked && !this.dead;
  }

  /** Compiled? wait: until it is */
  ready(wait = false): boolean {
    const { gl, pg } = this;
    if (!gl || !pg || this.dead || gl.isContextLost()) return false;
    if (this.linked) return true;
    if (!wait && this.par && !gl.getProgramParameter(pg, this.par.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(pg, gl.LINK_STATUS)) {
      console.warn('[tideglow] the composer light cannot be drawn:', gl.getProgramInfoLog(pg) || gl.getAttachedShaders(pg)?.map((s) => gl.getShaderInfoLog(s)).join(' '));
      this.dead = true;
      return false;
    }
    gl.useProgram(pg);
    for (const n of [...NAMES, 'uRes', 'uOff']) this.u[n] = gl.getUniformLocation(pg, n);
    this.linked = true;
    return true;
  }

  clear(): void {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return;
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** area: left, top, right, bottom on the canvas; the rest stays transparent. off: where the canvas is on the page */
  draw(f: ComposerFrame, area: readonly [number, number, number, number], off: readonly [number, number] = [0, 0]): void {
    const gl = this.gl;
    if (!gl || !this.ready()) return;
    const { width: W, height: H } = this.cv;
    gl.viewport(0, 0, W, H);
    this.clear();
    const d = f.uDpr;
    const x = Math.max(0, Math.floor(area[0] * d));
    const y = Math.max(0, Math.floor(H - area[3] * d));
    const x2 = Math.min(W, Math.ceil(area[2] * d));
    const y2 = Math.min(H, Math.ceil(H - area[1] * d));
    if (x2 <= x || y2 <= y) return;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x, y, x2 - x, y2 - y);
    gl.uniform2f(this.u.uRes!, W, H);
    gl.uniform2f(this.u.uOff!, off[0], off[1]);
    for (const n of NAMES) {
      const v = f[n] as number | readonly number[];
      const at = this.u[n]!;
      if (typeof v === 'number') gl.uniform1f(at, v);
      else if (v.length === 2) gl.uniform2fv(at, v as number[]);
      else if (v.length === 3) gl.uniform3fv(at, v as number[]);
      else gl.uniform4fv(at, v as number[]);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    this.dead = true;
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
  }
}
