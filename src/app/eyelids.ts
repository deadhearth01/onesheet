/**
 * Keeps the character's eyes shut for as long as we like. Its library only shuts them for a blink,
 * so this sets the same "how open are the eyes" value right before each frame is drawn.
 * If a later version renames that value, nothing breaks: the eyes just stay open.
 */
export function controlEyelids(canvas: HTMLCanvasElement, areShut: () => boolean): void {
  const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
  if (!gl) return;
  const draw = gl.drawArrays.bind(gl);
  const places = new Map<WebGLProgram, WebGLUniformLocation | null>();
  let openness = 1;
  let last = performance.now();

  gl.drawArrays = (...shape) => {
    const now = performance.now();
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Closing is quicker than opening, like real eyelids.
    openness = areShut() ? Math.max(0, openness - elapsed * 9) : Math.min(1, openness + elapsed * 5);
    if (openness < 1) {
      const program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
      if (program) {
        if (!places.has(program)) places.set(program, gl.getUniformLocation(program, "uOpen"));
        gl.uniform2f(places.get(program) ?? null, openness, openness);
      }
    }
    draw(...shape);
  };
}
