// Letters that travel. The visible source text is turned into thousands of points,
// the points circulate in the seam while the server works, and then they settle
// into the exact shapes of the translated text.

const LONGEST_FLIGHT = 3000;

const LETTERS_VERTEX = `#version 300 es
in vec2 aFrom;
in vec2 aTo;
in vec4 aSeed;            // x, y random; z leaving order; w arriving order

uniform vec2  uSize, uCentre;
uniform float uRatio, uAngle, uSeam, uLength, uClock;
uniform float uUnit, uFlow, uEnergy, uChannel;
uniform float uLift, uLand, uFade;
uniform vec2  uDot;       // point size at the source and at the target
out float vAlpha;

${WARP}

float stagger(float progress, float order) {
    float t = clamp(progress * 1.55 - order * 0.55, 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}

void main() {
    vec2 facing = vec2(cos(uAngle), sin(uAngle));
    vec2 side = vec2(-facing.y, facing.x);

    // Position in the stream that runs along the seam.
    float run = fract(aSeed.x + uClock * (0.05 + 0.07 * aSeed.y));
    float along = (run - 0.5) * uLength;

    // Follow the ink. Each point belongs to one of seven lanes. Starting on the straight
    // seam, step sideways until the bent distance (d in marble.js) matches its lane.
    float lane = (floor(aSeed.y * 7.0) - 3.0) / 3.0 + (fract(aSeed.y * 7.0) - 0.5) * 0.13;
    float wanted = lane * uSeam * 0.85 / uUnit;
    vec2 stream = uCentre + side * along;
    for (int i = 0; i < 6; i++) {
        float d = dot(warp(stream / uUnit) - uCentre / uUnit, facing);
        stream -= facing * (d - wanted) * uUnit * 0.7;
    }

    float lift = stagger(uLift, aSeed.z);
    float land = stagger(uLand, aSeed.w);
    vec2 pos = mix(aFrom, stream, lift);
    pos = mix(pos, aTo, land);

    // Curve the flight so the points sweep instead of sliding in straight lines.
    float swing = sin(3.14159 * lift) * (1.0 - land) + sin(3.14159 * land);
    pos += (side * (aSeed.y - 0.5) * 120.0 + facing * (aSeed.x - 0.5) * 30.0) * swing;

    gl_Position = vec4(pos.x / uSize.x * 2.0 - 1.0, 1.0 - pos.y / uSize.y * 2.0, 0.0, 1.0);
    // In the stream a few points swell into droplets and most stay fine.
    float flying = lift * (1.0 - land);
    float drop = 1.0 + flying * 2.2 * pow(fract(aSeed.x * 57.3), 9.0);
    gl_PointSize = max(1.0, mix(uDot.x, uDot.y, land) * drop * uRatio);

    float ends = smoothstep(0.0, 0.08, run) * (1.0 - smoothstep(0.92, 1.0, run));
    // Outside the middle channel the stream thins out, so labels stay readable.
    float off = abs(dot(stream - uCentre, facing));
    ends *= 1.0 - 0.92 * smoothstep(uChannel * 0.8, uChannel * 1.15, off);
    vAlpha = uFade * mix(1.0, ends * (0.45 + 0.5 * fract(aSeed.x * 91.7)), flying);
}`;

const LETTERS_FRAGMENT = `#version 300 es
precision mediump float;
in float vAlpha;
out vec4 outColour;
void main() {
    float r = length(gl_PointCoord - 0.5);
    float a = vAlpha * (1.0 - smoothstep(0.38, 0.5, r));
    outColour = vec4(vec3(0.984, 0.957, 0.902) * a, a);
}`;

class Letters {
    constructor(gl, count) {
        this.gl = gl;
        this.count = count;
        this.active = false;
        Object.assign(this, compileProgram(gl, LETTERS_VERTEX, LETTERS_FRAGMENT));
        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);
        this.from = this.attribute("aFrom", 2);
        this.to = this.attribute("aTo", 2);
        this.seed = this.attribute("aSeed", 4);
        this.seeds = new Float32Array(count * 4);
        this.reset();
    }

    attribute(name, size) {
        const { gl } = this;
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.count * size * 4, gl.DYNAMIC_DRAW);
        const at = gl.getAttribLocation(this.program, name);
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
        return buffer;
    }

    upload(buffer, data) {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buffer);
        this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, data);
    }

    reset() {
        this.active = false;
        this.lift = 0;
        this.land = 0;
        this.fade = 1;
        this.dotFrom = this.dotTo = 1.6;
    }

    leave(shape) {
        this.reset();
        if (!shape) return;
        for (let i = 0; i < this.count; i++) {
            this.seeds[i * 4] = Math.random();
            this.seeds[i * 4 + 1] = Math.random();
            this.seeds[i * 4 + 2] = shape.order[i];
            this.seeds[i * 4 + 3] = 0;
        }
        this.upload(this.from, shape.points);
        this.upload(this.to, shape.points);
        this.upload(this.seed, this.seeds);
        this.dotFrom = shape.dot;
        this.active = true;
    }

    arrive(shape) {
        for (let i = 0; i < this.count; i++) this.seeds[i * 4 + 3] = shape.order[i];
        this.upload(this.to, shape.points);
        this.upload(this.seed, this.seeds);
        this.dotTo = shape.dot;
    }

    draw(v, clock) {
        if (!this.active) return;
        const { gl, uniforms: u } = this;
        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform2f(u.uSize, v.width, v.height);
        gl.uniform2f(u.uCentre, v.centreX, v.centreY);
        gl.uniform1f(u.uRatio, v.ratio);
        gl.uniform1f(u.uAngle, v.restAngle);
        gl.uniform1f(u.uSeam, v.seam);
        gl.uniform1f(u.uLength, v.length);
        gl.uniform1f(u.uClock, clock);
        gl.uniform1f(u.uChannel, v.channel);
        gl.uniform1f(u.uUnit, v.unit);
        gl.uniform1f(u.uFlow, v.flow);
        gl.uniform1f(u.uEnergy, v.energy);
        gl.uniform1f(u.uLift, this.lift);
        gl.uniform1f(u.uLand, this.land);
        gl.uniform1f(u.uFade, this.fade);
        gl.uniform2f(u.uDot, this.dotFrom, this.dotTo);
        gl.drawArrays(gl.POINTS, 0, this.count);
    }
}

// Find where the browser really placed each line of a textarea.
// A textarea hides its layout, so an invisible <div> with identical styles is measured instead.
function measureLines(field, text) {
    const style = getComputedStyle(field);
    const box = field.getBoundingClientRect();
    const padX = parseFloat(style.paddingLeft);
    const mirror = document.createElement("div");
    mirror.lang = field.lang;
    mirror.dir = field.dir;
    Object.assign(mirror.style, {
        position: "fixed", visibility: "hidden", pointerEvents: "none",
        left: box.left + padX + "px",
        top: box.top + parseFloat(style.paddingTop) - field.scrollTop + "px",
        width: field.clientWidth - padX - parseFloat(style.paddingRight) + "px",
        whiteSpace: "pre-wrap", overflowWrap: "break-word",
        fontFamily: style.fontFamily, fontSize: style.fontSize, fontWeight: style.fontWeight,
        lineHeight: style.lineHeight, letterSpacing: style.letterSpacing,
        wordBreak: style.wordBreak, lineBreak: style.lineBreak
    });
    const node = document.createTextNode(text);
    mirror.append(node);
    document.body.append(mirror);

    const lines = [];
    const range = document.createRange();
    const tolerance = parseFloat(style.fontSize) * 0.6;
    let at = 0;
    for (const char of text) {
        range.setStart(node, at);
        range.setEnd(node, at + char.length);
        at += char.length;
        const r = range.getBoundingClientRect();
        if (r.top > box.bottom) break;
        if (r.bottom < box.top || char === "\n" || !r.height) continue;
        let line = lines[lines.length - 1];
        if (!line || Math.abs(line.top - r.top) > tolerance) {
            line = { text: "", top: r.top, left: r.left, right: r.right };
            lines.push(line);
        }
        line.text += char;
        line.left = Math.min(line.left, r.left);
        line.right = Math.max(line.right, r.right);
    }
    mirror.remove();
    return { lines, box, style };
}

// Draw those lines on a hidden canvas and pick points from the painted pixels.
function shapeFromField(field, origin, count) {
    const text = field.value;
    // Very long text would take too long to measure, and as points it is only dust.
    if (!text.trim() || text.length > LONGEST_FLIGHT) return null;
    const { lines, box, style } = measureLines(field, text);
    if (!lines.length) return null;

    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(box.width);
    canvas.height = Math.ceil(box.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.direction = field.dir || "ltr";
    const rtl = ctx.direction === "rtl";
    ctx.textAlign = rtl ? "right" : "left";
    const ascent = ctx.measureText("x").fontBoundingBoxAscent;
    for (const line of lines) {
        ctx.fillText(line.text.trimEnd(), (rtl ? line.right : line.left) - box.left, line.top - box.top + ascent);
    }

    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const painted = [];
    for (let i = 3, p = 0; i < data.length; i += 4, p++) if (data[i] > 110) painted.push(p);
    if (!painted.length) return null;

    const points = new Float32Array(count * 2);
    const order = new Float32Array(count);
    const top = lines[0].top - box.top;
    const span = Math.max(1, lines[lines.length - 1].top - lines[0].top + parseFloat(style.lineHeight));
    for (let i = 0; i < count; i++) {
        const p = painted[(Math.random() * painted.length) | 0];
        const x = (p % canvas.width) + Math.random();
        const y = ((p / canvas.width) | 0) + Math.random();
        points[i * 2] = x + box.left - origin.left;
        points[i * 2 + 1] = y + box.top - origin.top;
        // Reading order: line by line, and from the right for Arabic.
        const across = rtl ? 1 - x / canvas.width : x / canvas.width;
        order[i] = Math.min(1, Math.max(0, ((y - top) / span) * 0.6 + across * 0.4));
    }
    const dot = Math.min(2.6, Math.max(1.3, Math.sqrt(painted.length / count) * 1.7));
    return { points, order, dot };
}
