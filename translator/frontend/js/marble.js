// The marbled background: one full-screen rectangle, coloured by a fragment shader.
// A fragment shader is a small program the graphics card runs once for every pixel.
//
// How the pattern works:
//   1. warp()  bends the coordinate space with a few sine waves, like combing wet ink.
//   2. d       is the distance from the seam, measured in that bent space.
//   3. s       is negative on one ink and positive on the other. Near the seam a sine
//              wave makes it flip sign many times, which folds the inks into thin layers.
// Shared with letters.js, so the letters can follow the very same folds.
const WARP = `
vec2 warp(vec2 q) {
    float t = uFlow;
    float a = 1.0 + 0.35 * uEnergy;
    q += a * 0.25 * sin(q.yx * 1.25 + vec2(t * 0.70, -t * 0.55) + vec2(0.4, 2.1));
    q += a * 0.19 * sin(q.yx * 2.50 + vec2(-t * 0.60, t * 0.80) + vec2(1.7, 0.3));
    q += a * 0.12 * sin(q.yx * 4.60 + vec2(t * 0.90, t * 0.50) + vec2(3.1, 5.2));
    q += a * 0.05 * sin(q.yx * 8.30 + vec2(-t * 0.70, t * 1.10) + vec2(0.9, 4.4));
    return q;
}`;

const MARBLE_VERTEX = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const MARBLE_FRAGMENT = `#version 300 es
precision highp float;
out vec4 outColour;

uniform vec2  uSize;      // canvas size in CSS pixels
uniform float uRatio;     // device pixels per CSS pixel
uniform float uUnit;      // CSS pixels per pattern unit
uniform vec2  uCentre;    // middle of the seam
uniform float uAngle;     // direction the seam faces; swap turns it by half a circle
uniform float uSeam;      // half width of the folded zone
uniform float uFold;      // how far the inks fold into each other
uniform float uFlow;      // slow clock
uniform float uEnergy;    // 0 at rest, 1 while translating
uniform vec2  uPointer;
uniform vec2  uStir;      // recent pointer movement
uniform vec3  uOldA, uNewA, uOldB, uNewB;
uniform vec3  uDropA, uDropB;   // x, y, radius of the ink drop that brings the new colour

const vec3 PAPER = vec3(0.984, 0.957, 0.902);

${WARP}

// Signed distance to the edge of a spreading drop: positive inside.
float dropEdge(vec3 drop, vec2 q, vec2 bent) {
    vec2 from = mix(q, bent, 0.8) - drop.xy / uUnit;
    float lobes = 0.10 * sin(atan(from.y, from.x) * 3.0 + uFlow) + 0.06 * sin(atan(from.y, from.x) * 7.0);
    return drop.z * (1.0 + lobes) - length(from);
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
    vec2 px = vec2(gl_FragCoord.x / uRatio, uSize.y - gl_FragCoord.y / uRatio);
    vec2 q = px / uUnit;

    // The pointer drags the ink locally, like a stylus.
    vec2 away = (px - uPointer) / uUnit;
    q -= uStir * exp(-dot(away, away) * 5.0);

    vec2 bent = warp(q);
    vec2 facing = vec2(cos(uAngle), sin(uAngle));
    float d = dot(bent - uCentre / uUnit, facing);
    float along = dot(bent - uCentre / uUnit, vec2(-facing.y, facing.x));

    // g runs from -1 to 1 across the seam. The two sines are odd functions, so turning
    // the seam by half a circle gives the same pattern with the inks exchanged.
    float g = d / (uSeam / uUnit) * (1.0 - 0.22 * uEnergy);
    float folds = sin(d * 27.0) + 0.55 * sin(d * 61.0);
    float s = g + uFold * folds * exp(-g * g * 0.42);
    float w = max(fwidth(s), 0.0001);
    float side = smoothstep(-w, w, s);

    float edgeA = dropEdge(uDropA, q, bent);
    float edgeB = dropEdge(uDropB, q, bent);
    vec3 a = mix(uOldA, uNewA, smoothstep(-0.005, 0.005, edgeA));
    vec3 b = mix(uOldB, uNewB, smoothstep(-0.005, 0.005, edgeB));
    vec3 colour = mix(a, b, side);

    // Combed contours across the calm areas: narrow bands of the same ink, slightly
    // deeper. They only darken, so text contrast is never lower than on the plain ink.
    float comb = abs(d) * 6.0 + 0.9 * cos(d * 3.3) + 0.55 * cos(along * 1.7) + 0.25 * cos(along * 4.3);
    float cw = fwidth(comb);
    float cell = fract(comb);
    float thin = smoothstep(0.0, cw, cell) * (1.0 - smoothstep(0.16, 0.16 + cw, cell));
    float wide = smoothstep(0.42, 0.42 + cw, cell) * (1.0 - smoothstep(0.80, 0.80 + cw, cell));
    float level = 0.5 + 0.5 * cos(floor(comb) * 2.4);
    // Ink pools: density drifts slowly, and each band is deeper along one edge.
    float pool = 0.5 + 0.25 * cos(d * 2.1) + 0.25 * cos(along * 1.9 + d * d);
    colour *= 1.0 - 0.13 * pool - 0.09 * cell * cell;
    float strength = mix(0.55, 1.0, exp(-g * g * 0.10));    // quieter behind the text
    colour *= 1.0 - strength * (0.20 * thin + 0.16 * wide * level);

    // Paper shows through where two layers touch. It fades out before the text columns.
    float reach = abs(dot(px - uCentre, facing)) / uSeam;
    float vein = (1.0 - smoothstep(w * 0.4, w * 1.8, abs(s))) * (1.0 - smoothstep(0.75, 1.25, reach));
    vein *= 1.0 - smoothstep(0.35, 0.9, w);     // layers too thin to draw cleanly
    float rimA = (1.0 - side) * (1.0 - smoothstep(0.004, 0.011, abs(edgeA)));
    float rimB = side * (1.0 - smoothstep(0.004, 0.011, abs(edgeB)));
    vein = max(vein, 0.7 * max(rimA, rimB));
    colour = mix(colour, PAPER, vein * 0.8);

    colour *= 1.0 - 0.03 * hash(floor(gl_FragCoord.xy));
    outColour = vec4(colour, 1.0);
}`;

function compileProgram(gl, vertexSource, fragmentSource) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const logs = gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join("\n");
        throw new Error("Shader failed: " + gl.getProgramInfoLog(program) + logs);
    }
    // Look up every uniform once, by name.
    const uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
        const name = gl.getActiveUniform(program, i).name;
        uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
}

class Marble {
    constructor(gl) {
        this.gl = gl;
        Object.assign(this, compileProgram(gl, MARBLE_VERTEX, MARBLE_FRAGMENT));
        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        // One triangle larger than the screen covers it with fewer vertices than a rectangle.
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const at = gl.getAttribLocation(this.program, "aPos");
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    }

    draw(v) {
        const { gl, uniforms: u } = this;
        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);
        gl.disable(gl.BLEND);
        gl.uniform2f(u.uSize, v.width, v.height);
        gl.uniform1f(u.uRatio, v.ratio);
        gl.uniform1f(u.uUnit, v.unit);
        gl.uniform2f(u.uCentre, v.centreX, v.centreY);
        gl.uniform1f(u.uAngle, v.angle);
        gl.uniform1f(u.uSeam, v.seam);
        gl.uniform1f(u.uFold, v.fold);
        gl.uniform1f(u.uFlow, v.flow);
        gl.uniform1f(u.uEnergy, v.energy);
        gl.uniform2f(u.uPointer, v.pointerX, v.pointerY);
        gl.uniform2f(u.uStir, v.stirX, v.stirY);
        const [a, b] = v.inks;
        gl.uniform3fv(u.uOldA, a.old);
        gl.uniform3fv(u.uNewA, a.now);
        gl.uniform3f(u.uDropA, a.x, a.y, a.radius);
        gl.uniform3fv(u.uOldB, b.old);
        gl.uniform3fv(u.uNewB, b.now);
        gl.uniform3f(u.uDropB, b.x, b.y, b.radius);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
}
