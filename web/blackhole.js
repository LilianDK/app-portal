// Schwarzes Loch unter dem Mond: WebGL-Shader, der Lichtstrahlen um das Loch biegt.
// Die Akkretionsscheibe erscheint dadurch über und unter dem Kern, dazu ein schmaler Lichtring
// und ein gekrümmtes Blaupausenraster, das zum Rand hin durchsichtig wird und so in das
// Raster der Seite übergeht. Ohne WebGL bleibt nur die Beschriftung stehen.
export function startBlackHole(canvas) {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) { canvas.hidden = true; return; }
  const vs = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const fs = `precision highp float;
uniform vec2 R; uniform float T;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
// Raster und Sterne aus der abgelenkten Blickrichtung, vorab mit Deckkraft multipliziert
vec4 sky(vec3 d,float fade){
 vec2 u=d.xy/max(abs(d.z),.15)*7.;
 vec2 g=abs(fract(u)-.5);
 float l=smoothstep(.46,.5,max(g.x,g.y));
 vec2 s=u*2.3,q=floor(s);float h=hash(q);
 float st=h>.9?smoothstep(.09,.0,length(fract(s)-.5))*(.6+.4*sin(T*1.5+h*90.)):0.;
 float a=clamp(l*.38+st,0.,1.)*fade*(d.z<0.?1.:.6);
 return vec4(mix(vec3(.43,.86,1.),vec3(.55,.95,1.),st)*a,a);}
vec4 disk(vec3 p,vec3 v){
 float r=length(p.xz);
 float e=smoothstep(2.5,3.1,r)*smoothstep(8.2,4.2,r);
 if(e<=0.) return vec4(0.);
 float a=atan(p.z,p.x);
 float n=0.;
 for(int k=0;k<2;k++){
  float ph=fract(T*.05+float(k)*.5);
  float an=a+(ph-.5)*20.*2.6/pow(r,1.5);
  vec2 q=vec2(cos(an),sin(an))*1.6;
  float m=noise(vec2(r*5.,0.)+q*1.3+float(k)*17.)*.6+noise(vec2(r*13.,3.)+q*2.5)*.4;
  n+=m*(1.-abs(2.*ph-1.));}
 vec3 dir=normalize(vec3(-p.z,0.,p.x));
 float beam=pow(1./(1.+.42*dot(dir,normalize(v))*sqrt(3./r)),3.);
 float t=smoothstep(8.,2.8,r);
 vec3 col=mix(vec3(.95,.3,.05),vec3(1.,.86,.6),t*t);
 float b=e*(.25+1.3*n*n)*beam*(.35+1.7*t);
 return vec4(col*b*1.5,clamp(e*(.35+n*.8),0.,.95));}
void main(){
 vec2 uv=(gl_FragCoord.xy-.5*R)/R.y;
 // zum Rand hin durchsichtig, damit das Bild ohne Kante im Hintergrund verschwindet
 float fade=smoothstep(.5,.12,length(uv*vec2(.72,1.05)));
 float tl=-.16; uv=mat2(cos(tl),-sin(tl),sin(tl),cos(tl))*uv;
 float inc=.13;
 vec3 ro=vec3(0.,sin(inc),cos(inc))*17.;
 vec3 f=normalize(-ro),rt=vec3(1.,0.,0.),up=cross(rt,f);
 vec3 v=normalize(f*1.35+rt*uv.x+up*uv.y);
 vec3 p=ro; vec3 h=cross(p,v); float h2=dot(h,h);
 vec3 col=vec3(0.); float tr=1.; bool hit=false;
 for(int i=0;i<220;i++){
  float r=length(p);
  if(r<1.){hit=true;break;}
  if(r>19.) break;
  float dt=clamp(r*.07,.03,.9);
  vec3 a=-1.5*h2*p/pow(r,5.);
  vec3 q=p+v*dt+.5*a*dt*dt;
  if(p.y*q.y<0.){
   vec3 m=mix(p,q,p.y/(p.y-q.y));
   vec4 d=disk(m,v); col+=tr*d.rgb; tr*=1.-d.a;}
  v+=a*dt; p=q;}
 float alpha;
 if(hit){ alpha=1.; }
 else{
  vec3 d=normalize(v); d.yz=mat2(cos(inc),sin(inc),-sin(inc),cos(inc))*d.yz;
  vec4 s=sky(d,fade); col+=tr*s.rgb; alpha=1.-tr*(1.-s.a);}
 col=1.-exp(-col);
 col=pow(col,vec3(.9));
 gl_FragColor=vec4(min(col,vec3(alpha)),alpha);}`;
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.hidden = true; return; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uR = gl.getUniformLocation(prog, "R"), uT = gl.getUniformLocation(prog, "T");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let last = -1;

  function draw(ms) {
    requestAnimationFrame(draw);
    // Nur zeichnen, solange die Startseite zu sehen ist; höchstens 30 Bilder je Sekunde
    if (document.hidden || !canvas.offsetParent || ms - last < 33) return;
    if (still.matches && last >= 0 && canvas.width === Math.round(canvas.clientWidth * scale())) return;
    last = ms;
    const w = Math.round(canvas.clientWidth * scale()), h = Math.round(canvas.clientHeight * scale());
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(uR, w, h);
    gl.uniform1f(uT, still.matches ? 7 : ms / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const scale = () => Math.min(devicePixelRatio || 1, 1.5, 700 / Math.max(canvas.clientWidth, 1));
  requestAnimationFrame(draw);
}
