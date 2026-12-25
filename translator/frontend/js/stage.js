// The stage owns the canvas, the clock and every animated number.
// The rest of the app only calls: setInk, swap, depart, arrive, cancel.

const REST_AFTER_MS = 12000;

const EASE = {
    out: (t) => 1 - Math.pow(1 - t, 4),
    inOut: (t) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2),
    drop: (t) => 1 - Math.pow(1 - t, 2.4),
    linear: (t) => t
};

function hexToRgb(hex) {
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

class Stage {
    constructor(root, canvas, seamElement) {
        this.root = root;
        this.canvas = canvas;
        this.seamElement = seamElement;
        this.motion = matchMedia("(prefers-reduced-motion: reduce)");
        this.stacked = matchMedia("(max-width: 820px)");
        this.tweens = new Map();
        this.quality = 1;
        this.slowFrames = 0;
        this.goodFrames = 0;
        this.turns = 0;             // half turns made by swap
        this.clock = 0;
        this.lastTime = 0;
        this.pace = 1;              // drift speed; eases to 0 when nobody is there
        this.lastTouch = performance.now();
        this.view = {
            width: 1, height: 1, ratio: 1, unit: 300, centreX: 0, centreY: 0, seam: 100, fold: 1.75, channel: 120, length: 1000,
            angle: 0, restAngle: 0, spin: 0, flow: 4, energy: 0,
            pointerX: -9999, pointerY: -9999, stirX: 0, stirY: 0,
            inks: [0, 1].map(() => ({ old: [0, 0, 0], now: [0, 0, 0], x: 0, y: 0, radius: 99 }))
        };
        this.start();
        if (!this.gl) return;

        new ResizeObserver(() => this.measure()).observe(root);
        this.stacked.addEventListener("change", () => this.measure());
        this.motion.addEventListener("change", () => { this.finishTweens(); this.wake(); });
        document.addEventListener("visibilitychange", () => this.wake());
        for (const type of ["pointerdown", "pointermove", "keydown"]) {
            addEventListener(type, () => { this.lastTouch = performance.now(); this.wake(); }, { passive: true });
        }
        root.addEventListener("pointermove", (e) => this.stir(e), { passive: true });
        canvas.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
            this.gl = null;
            document.documentElement.classList.add("no-webgl");
            this.finishTweens();
        });
        canvas.addEventListener("webglcontextrestored", () => {
            this.start();
            this.measure();
        });
        this.measure();
    }

    start() {
        const gl = this.canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" });
        try {
            if (!gl) throw new Error("WebGL2 is not available");
            this.marble = new Marble(gl);
            this.letters = new Letters(gl, this.stacked.matches ? 6000 : 12000);
            this.gl = gl;
            document.documentElement.classList.remove("no-webgl");
        } catch (error) {
            // The page stays fully usable: CSS paints two plain inks instead.
            console.info("Plain background in use:", error.message);
            this.gl = null;
            document.documentElement.classList.add("no-webgl");
        }
    }

    get still() { return this.motion.matches || !this.gl; }

    measure() {
        const box = this.root.getBoundingClientRect();
        const seam = this.seamElement.getBoundingClientRect();
        const v = this.view;
        const stacked = this.stacked.matches;
        v.width = box.width;
        v.height = box.height;
        v.centreX = seam.left - box.left + seam.width / 2;
        v.centreY = stacked ? seam.top - box.top + seam.height / 2 : box.height / 2;
        v.unit = stacked ? 210 : 330;
        v.seam = stacked ? 38 : Math.max(60, seam.width * 0.36);
        v.channel = (stacked ? seam.height : seam.width) / 2;
        v.fold = stacked ? 2.1 : 1.75;
        v.length = (stacked ? box.width : box.height) * 1.15;
        v.restAngle = stacked ? Math.PI / 2 - 0.08 : 0.1;
        this.wake();
    }

    // --- Animated numbers -------------------------------------------------

    tween(object, key, to, duration, ease = EASE.out) {
        const id = object;
        if (!this.tweens.has(id)) this.tweens.set(id, {});
        const old = this.tweens.get(id)[key];
        delete this.tweens.get(id)[key];
        if (old) old.done();
        if (this.still) {
            object[key] = to;
            this.wake();
            return Promise.resolve();
        }
        return new Promise((done) => {
            this.tweens.get(id)[key] = { from: object[key], to, duration, ease, start: performance.now(), done };
            this.wake();
        });
    }

    // Jump to the end. Without this, code waiting for a tween would wait for ever
    // when the loop can no longer run. Give an object to finish only its own tweens.
    finishTweens(only) {
        for (const [object, keys] of this.tweens) {
            if (only && object !== only) continue;
            this.tweens.delete(object);
            for (const [key, t] of Object.entries(keys)) { object[key] = t.to; t.done(); }
        }
    }

    stepTweens(now) {
        let running = false;
        for (const [object, keys] of this.tweens) {
            for (const key of Object.keys(keys)) {
                const t = keys[key];
                const p = Math.min(1, Math.max(0, (now - t.start) / t.duration));
                object[key] = t.from + (t.to - t.from) * t.ease(p);
                if (p === 1) { delete keys[key]; t.done(); } else running = true;
            }
        }
        return running;
    }

    // --- The loop -----------------------------------------------------------

    wake() {
        if (!this.gl || this.frame) return;
        this.frame = requestAnimationFrame((now) => this.tick(now));
    }

    tick(now) {
        this.frame = 0;
        if (!this.gl) return;
        const gap = now - this.lastTime;
        const v = this.view;
        const busy = this.stepTweens(now) || this.letters.active || Math.abs(v.stirX) + Math.abs(v.stirY) > 0.002;

        // At rest the ink drifts so slowly that 30 frames a second is enough.
        if (!busy && !this.still && gap < 30) return this.wake();
        this.lastTime = now;
        const dt = Math.min(gap, 60) / 1000;

        if (!this.still) {
            const resting = !busy && now - this.lastTouch > REST_AFTER_MS;
            this.pace += ((resting ? 0 : 1) - this.pace) * Math.min(1, dt * 1.2);
            v.flow += dt * (0.09 * this.pace + 0.55 * v.energy);
            this.clock += dt;
            const calm = Math.exp(-dt * 2.6);
            v.stirX *= calm;
            v.stirY *= calm;
            this.watchSpeed(gap, busy);
        }
        this.render();
        // When the ink has come to rest the loop stops, and with it all battery use.
        if (!this.still && !document.hidden && (busy || this.pace > 0.01)) this.wake();
    }

    render() {
        const v = this.view;
        v.ratio = Math.min(devicePixelRatio || 1, 1.5) * this.quality;
        v.angle = v.restAngle + v.spin;
        const w = Math.round(v.width * v.ratio), h = Math.round(v.height * v.ratio);
        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
        }
        this.gl.viewport(0, 0, w, h);
        this.marble.draw(v);
        this.letters.draw(v, this.clock);
    }

    // On a slow device, lower the drawing resolution instead of dropping frames.
    watchSpeed(gap, busy) {
        if (gap > 250) return;
        // 40 ms leaves room for screens that run at 30 frames a second by design.
        const slow = gap > (busy ? 40 : 62);
        this.slowFrames = slow ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 0.5);
        this.goodFrames = slow ? 0 : this.goodFrames + 1;
        if (this.slowFrames > 12 && this.quality > 0.5) {
            this.quality = Math.max(0.5, this.quality * 0.8);
            this.slowFrames = 0;
        } else if (this.goodFrames > 400 && this.quality < 1) {
            this.quality = Math.min(1, this.quality * 1.25);
            this.goodFrames = 0;
        }
    }

    stir(event) {
        if (this.still || event.pointerType === "touch") return;
        const v = this.view;
        const box = this.root.getBoundingClientRect();
        const x = event.clientX - box.left, y = event.clientY - box.top;
        if (v.pointerX > -999) {
            const limit = (n) => Math.max(-0.3, Math.min(0.3, n));
            v.stirX = limit(v.stirX + (x - v.pointerX) / v.unit * 0.22);
            v.stirY = limit(v.stirY + (y - v.pointerY) / v.unit * 0.22);
        }
        v.pointerX = x;
        v.pointerY = y;
    }

    // --- What the app can ask for ----------------------------------------------

    // side: 0 source, 1 target. After an odd number of swaps the inks sit on opposite sides.
    setInk(side, hex, fromElement) {
        this.root.style.setProperty(side ? "--ink-target" : "--ink-source", hex);
        const ink = this.view.inks[(side + this.turns) % 2];
        const colour = hexToRgb(hex);
        if (!fromElement || this.still) {
            ink.old = ink.now = colour;
            return this.wake();
        }
        const box = this.root.getBoundingClientRect();
        const at = fromElement.getBoundingClientRect();
        ink.old = ink.now;
        ink.now = colour;
        ink.x = at.left - box.left + Math.min(at.width / 2, 120);
        ink.y = at.top - box.top + at.height / 2;
        ink.radius = 0;
        // Far enough to pass the most distant corner, with room for the uneven edge.
        const farX = Math.max(ink.x, box.width - ink.x), farY = Math.max(ink.y, box.height - ink.y);
        this.tween(ink, "radius", (Math.hypot(farX, farY) / this.view.unit) * 1.2 + 0.8, 1700, EASE.drop);
    }

    swap(sourceHex, targetHex) {
        this.root.style.setProperty("--ink-source", sourceHex);
        this.root.style.setProperty("--ink-target", targetHex);
        this.turns++;
        this.tween(this.view, "spin", this.turns * Math.PI, 1300, EASE.inOut);
    }

    depart(field) {
        this.tween(this.view, "energy", 1, 900);
        if (this.still) return;
        // A previous flight may still be landing or fading. End it before reusing the points.
        this.flight = null;
        this.finishTweens(this.letters);
        this.letters.leave(shapeFromField(field, this.root.getBoundingClientRect(), this.letters.count));
        this.tween(this.letters, "lift", 1, 1000, EASE.linear);
    }

    // Resolves when the points have formed the text, so the real text can take over.
    async arrive(field, first) {
        this.tween(this.view, "energy", 0, 1600);
        if (this.still || !this.letters.active) return;
        const shape = shapeFromField(field, this.root.getBoundingClientRect(), this.letters.count);
        if (!shape) return this.cancel();
        this.letters.arrive(shape);
        await this.tween(this.letters, "land", 1, first ? 1150 : 750, EASE.linear);
    }

    async cancel() {
        this.tween(this.view, "energy", 0, 900);
        if (!this.letters || !this.letters.active) return;
        const flight = this.flight = {};
        await this.tween(this.letters, "fade", 0, 320, EASE.linear);
        if (this.flight === flight && this.letters.fade === 0) this.letters.active = false;
    }
}
