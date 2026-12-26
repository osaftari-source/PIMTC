// The 3D tennis ball. A small WebGL shader works out every pixel of the ball:
// felt, seam, printed crest, light. No library and no model file to download.
window.makeBall = canvas => {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}';
  // The felt never changes, so it is worked out once and kept on the six sides of a cube
  const FELT = `
precision highp float;
varying vec2 v;
uniform mat3 side;
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float felt(vec3 q){ return noise(q*22.)*.45+noise(q*55.+3.)*.33+noise(q*vec3(120.,150.,130.))*.22; }
void main(){
  vec3 q=normalize(side*vec3(v,1.));
  float h=felt(q), e=.02;
  vec3 bump=vec3(felt(q+vec3(e,0,0)),felt(q+vec3(0,e,0)),felt(q+vec3(0,0,e)))-h;
  gl_FragColor=vec4(bump+.5,h);
}`;
  const FRAG = `
precision highp float;
varying vec2 v;
uniform mat3 turn;      // screen to ball
uniform samplerCube cloth;
uniform sampler2D crest;
uniform float hasCrest, px;   // px: size of one pixel
void main(){
  vec2 p=v*1.06;
  float d=length(p);
  // stray fibres soften the outline
  float a=atan(p.y,p.x);
  vec3 rim=turn*vec3(cos(a),sin(a),0.);
  float edge=.965+.06*textureCube(cloth,rim).a;
  float alpha=1.-smoothstep(edge-.018-px,edge+px,d);
  if(alpha<=0.){ gl_FragColor=vec4(0.); return; }
  vec3 n=vec3(p,sqrt(max(0.,1.-d*d)));
  if(d>1.) n=vec3(p/d,0.);
  vec3 q=turn*n;
  // seam: the curve x*x - y*y = k*z on the ball
  float k=.5, f=q.x*q.x-q.y*q.y-k*q.z;
  vec3 g=vec3(2.*q.x,-2.*q.y,-k); g-=q*dot(g,q);
  float s=abs(f)/max(length(g),.2);
  float w=.034, line=1.-smoothstep(w-px*1.5,w+px*1.5+.006,s);
  float groove=smoothstep(w+.05,w,s)*(1.-line);
  vec4 c=textureCube(cloth,q);
  float h=c.a;
  vec3 bump=c.rgb-.5;
  vec3 m=normalize(n-(bump*turn)*(1.-line)*1.5);
  vec3 col=mix(vec3(.60,.70,.07),vec3(.86,.93,.22),h*1.25);
  if(hasCrest>.5 && q.z>.3){
    vec2 uv=q.xy/1.12+.5;
    if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){
      vec4 t=texture2D(crest,vec2(uv.x,1.-uv.y));
      float ink=t.a*(1.-smoothstep(.25,.75,dot(t.rgb/max(t.a,.01),vec3(.33))));
      col=mix(col,vec3(.035,.10,.20),ink*(.80+.2*h));
    }
  }
  col=mix(col,vec3(.93,.94,.88),line);
  col*=1.-.45*groove;
  vec3 L=normalize(vec3(-.45,.72,.62));
  float dif=smoothstep(-.25,1.,dot(m,L));
  float back=pow(1.-n.z,2.4);
  vec3 light=vec3(.10,.15,.24)+vec3(1.12,1.08,.98)*dif+vec3(.10,.22,.42)*max(0.,dot(m,normalize(vec3(.6,-.6,.1))))*.8;
  col*=light;
  col+=back*vec3(.34,.40,.16)*smoothstep(-.3,.7,dot(n,L))*(1.-.5*line);
  gl_FragColor=vec4(min(col,1.)*alpha,alpha);
}`;
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = src => {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, src));
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    return p;
  };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const bake = program(FELT), size = innerWidth < 900 ? 512 : 1024, cloth = gl.createTexture(), target = gl.createFramebuffer();
  gl.useProgram(bake);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, cloth);
  const FACES = [[0, 0, -1, 0, -1, 0, 1, 0, 0], [0, 0, 1, 0, -1, 0, -1, 0, 0], [1, 0, 0, 0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, -1, 0, -1, 0], [1, 0, 0, 0, -1, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, -1]];
  FACES.forEach((_, i) => gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null));
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.viewport(0, 0, size, size);
  FACES.forEach((m, i) => {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, cloth, 0);
    gl.uniformMatrix3fv(gl.getUniformLocation(bake, 'side'), false, m);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.activeTexture(gl.TEXTURE0);

  const prog = program(FRAG);
  gl.useProgram(prog);
  gl.uniform1i(gl.getUniformLocation(prog, 'cloth'), 1);
  const at = name => gl.getUniformLocation(prog, name);
  const U = { turn: at('turn'), has: at('hasCrest'), px: at('px') };
  const ball = {
    // rx, ry, rz in radians; size in screen pixels across
    draw(rx, ry, rz, size, hand) {
      const want = Math.min(innerWidth < 900 ? 800 : 1100, [128, 256, 512, 800, 1100].find(n => n >= size * Math.min(devicePixelRatio, 2)) || 1100);
      if (canvas.width !== want) { canvas.width = canvas.height = want; gl.viewport(0, 0, want, want); }
      const [a, b, c, d, e, f] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
      // columns of (Rx * Ry * Rz) transposed
      let m = [
        c * e, -c * f, d,
        a * f + b * d * e, a * e - b * d * f, -b * c,
        b * f - a * d * e, b * e + a * d * f, a * c];
      if (hand) {                                          // the visitor's own spin, a quaternion, comes last
        const [w, x, y, z] = hand;
        const h = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
        m = m.map((_, i) => { const col = i / 3 | 0, row = i % 3; return m[row] * h[col] + m[row + 3] * h[col + 3] + m[row + 6] * h[col + 6]; });
      }
      gl.uniformMatrix3fv(U.turn, false, m);
      gl.uniform1f(U.px, 2.12 / want);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
  const img = new Image();
  img.onload = () => {
    const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 });
    const h = 1024 * img.height / img.width;
    c.getContext('2d').drawImage(img, 0, (1024 - h) / 2, 1024, h);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.uniform1f(U.has, 1);
    ball.onready?.();
  };
  img.src = 'icons/crest.webp';
  return ball;
};
