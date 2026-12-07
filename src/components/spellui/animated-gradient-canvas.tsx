import { useEffect, useRef } from 'react';
import type { AnimatedGradientConfig } from './animated-gradient';

const VERTEX_SHADER = `#version 300 es
in vec4 a_position;
void main() {
  gl_Position = a_position;
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
uniform vec3 u_color1;
uniform vec3 u_color2;
uniform vec3 u_color3;
uniform float u_swirl;

out vec4 fragColor;

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = uv - 0.5;
  p.x *= u_resolution.x / max(u_resolution.y, 1.0);
  float t = u_time * 0.18;
  float wobble = 0.08 + u_swirl * 0.0012;

  vec2 a = vec2(-0.38 + sin(t * 0.7) * wobble, 0.24 + cos(t * 1.1) * wobble);
  vec2 b = vec2(0.42 + cos(t * 0.6) * wobble, -0.12 + sin(t * 0.9) * wobble);
  vec2 c = vec2(0.04 + sin(t * 0.5) * wobble, -0.44 + cos(t * 0.8) * wobble);

  float d1 = exp(-dot(p - a, p - a) * 3.2);
  float d2 = exp(-dot(p - b, p - b) * 4.1);
  float d3 = exp(-dot(p - c, p - c) * 3.0);

  vec3 col = u_color1;
  col += u_color2 * d1 * 3.4;
  col += u_color3 * d2 * 3.0;
  col += mix(u_color2, u_color3, 0.5) * d3 * 2.2;

  float glow = clamp(d1 + d2 + d3, 0.0, 1.0);
  col = mix(u_color1, col, 0.35 + glow * 0.65);
  col += vec3(0.012) * glow;

  fragColor = vec4(col, 1.0);
}`;

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map(char => char + char).join('') : value;
  const parsed = Number.parseInt(full, 16);
  return [
    ((parsed >> 16) & 255) / 255,
    ((parsed >> 8) & 255) / 255,
    (parsed & 255) / 255,
  ];
}

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export default function AnimatedGradientCanvas({ config }: { config: AnimatedGradientConfig }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) return;

    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vertex || !fragment) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const position = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uniforms = {
      resolution: gl.getUniformLocation(program, 'u_resolution'),
      time: gl.getUniformLocation(program, 'u_time'),
      color1: gl.getUniformLocation(program, 'u_color1'),
      color2: gl.getUniformLocation(program, 'u_color2'),
      color3: gl.getUniformLocation(program, 'u_color3'),
      swirl: gl.getUniformLocation(program, 'u_swirl'),
    };

    const color1 = hexToRgb(config.color1);
    const color2 = hexToRgb(config.color2);
    const color3 = hexToRgb(config.color3);
    gl.uniform3f(uniforms.color1, ...color1);
    gl.uniform3f(uniforms.color2, ...color2);
    gl.uniform3f(uniforms.color3, ...color3);
    gl.uniform1f(uniforms.swirl, config.swirl);

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
        gl.uniform2f(uniforms.resolution, width, height);
      }
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    let frame = 0;
    const start = performance.now();
    const speedFactor = Math.max(0.2, config.speed / 25);

    const render = (now: number) => {
      gl.uniform1f(uniforms.time, ((now - start) / 1000) * speedFactor);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      frame = requestAnimationFrame(render);
    };

    const startLoop = () => {
      if (frame === 0) frame = requestAnimationFrame(render);
    };
    const stopLoop = () => {
      if (frame !== 0) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };

    const onVisibility = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };

    document.addEventListener('visibilitychange', onVisibility);
    startLoop();

    return () => {
      stopLoop();
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      gl.deleteBuffer(buffer);
    };
  }, [config]);

  return <canvas ref={canvasRef} aria-hidden="true" className="animatedGradientCanvas" />;
}
