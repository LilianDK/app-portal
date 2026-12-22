// Schwarzes Loch unter dem Mond, genau von vorn: schwarzer Kern, der weich ins Dunkle ausläuft, schmaler Lichtring,
// blauer Nebel, ein Staubwirbel mit funkelnden Punkten in Weiß und Gold, Lichtbögen, die sich ins Loch ziehen,
// und ein Blaupausenraster, das sich um das Loch krümmt. Zum Rand hin wird alles durchsichtig und geht
// so in das Raster der Seite über. Ohne WebGL bleibt nur die Beschriftung stehen.
export function startBlackHole(canvas) {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) { canvas.hidden = true; return; }
  const vs = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const fs = `precision highp float;
uniform vec2 R; uniform float T;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float swirl(vec2 p,float r,float an){
 float s=sin(an),k=cos(an);vec2 d=mat2(k,s,-s,k)*(p/r);
 return noise(d*3.+vec2(r*26.,r*9.))*.5+noise(d*7.+vec2(r*60.,-r*31.))*.3+noise(d*16.+vec2(-r*120.,r*40.))*.2;}
// Funken im Wirbel: Zellen in Ringen um das Loch, die mit dem Staub kreisen (innen schneller).
// Je Zelle höchstens ein Punkt, der unterschiedlich schnell aufblitzt; zum Lichtring hin dichter.
// "cross" gibt großen Funken ein kurzes Strahlenkreuz.
float sparks(vec2 p,float H,float cell,float dens,float size,float cross){
 float x=length(p)-H; if(x<0.||x>.32) return 0.;
 float b=floor(x/cell), rb=H+(b+.5)*cell;
 float w=.09/pow(rb,1.5);
 float N=floor(6.2832*rb/cell);
 float a=atan(p.y,p.x)+T*w;
 float ci=floor(fract(a/6.2832)*N);
 vec2 id=vec2(ci,b);
 float h=hash(id+11.3), j=hash(id+2.7), k=hash(id+5.1);
 if(h<mix(dens,1.,clamp(x/.3,0.,1.))) return 0.;
 float ang=(ci+.2+.6*j)/N*6.2832-T*w, rad=H+(b+.2+.6*k)*cell;
 vec2 d=(p-rad*vec2(cos(ang),sin(ang)))*R.y;
 float tw=pow(.5+.5*sin(T*(1.5+4.*j)+h*60.),5.);
 float s=exp(-dot(d,d)/(size*size));
 float c=cross*(exp(-abs(d.x)*.9-abs(d.y)*.18)+exp(-abs(d.y)*.9-abs(d.x)*.18));
 return (s+c)*tw*(1.-smoothstep(.2,.32,x));}
float fbm(vec2 p){return noise(p)*.5+noise(p*2.1+5.)*.3+noise(p*4.3-3.)*.2;}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*R)/R.y; float r=length(p), H=.215;
 // zum Rand hin durchsichtig, damit das Bild ohne Kante in das Raster der Seite übergeht
 float fade=smoothstep(.5,.22,length(p*vec2(.62,1.)));
 // Licht biegt sich: Raster und Sterne werden um das Loch herum verzerrt
 vec2 u=p*(1.-H*H*.8/max(r*r,H*H*.8));
 vec2 g=abs(fract(u*7.)-.5);
 float grid=smoothstep(.475,.5,max(g.x,g.y))*.3*fade;
 float x=max(r-H,0.), a=atan(p.y,p.x);
 // blauer Nebel um das Loch
 float neb=fbm(u*3.2+vec2(T*.012,-T*.008));
 vec3 light=mix(vec3(.12,.2,.75),vec3(.45,.4,.95),neb)*neb*neb*1.6*exp(-x*3.2)*fade;
 // Staubwirbel, innen schneller; zwei Phasen gegen endloses Aufwickeln
 float n=0.;
 for(int k=0;k<2;k++){float ph=fract(T*.03+float(k)*.5);
  n+=swirl(p,r,(ph-.5)*1.1/pow(r+.02,1.5)*.35+float(k)*2.)*(1.-abs(2.*ph-1.));}
 light+=mix(vec3(.3,.4,.95),vec3(.8,.84,1.),exp(-x*14.))*exp(-x*8.)*(.15+1.2*n*n)*.8;
 // Lichtspuren, die sich als Bögen ins Loch ziehen, unten rechts am stärksten
 float sp=a+log(x+.012)*1.9+T*.18;
 float arc=pow(max(sin(sp*9.+noise(vec2(a*3.,x*40.))*2.5),0.),24.)*exp(-x*16.)*smoothstep(0.,.015,x);
 light+=vec3(.85,.88,1.)*arc*(.35+1.3*pow(.5+.5*cos(a+.8),2.))*1.4;
 // Funkeln: viele kleine Punkte in Weiß und Gold, dazu wenige große mit Strahlenkreuz
 float s1=sparks(p,H,.011,.3,.9,0.), s2=sparks(p,H,.03,.8,1.7,.9);
 light+=mix(vec3(.95,.95,1.),vec3(1.,.82,.45),step(.75,hash(floor(p*90.))))*s1*1.7+vec3(1.,.95,.85)*s2*1.8;
 vec2 q=floor(u*30.),o=fract(u*30.)-.5; float h=hash(q);
 float star=h>.9?smoothstep(.12+.1*fract(h*37.),.0,length(o))*(.55+.45*sin(T*1.3+h*300.))*fade:0.;
 light+=mix(vec3(.85,.92,1.),vec3(1.,.8,.45),step(.97,h))*star;
 // schmaler Lichtring, zurückhaltend
 light+=vec3(.95,.95,1.)*(exp(-x*x*9000.)*.9+exp(-x*30.)*.25*(.7+.6*n));
 light=1.-exp(-light*1.2);
 vec3 col=light+vec3(.43,.82,1.)*grid;
 // der Kern läuft weich ins Dunkle aus
 float core=1.-smoothstep(H-.035,H+.006,r);
 float shade=exp(-x*7.)*.6*fade;
 float alpha=max(core,clamp(max(shade+grid,max(col.r,max(col.g,col.b))),0.,1.));
 col*=1.-core;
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
