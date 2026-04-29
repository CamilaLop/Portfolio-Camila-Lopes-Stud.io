const config = {
  brushSize: 25.0,
  brushStrength: 0.5,
  distortionAmount: 2.15,
  fluidDecay: 0.98,
  trailLength: 0.8,
  stopDecay: 0.85,
  color1: "#c9cac4",
  color2: "#777b7a",
  color3: "#242625",
  color4: "#a7aaa6",
  colorIntensity: 1.02,
  softness: 1.25
};

function prefersStaticTexture() {
  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarseMobile = window.matchMedia && window.matchMedia("(max-width: 767px), (pointer: coarse)").matches;
  const lowMemory = typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 4;
  const lowCpu = typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 4;
  const saveData = navigator.connection && navigator.connection.saveData;
  return Boolean(reducedMotion || coarseMobile || saveData || (lowMemory && lowCpu));
}


function hexToRgb(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return [r, g, b];
}

const gradientCanvas = document.querySelector(".gradient-canvas");

if (gradientCanvas && prefersStaticTexture()) {
  document.body.classList.add("is-static-texture", "is-low-power");
}

if (gradientCanvas && window.THREE && !prefersStaticTexture()) {
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: false
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
gradientCanvas.appendChild(renderer.domElement);

const fluidTarget1 = new THREE.WebGLRenderTarget(
  window.innerWidth,
  window.innerHeight,
  {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false
  }
);

const fluidTarget2 = new THREE.WebGLRenderTarget(
  window.innerWidth,
  window.innerHeight,
  {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false
  }
);

let currentFluidTarget = fluidTarget1;
let previousFluidTarget = fluidTarget2;
let frameCount = 0;

const fluidMaterial = new THREE.ShaderMaterial({
  uniforms: {
    iTime: { value: 0 },
    iResolution: {
      value: new THREE.Vector2(window.innerWidth, window.innerHeight)
    },
    iMouse: { value: new THREE.Vector4(0, 0, 0, 0) },
    iFrame: { value: 0 },
    iPreviousFrame: { value: null },
    uBrushSize: { value: config.brushSize },
    uBrushStrength: { value: config.brushStrength },
    uFluidDecay: { value: config.fluidDecay },
    uTrailLength: { value: config.trailLength },
    uStopDecay: { value: config.stopDecay }
  },
  vertexShader: `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float iTime;
    uniform vec2 iResolution;
    uniform vec4 iMouse;
    uniform int iFrame;
    uniform sampler2D iPreviousFrame;
    uniform float uBrushSize;
    uniform float uBrushStrength;
    uniform float uFluidDecay;
    uniform float uTrailLength;
    uniform float uStopDecay;

    varying vec2 vUv;

    vec2 ur, U;

    float ln(vec2 p, vec2 a, vec2 b) {
      vec2 ba = b - a;
      float denom = dot(ba, ba);
      if (denom < 0.0001) return length(p - a);
      return length(p - a - ba * clamp(dot(p - a, ba) / denom, 0.0, 1.0));
    }

    vec4 t(vec2 v, int a, int b) {
      return texture2D(iPreviousFrame, fract((v + vec2(float(a), float(b))) / ur));
    }

    vec4 t(vec2 v) {
      return texture2D(iPreviousFrame, fract(v / ur));
    }

    float area(vec2 a, vec2 b, vec2 c) {
      float A = length(b - c);
      float B = length(c - a);
      float C = length(a - b);
      float s = 0.5 * (A + B + C);
      return sqrt(max(s * (s - A) * (s - B) * (s - C), 0.0));
    }

    void main() {
      U = vUv * iResolution;
      ur = iResolution.xy;

      if (iFrame < 1) {
        float w = 0.5 + sin(0.2 * U.x) * 0.5;
        float q = length(U - 0.5 * ur);
        gl_FragColor = vec4(0.1 * exp(-0.001 * q * q), 0.0, 0.0, w);
      } else {
        vec2 v = U;
        vec2 A = v + vec2(1.0, 1.0);
        vec2 B = v + vec2(1.0, -1.0);
        vec2 C = v + vec2(-1.0, 1.0);
        vec2 D = v + vec2(-1.0, -1.0);

        for (int i = 0; i < 8; i++) {
          v -= t(v).xy;
          A -= t(A).xy;
          B -= t(B).xy;
          C -= t(C).xy;
          D -= t(D).xy;
        }

        vec4 me = t(v);
        vec4 n = t(v, 0, 1);
        vec4 e = t(v, 1, 0);
        vec4 s = t(v, 0, -1);
        vec4 w = t(v, -1, 0);

        vec4 ne = 0.25 * (n + e + s + w);
        me = mix(t(v), ne, vec4(0.15, 0.15, 0.95, 0.0));
        me.z = me.z - 0.01 * ((area(A, B, C) + area(B, C, D)) - 4.0);

        vec4 pr = vec4(e.z, w.z, n.z, s.z);
        me.xy = me.xy + 100.0 * vec2(pr.x - pr.y, pr.z - pr.w) / ur;

        me.xy *= uFluidDecay;
        me.z *= uTrailLength;

        if (iMouse.z > 0.0 || iMouse.w > 0.0) {
          vec2 mousePos = iMouse.xy;
          vec2 mousePrev = iMouse.zw;
          vec2 mouseVel = mousePos - mousePrev;
          float velMagnitude = length(mouseVel);
          float q = ln(U, mousePos, mousePrev);
          vec2 m = mousePos - mousePrev;
          float l = length(m);

          if (l > 0.0) {
            m = min(l, 10.0) * m / l;
          }

          float brushSizeFactor = 1e-4 / uBrushSize;
          float strengthFactor = 0.03 * uBrushStrength;

          float falloff = exp(-brushSizeFactor * q * q * q);
          falloff = pow(falloff, 0.5);

          me.xyw += strengthFactor * falloff * vec3(m, 10.0);

          if (velMagnitude < 2.0) {
            float distToCursor = length(U - mousePos);
            float influence = exp(-distToCursor * 0.01);
            float cursorDecay = mix(1.0, uStopDecay, influence);
            me.xy *= cursorDecay;
            me.z *= cursorDecay;
          }
        }

        gl_FragColor = clamp(me, -0.4, 0.4);
      }
    }
  `
});

const displayMaterial = new THREE.ShaderMaterial({
  uniforms: {
    iTime: { value: 0 },
    iResolution: {
      value: new THREE.Vector2(window.innerWidth, window.innerHeight)
    },
    iFluid: { value: null },
    uDistortionAmount: { value: config.distortionAmount },
    uColor1: { value: new THREE.Vector3(...hexToRgb(config.color1)) },
    uColor2: { value: new THREE.Vector3(...hexToRgb(config.color2)) },
    uColor3: { value: new THREE.Vector3(...hexToRgb(config.color3)) },
    uColor4: { value: new THREE.Vector3(...hexToRgb(config.color4)) },
    uColorIntensity: { value: config.colorIntensity },
    uSoftness: { value: config.softness }
  },
  vertexShader: `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float iTime;
    uniform vec2 iResolution;
    uniform sampler2D iFluid;
    uniform float uDistortionAmount;
    uniform vec3 uColor1;
    uniform vec3 uColor2;
    uniform vec3 uColor3;
    uniform vec3 uColor4;
    uniform float uColorIntensity;
    uniform float uSoftness;

    varying vec2 vUv;

    void main() {
      vec2 fragCoord = vUv * iResolution;

      vec4 fluid = texture2D(iFluid, vUv);
      vec2 fluidVel = fluid.xy;

      float mr = min(iResolution.x, iResolution.y);
      vec2 uv = (fragCoord * 2.0 - iResolution.xy) / mr;

      uv += fluidVel * (0.5 * uDistortionAmount);

      float d = -iTime * 0.5;
      float a = 0.0;

      for (float i = 0.0; i < 8.0; ++i) {
        a += cos(i - d - a * uv.x);
        d += sin(uv.y * i + a);
      }

      d += iTime * 0.5;

      float mixer1 = cos(uv.x * d) * 0.5 + 0.5;
      float mixer2 = cos(uv.y * a) * 0.5 + 0.5;
      float mixer3 = sin(d + a) * 0.5 + 0.5;

      float smoothAmount = clamp(uSoftness * 0.1, 0.0, 0.9);
      mixer1 = mix(mixer1, 0.5, smoothAmount);
      mixer2 = mix(mixer2, 0.5, smoothAmount);
      mixer3 = mix(mixer3, 0.5, smoothAmount);

      vec3 col = mix(uColor1, uColor2, mixer1);
      col = mix(col, uColor3, mixer2);
      col = mix(col, uColor4, mixer3 * 0.4);

      col *= uColorIntensity;

      gl_FragColor = vec4(col, 1.0);
    }
  `
});

const geometry = new THREE.PlaneGeometry(2, 2);
const fluidPlane = new THREE.Mesh(geometry, fluidMaterial);
const displayPlane = new THREE.Mesh(geometry, displayMaterial);

const fluidScene = new THREE.Scene();
fluidScene.add(fluidPlane);

const displayScene = new THREE.Scene();
displayScene.add(displayPlane);

let mouseX = 0;
let mouseY = 0;
let prevMouseX = 0;
let prevMouseY = 0;
let lastMoveTime = 0;

function updateMousePosition(e) {
  const rect = gradientCanvas.getBoundingClientRect();
  prevMouseX = mouseX;
  prevMouseY = mouseY;
  mouseX = e.clientX - rect.left;
  mouseY = rect.height - (e.clientY - rect.top);
  lastMoveTime = performance.now();

  fluidMaterial.uniforms.iMouse.value.set(
    mouseX,
    mouseY,
    prevMouseX,
    prevMouseY
  );
}

window.addEventListener("mousemove", updateMousePosition);
window.addEventListener("mouseleave", () => {
  fluidMaterial.uniforms.iMouse.value.set(0, 0, 0, 0);
});

function animate() {
  requestAnimationFrame(animate);

  const now = performance.now();
  const time = now * 0.001;

  fluidMaterial.uniforms.iTime.value = time;
  fluidMaterial.uniforms.iFrame.value = frameCount;
  displayMaterial.uniforms.iTime.value = time;

  if (now - lastMoveTime > 100) {
    fluidMaterial.uniforms.iMouse.value.set(0, 0, 0, 0);
  }

  fluidMaterial.uniforms.uBrushSize.value = config.brushSize;
  fluidMaterial.uniforms.uBrushStrength.value = config.brushStrength;
  fluidMaterial.uniforms.uFluidDecay.value = config.fluidDecay;
  fluidMaterial.uniforms.uTrailLength.value = config.trailLength;
  fluidMaterial.uniforms.uStopDecay.value = config.stopDecay;

  displayMaterial.uniforms.uDistortionAmount.value = config.distortionAmount;
  displayMaterial.uniforms.uColorIntensity.value = config.colorIntensity;
  displayMaterial.uniforms.uSoftness.value = config.softness;
  displayMaterial.uniforms.uColor1.value.set(...hexToRgb(config.color1));
  displayMaterial.uniforms.uColor2.value.set(...hexToRgb(config.color2));
  displayMaterial.uniforms.uColor3.value.set(...hexToRgb(config.color3));
  displayMaterial.uniforms.uColor4.value.set(...hexToRgb(config.color4));

  fluidMaterial.uniforms.iPreviousFrame.value = previousFluidTarget.texture;

  renderer.setRenderTarget(currentFluidTarget);
  renderer.render(fluidScene, camera);

  displayMaterial.uniforms.iFluid.value = currentFluidTarget.texture;

  renderer.setRenderTarget(null);
  renderer.render(displayScene, camera);

  const temp = currentFluidTarget;
  currentFluidTarget = previousFluidTarget;
  previousFluidTarget = temp;

  frameCount++;
}

window.addEventListener("resize", () => {
  const width = window.innerWidth;
  const height = window.innerHeight;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);

  fluidMaterial.uniforms.iResolution.value.set(width, height);
  displayMaterial.uniforms.iResolution.value.set(width, height);

  fluidTarget1.setSize(width, height);
  fluidTarget2.setSize(width, height);

  frameCount = 0;
});

animate();
}


class DistortText {
  constructor(el) {
    this.el = el;
    this.label = el.querySelector(".nav-label");
    this.canvas = el.querySelector(".nav-canvas");
    this.ctx = this.canvas.getContext("2d");

    this.text = this.el.dataset.text || this.label.textContent.trim();

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.hovered = false;
    this.mouseX = 0.5;
    this.mouseY = 0.5;
    this.targetIntensity = 0;
    this.intensity = 0;
    this.time = 0;

    this.resize();
    this.bind();
    this.render();
  }

  bind() {
    this.el.addEventListener("mouseenter", (e) => {
      this.hovered = true;
      this.targetIntensity = 1;
      this.updatePointer(e);
    });

    this.el.addEventListener("mousemove", (e) => {
      this.updatePointer(e);
      this.targetIntensity = 1;
    });

    this.el.addEventListener("mouseleave", () => {
      this.hovered = false;
      this.targetIntensity = 0;
    });

    window.addEventListener("resize", () => this.resize());
  }

  updatePointer(e) {
    const rect = this.el.getBoundingClientRect();
    this.mouseX = (e.clientX - rect.left) / rect.width;
    this.mouseY = (e.clientY - rect.top) / rect.height;
  }

  resize() {
    const rect = this.el.getBoundingClientRect();
    const extraX = 24;
    const extraY = 18;

    this.width = Math.ceil(rect.width + extraX * 2);
    this.height = Math.ceil(rect.height + extraY * 2);

    this.offsetX = extraX;
    this.offsetY = extraY;

    this.canvas.width = this.width * this.dpr;
    this.canvas.height = this.height * this.dpr;
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.canvas.style.left = `${-extraX}px`;
    this.canvas.style.top = `${-extraY}px`;

    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(this.dpr, this.dpr);

    const style = getComputedStyle(this.label);
    this.fontSize = parseFloat(style.fontSize);
    this.fontWeight = style.fontWeight;
    this.fontFamily = style.fontFamily;
    this.lineHeight = rect.height;

    this.baseY = this.offsetY + this.height / 2 + this.fontSize * 0.33 - extraY / 2;
  }

  drawBaseText(ctx) {
    ctx.font = `${this.fontWeight} ${this.fontSize}px ${this.fontFamily}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    const gradient = ctx.createLinearGradient(0, 0, this.width, 0);
    gradient.addColorStop(0, "#232626");
    gradient.addColorStop(0.5, "#ffffff");
    gradient.addColorStop(1, "#b8bbb6");

    ctx.fillStyle = gradient;
    ctx.shadowColor = "rgba(210,210,202,0.28)";
    ctx.shadowBlur = 18;
    ctx.fillText(this.text, this.offsetX, this.height / 2);
    ctx.shadowBlur = 0;
  }

  render = () => {
    requestAnimationFrame(this.render);

    this.time += 0.045;
    this.intensity += (this.targetIntensity - this.intensity) * 0.12;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    if (this.intensity < 0.01) return;

    const temp = document.createElement("canvas");
    temp.width = this.width * this.dpr;
    temp.height = this.height * this.dpr;

    const tctx = temp.getContext("2d");
    tctx.scale(this.dpr, this.dpr);

    this.drawBaseText(tctx);

    const slices = 22;
    const sliceH = this.height / slices;
    const centerX = this.mouseX * this.width;
    const centerY = this.mouseY * this.height;

    for (let i = 0; i < slices; i++) {
      const y = i * sliceH;
      const sliceCenter = y + sliceH * 0.5;

      const dy = Math.abs(sliceCenter - centerY);
      const influenceY = Math.max(0, 1 - dy / (this.height * 0.7));

      const wave = Math.sin(i * 0.65 + this.time * 4.5);
      const wave2 = Math.cos(i * 0.35 + this.time * 3.2);

      const influenceX =
        Math.max(0, 1 - Math.abs((centerX - this.width * 0.5) / (this.width * 0.7)));

      const distortion =
        (wave * 14 + wave2 * 8) * influenceY * influenceX * this.intensity;

      const rgbSplit = 2.2 * influenceY * this.intensity;

      ctx.globalAlpha = 0.95;
      ctx.drawImage(
        temp,
        0,
        y * this.dpr,
        this.width * this.dpr,
        sliceH * this.dpr,
        distortion,
        y,
        this.width,
        sliceH
      );

      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = 0.18 * this.intensity;

      ctx.drawImage(
        temp,
        0,
        y * this.dpr,
        this.width * this.dpr,
        sliceH * this.dpr,
        distortion - rgbSplit,
        y,
        this.width,
        sliceH
      );

      ctx.drawImage(
        temp,
        0,
        y * this.dpr,
        this.width * this.dpr,
        sliceH * this.dpr,
        distortion + rgbSplit,
        y,
        this.width,
        sliceH
      );

      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }
  };
}

document.querySelectorAll(".nav-distort").forEach((item) => {
  new DistortText(item);
});



function initCharRise() {
  document.querySelectorAll(".char-rise").forEach((element) => {
    if (element.dataset.charReady === "true") return;

    const text = element.dataset.text || element.textContent || "";
    element.innerHTML = "";

    [...text].forEach((char, index) => {
      const span = document.createElement("span");
      span.className = "char";
      span.style.setProperty("--char-index", index);
      span.textContent = char === " " ? "\u00a0" : char;
      element.appendChild(span);
    });

    element.dataset.charReady = "true";
  });
}

function initRollingText() {
  document.querySelectorAll(".rolling-text").forEach((element) => {
    if (element.dataset.rollingReady === "true") return;

    const innerText = (element.textContent || "").trim();
    element.innerHTML = "";

    const createBlock = () => {
      const textContainer = document.createElement("span");
      textContainer.className = "rolling-block";

      [...innerText].forEach((letter, index) => {
        const span = document.createElement("span");
        span.textContent = letter.trim() === "" ? "\u00a0" : letter;
        span.className = "letter";
        span.style.transitionDelay = `${index * 0.015}s`;
        textContainer.appendChild(span);
      });

      return textContainer;
    };

    element.appendChild(createBlock());
    element.appendChild(createBlock());
    element.dataset.rollingReady = "true";
  });
}


function initClickGlitchWords() {
  const elements = document.querySelectorAll("[data-glitch-words]");
  if (!elements.length) return;

  const prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function getSourceText(element) {
    return (
      element.dataset.glitchText ||
      element.dataset.text ||
      element.getAttribute("aria-label") ||
      element.textContent ||
      ""
    ).replace(/\s+/g, " ").trim();
  }

  function createCharSpan(char, index) {
    const span = document.createElement("span");
    span.className = "char";
    span.style.setProperty("--char-index", index);
    span.textContent = char === " " ? "\u00a0" : char;
    return span;
  }

  function armWord(word) {
    word.addEventListener("click", () => {
      if (prefersReducedMotion) return;
      word.classList.remove("is-glitching");
      void word.offsetWidth;
      word.classList.add("is-glitching");
      window.setTimeout(() => word.classList.remove("is-glitching"), 720);
    });

    word.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      word.click();
    });
  }

  function prepareElement(element) {
    if (element.dataset.glitchReady === "true") return;

    const text = getSourceText(element);
    if (!text) return;

    const isCharRise = element.classList.contains("char-rise");
    element.dataset.glitchText = text;
    element.setAttribute("aria-label", text);
    element.innerHTML = "";

    const fragment = document.createDocumentFragment();
    let charIndex = 0;

    text.split(" ").forEach((wordText, wordIndex, words) => {
      const word = document.createElement("span");
      word.className = "glitch-word";
      word.dataset.text = wordText;
      word.setAttribute("role", "button");
      word.setAttribute("tabindex", "0");
      word.setAttribute("aria-label", "Glitch " + wordText);

      if (isCharRise) {
        [...wordText].forEach((char) => {
          word.appendChild(createCharSpan(char, charIndex));
          charIndex += 1;
        });
      } else {
        word.textContent = wordText;
      }

      armWord(word);
      fragment.appendChild(word);

      if (wordIndex < words.length - 1) {
        if (isCharRise) {
          const space = document.createElement("span");
          space.className = "glitch-space char";
          space.style.setProperty("--char-index", charIndex);
          space.textContent = "\u00a0";
          fragment.appendChild(space);
          charIndex += 1;
        } else {
          fragment.appendChild(document.createTextNode(" "));
        }
      }
    });

    element.appendChild(fragment);
    element.dataset.glitchReady = "true";
  }

  elements.forEach(prepareElement);
}


function initMobileMenu() {
  const menu = document.querySelector(".mobile-menu");
  const button = document.querySelector(".mobile-menu-button");
  if (!menu || !button) return;

  const closeTargets = menu.querySelectorAll("[data-mobile-menu-close]");
  const links = menu.querySelectorAll("a");

  function setMenu(open) {
    menu.classList.toggle("is-open", open);
    menu.setAttribute("data-mobile-menu", open ? "open" : "closed");
    menu.setAttribute("aria-hidden", open ? "false" : "true");
    button.setAttribute("aria-expanded", open ? "true" : "false");
    document.body.classList.toggle("mobile-menu-open", open);
  }

  button.addEventListener("click", () => {
    setMenu(!menu.classList.contains("is-open"));
  });

  closeTargets.forEach((target) => {
    target.addEventListener("click", () => setMenu(false));
  });

  links.forEach((link) => {
    link.addEventListener("click", () => setMenu(false));
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.classList.contains("is-open")) {
      setMenu(false);
    }
  });
}

initCharRise();
initRollingText();
initClickGlitchWords();
initMobileMenu();

function getCssTimeInMs(value, fallback) {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (trimmed.endsWith("ms")) return Number.parseFloat(trimmed) || fallback;
  if (trimmed.endsWith("s")) return ((Number.parseFloat(trimmed) || 0) * 1000) || fallback;
  return fallback;
}

function getRevealDurationMs() {
  const rootStyle = getComputedStyle(document.documentElement);
  const revealDuration = rootStyle.getPropertyValue("--reveal-duration");
  const transitionDuration = rootStyle.getPropertyValue("--transition-duration");
  return getCssTimeInMs(revealDuration, getCssTimeInMs(transitionDuration, 1950));
}

function createToneWash(kind, startOpacity, duration) {
  const wash = document.createElement("div");
  wash.className = `page-tone-wash${kind === "paper" ? " is-paper" : ""}`;
  wash.style.opacity = String(startOpacity);
  wash.style.transitionDuration = `${duration}ms`;
  document.body.appendChild(wash);
  return wash;
}

function playEntryToneWash() {
  const mode = sessionStorage.getItem("cl-tone-transition");
  if (!mode) return;
  sessionStorage.removeItem("cl-tone-transition");

  const revealDuration = getRevealDurationMs();
  const wash = createToneWash(mode === "about-to-dark" ? "paper" : "dark", 1, revealDuration + 260);
  requestAnimationFrame(() => {
    wash.style.opacity = "0";
  });
  window.setTimeout(() => {
    wash.remove();
  }, revealDuration + 520);
}

function initPageTransitions() {
  const body = document.body;
  const shell = document.querySelector(".page-shell");
  const revealDuration = getRevealDurationMs();
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.querySelectorAll('a[href]').forEach((link) => {
    const href = link.getAttribute("href");

    if (
      !href ||
      href.startsWith("#") ||
      href.startsWith("mailto:") ||
      href.startsWith("tel:") ||
      link.target === "_blank" ||
      link.hasAttribute("download") ||
      link.hasAttribute("data-no-transition")
    ) {
      return;
    }

    link.addEventListener("click", (event) => {
      const nextUrl = new URL(href, window.location.href);

      if (nextUrl.origin !== window.location.origin) return;
      if (nextUrl.href === window.location.href) return;

      event.preventDefault();

      if (prefersReducedMotion || !shell) {
        window.location.href = nextUrl.href;
        return;
      }

      const isAboutTarget = /about\.html(?:$|[?#])/.test(nextUrl.pathname + nextUrl.search + nextUrl.hash);
      if (isAboutTarget) {
        sessionStorage.setItem("cl-tone-transition", "dark-to-about");
      }

      body.classList.add("is-page-leaving");

      window.setTimeout(() => {
        window.location.href = nextUrl.href;
      }, revealDuration + 140);
    });
  });
}

playEntryToneWash();
initPageTransitions();

function revealSocialRailAfterPageOpen() {
  if (!document.querySelector(".social-rail")) return;

  const prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const delay = prefersReducedMotion ? 80 : getRevealDurationMs() + 260;

  window.setTimeout(() => {
    document.body.classList.add("social-rail-ready");
  }, delay);
}

window.addEventListener("load", () => {
  setTimeout(() => {
    document.body.classList.add("is-loaded");
    revealSocialRailAfterPageOpen();
  }, 420);
});