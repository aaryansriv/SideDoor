// Adapted from Stencil Labs Template by Kedhareswer Naidu (MIT). See STENCIL-LICENSE.txt.
import * as React from "react";

function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}
function hexToRgb(
  hex: string,
  fallback: [number, number, number] = [1, 0.42, 0.1],
): [number, number, number] {
  const m = hex.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return fallback;
  let h = m[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
const CLAY_VERT = `#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.0-1.0,0.0,1.0);}`;

const CLAY_FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;uniform float uTime;uniform vec2 uRot;uniform vec3 uAccent;uniform vec3 uBg;uniform float uFloor;uniform float uZoom;
out vec4 outColor;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float sdBox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0)-r;}
float sdCyl(vec3 p,float h,float r,float rr){vec2 d=vec2(length(p.xz)-r+rr,abs(p.y)-h+rr);return min(max(d.x,d.y),0.0)+length(max(d,0.0))-rr;}
float sdTorus(vec3 p,vec2 t){vec2 q=vec2(length(p.xz)-t.x,p.y);return length(q)-t.y;}
float smin(float a,float b,float k){float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0);return mix(b,a,h)-k*h*(1.0-h);}
vec2 U(vec2 a,vec2 b){return a.x<b.x?a:b;}
vec2 rings(vec3 p){
  vec2 r=vec2(sdTorus(p-vec3(-0.78,0.0,0.0),vec2(0.52,0.15)),0.0);
  vec3 q=p;q.yz=rot(1.5708)*q.yz;r=U(r,vec2(sdTorus(q,vec2(0.52,0.15)),1.0));
  vec3 w=p-vec3(0.78,0.0,0.0);r=U(r,vec2(sdTorus(w,vec2(0.52,0.15)),0.0));
  return r;}
vec2 map(vec3 p){
  p.y-=sin(uTime*1.3)*0.035;
  p.xz=rot(uRot.x)*p.xz;p.yz=rot(uRot.y)*p.yz;
  return rings(p);}
vec3 nrm(vec3 p){vec2 e=vec2(0.0015,-0.0015);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
float shadow(vec3 ro,vec3 rd){float res=1.0,t=0.03;for(int i=0;i<40;i++){float h=map(ro+rd*t).x;res=min(res,9.0*h/t);t+=clamp(h,0.02,0.25);if(res<0.002||t>6.0)break;}return clamp(res,0.0,1.0);}
float occl(vec3 p,vec3 n){float o=0.0,s=1.0;for(int i=0;i<5;i++){float h=0.02+0.11*float(i);o+=(h-map(p+n*h).x)*s;s*=0.75;}return clamp(1.0-1.7*o,0.0,1.0);}
void main(){
  vec2 uv=(gl_FragCoord.xy-0.5*uRes)/min(uRes.x,uRes.y);
  vec3 ro=vec3(0.0,1.1*uFloor,4.9)/uZoom;
  vec3 ta=vec3(0.0,-0.12*uFloor,0.0);
  vec3 ww=normalize(ta-ro);vec3 uu=normalize(cross(ww,vec3(0.0,1.0,0.0)));vec3 vv=cross(uu,ww);
  vec3 rd=normalize(uv.x*uu+uv.y*vv+1.9*ww);
  vec3 L=normalize(vec3(-0.55,0.85,0.62));
  vec3 bg=pow(uBg,vec3(2.2));
  vec3 col=bg;float alpha=uFloor;
  float t=0.0;float m=-1.0;
  for(int i=0;i<110;i++){vec2 h=map(ro+rd*t);if(h.x<0.0008){m=h.y;break;}t+=h.x;if(t>12.0)break;}
  float tf=uFloor>0.5?(-1.1-ro.y)/rd.y:-1.0;
  if(m>-0.5&&(tf<0.0||t<tf)){
    vec3 p=ro+rd*t;vec3 n=nrm(p);
    float oc=occl(p,n);
    float dif=clamp(dot(n,L),0.0,1.0)*shadow(p+n*0.01,L);
    float sky=0.5+0.5*n.y;
    float fre=pow(clamp(1.0+dot(n,rd),0.0,1.0),3.0);
    vec3 alb=m<0.5?vec3(0.74,0.74,0.72):m<1.5?pow(uAccent,vec3(2.2)):m<2.5?vec3(0.012):vec3(1.0);
    vec3 lin=dif*vec3(1.3,1.24,1.14)+sky*oc*vec3(0.46,0.49,0.54)+(1.0-sky)*oc*vec3(0.16,0.15,0.14);
    col=alb*lin;
    bool glossy=m>1.5&&m<2.5;
    float spe=pow(clamp(dot(reflect(rd,n),L),0.0,1.0),glossy?60.0:14.0);
    col+=spe*(0.25+dif)*(glossy?0.9:0.07);
    col+=fre*oc*(glossy?0.1:0.06);
    if(m>2.5)col=vec3(1.7,1.66,1.6);
    alpha=1.0;
  }else if(tf>0.0){
    vec3 p=ro+rd*tf;
    float sh=shadow(p+vec3(0.0,0.01,0.0),L);
    float oc=0.6+0.4*clamp(map(p).x/0.6,0.0,1.0);
    col=bg*mix(0.74,1.0,sh)*oc;
    alpha=1.0;
  }
  col=col/(1.0+0.12*col);
  col=pow(clamp(col,0.0,1.0),vec3(1.0/2.2));
  outColor=vec4(col*alpha,alpha);
}`;

type ClayFrame = {
  yaw: number;
  pitch: number;
  time: number;
  accent: string;
  bg: string;
  floor: boolean;
  zoom: number;
};
type Clay = { draw: (f: ClayFrame) => void; lose: () => void };

function createClay(canvas: HTMLCanvasElement, preserve: boolean): Clay | null {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      preserveDrawingBuffer: preserve,
    });
  } catch {
    gl = null;
  }
  if (!gl) return null;
  const g = gl;
  const sh = (type: number, src: string) => {
    const s = g.createShader(type);
    if (!s) return null;
    g.shaderSource(s, src);
    g.compileShader(s);
    return g.getShaderParameter(s, g.COMPILE_STATUS) ? s : null;
  };
  const vs = sh(g.VERTEX_SHADER, CLAY_VERT);
  const fs = sh(g.FRAGMENT_SHADER, CLAY_FRAG);
  const prog = g.createProgram();
  if (!vs || !fs || !prog) return null;
  g.attachShader(prog, vs);
  g.attachShader(prog, fs);
  g.linkProgram(prog);
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) return null;
  const u = (n: string) => g.getUniformLocation(prog, n);
  const loc = {
    res: u("uRes"),
    time: u("uTime"),
    rot: u("uRot"),
    accent: u("uAccent"),
    bg: u("uBg"),
    floor: u("uFloor"),
    zoom: u("uZoom"),
  };
  const vao = g.createVertexArray();
  return {
    draw(f) {
      g.viewport(0, 0, canvas.width, canvas.height);
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
      g.useProgram(prog);
      g.bindVertexArray(vao);
      g.uniform2f(loc.res, canvas.width, canvas.height);
      g.uniform1f(loc.time, f.time);
      g.uniform2f(loc.rot, f.yaw, f.pitch);

      g.uniform3fv(loc.accent, hexToRgb(f.accent));
      g.uniform3fv(loc.bg, hexToRgb(f.bg, [0.9, 0.9, 0.89]));
      g.uniform1f(loc.floor, f.floor ? 1 : 0);
      g.uniform1f(loc.zoom, f.zoom);
      g.drawArrays(g.TRIANGLES, 0, 3);
    },
    lose() {
      g.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
function useReducedMotion() {
  const [reduced, setReduced] = React.useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  React.useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setReduced(mq.matches);
    read();
    mq.addEventListener?.("change", read);
    return () => mq.removeEventListener?.("change", read);
  }, []);
  return reduced;
}

export default function ClayObject({
  accent,
  label,
  className,
  hint,
  zoom = 1,
}: {
  accent: string;
  label: string;
  className?: string;
  hint?: string;
  zoom?: number;
}) {
  const wrap = React.useRef(null as HTMLDivElement | null);
  const canvasRef = React.useRef(null as HTMLDivElement | null);
  const [failed, setFailed] = React.useState(false);
  const [drag, setDrag] = React.useState(false);
  const reduced = useReducedMotion();
  const st = React.useRef({
    yaw: 0.36,
    pitch: -0.48,
    vel: 0.35,
    tPitch: -0.48,
    drag: false,
    lastX: 0,
    lastT: 0,
    dirty: true,
    accent,
  });
  React.useEffect(() => {
    st.current.accent = accent;
    st.current.dirty = true;
  }, [accent]);

  React.useEffect(() => {
    const host = canvasRef.current;
    const box = wrap.current;
    if (!host || !box) return;
    // a fresh canvas per run: a context lost on cleanup can't be revived on the same element
    const canvas = document.createElement("canvas");
    host.appendChild(canvas);
    const clay = reduced ? null : createClay(canvas, false);
    if (!clay) {
      canvas.remove();
      setFailed(true);
      return;
    }
    const s = st.current;
    setFailed(false);
    let raf = 0;
    let visible = true;
    let last = performance.now();
    let time = 0;
    const size = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5, 760 / r.width);
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      s.dirty = true;
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) {
        last = performance.now();
        loop();
      }
    });
    io.observe(box);
    const loop = () => {
      cancelAnimationFrame(raf);
      if (!visible) return;
      const now = performance.now();
      if (now - last < 32 && !s.dirty && !s.drag) {
        raf = requestAnimationFrame(loop);
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!reduced) time += dt;
      if (!s.drag) {
        // ease back to the idle spin after a flick
        const idle = reduced ? 0 : 0.35;
        s.vel += (idle - s.vel) * Math.min(1, dt * 1.6);
      }
      s.yaw += s.vel * dt;
      s.pitch += (s.tPitch - s.pitch) * Math.min(1, dt * 5);
      const moving =
        !reduced ||
        s.drag ||
        Math.abs(s.vel) > 0.001 ||
        Math.abs(s.tPitch - s.pitch) > 0.001;
      if (moving || s.dirty) {
        clay.draw({
          yaw: s.yaw,
          pitch: s.pitch,
          time,
          accent: s.accent,
          bg: "#000000",
          floor: false,
          zoom,
        });
        s.dirty = false;
      }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      clay.lose();
      canvas.remove();
    };
  }, [reduced, zoom]);

  const onDown = (e: React.PointerEvent) => {
    if (failed) return;
    const s = st.current;
    s.drag = true;
    s.lastX = e.clientX;
    s.lastT = performance.now();
    s.vel = 0;
    setDrag(true);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const s = st.current;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    s.tPitch = -0.48 + ((e.clientY - r.top) / r.height - 0.5) * 0.7;
    if (!s.drag) return;
    const now = performance.now();
    const dx = e.clientX - s.lastX;
    const dt = Math.max(1, now - s.lastT) / 1000;
    s.yaw += dx * 0.012;
    s.vel = clamp((dx * 0.012) / dt, -9, 9);
    s.lastX = e.clientX;
    s.lastT = now;
  };
  const onUp = () => {
    st.current.drag = false;
    setDrag(false);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      st.current.vel += e.key === "ArrowLeft" ? -2.5 : 2.5;
    }
  };

  return (
    <div
      ref={wrap}
      className={"sl-clay " + (className ?? "")}
      data-drag={drag}
      data-static={failed}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => (st.current.tPitch = -0.48)}
      onKeyDown={onKey}
      tabIndex={failed ? -1 : 0}
      role="img"
      aria-label={
        failed ? label : label + ". Drag, or use the arrow keys, to spin it."
      }
    >
      <div className="sl-clay-in">
        <div
          ref={canvasRef}
          className={failed ? "sl-fallback" : "sl-clay-gl"}
        />
      </div>
      {hint && !failed ? <span className="sl-clay-hint">{hint}</span> : null}
    </div>
  );
}
