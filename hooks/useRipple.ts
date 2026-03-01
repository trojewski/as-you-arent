"use client";

import { RefObject, useCallback, useEffect, useRef } from "react";

type UseRippleResult = {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  addRipple: (x: number, y: number) => void;
};

type ShaderMode = "ripple" | "bronze" | "glass" | "beauty" | "none";

type GLHandles = {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  positionBuffer: WebGLBuffer;
  aPosition: number;
  uVideo: WebGLUniformLocation;
  uRipple: WebGLUniformLocation;
  uScratches: WebGLUniformLocation;
  uDust: WebGLUniformLocation;
  uShine: WebGLUniformLocation;
  uSparkle: WebGLUniformLocation;
  uHeart: WebGLUniformLocation;
  uResolution: WebGLUniformLocation;
  uShaderMode: WebGLUniformLocation;
  uTime: WebGLUniformLocation;
  uShock: WebGLUniformLocation;
  uShockOrigin: WebGLUniformLocation;
  uGlassShine: WebGLUniformLocation;
  uGlassShineDir: WebGLUniformLocation;
  uGlassShineAngle: WebGLUniformLocation;
  uBeautyBurst: WebGLUniformLocation;
  uBeautySeed: WebGLUniformLocation;
  uBeautyConfettiProgress: WebGLUniformLocation;
  uBeautyConfettiOrigin: WebGLUniformLocation;
  rippleTexture: WebGLTexture;
  videoTexture: WebGLTexture;
  scratchesTexture: WebGLTexture;
  dustTexture: WebGLTexture;
  shineTexture: WebGLTexture;
  sparkleTexture: WebGLTexture;
  heartTexture: WebGLTexture;
};

const DAMPING = 0.986;
const AMBIENT_INTERVAL = 28;
const RIPPLE_RADIUS = 22;
const RIPPLE_VALUE = 85;
const DISTURBANCE_VALUE = 96;
const DEBUG_RIPPLE = false;
const SIMULATION_DIVISOR = 3;
const BEAUTY_BURST_DURATION_S = 1.5;
const BEAUTY_CONFETTI_DURATION_S = 1.8;

function createShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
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

function createProgram(
  gl: WebGLRenderingContext,
  vertexSource: string,
  fragmentSource: string,
): WebGLProgram | null {
  const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  if (!vertexShader || !fragmentShader) return null;

  const program = gl.createProgram();
  if (!program) return null;

  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  return program;
}

function isPowerOfTwo(value: number): boolean {
  return (value & (value - 1)) === 0;
}

function loadImageTexture(
  gl: WebGLRenderingContext,
  texture: WebGLTexture,
  src: string,
  forceClampToEdge = false,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      const canRepeat =
        isPowerOfTwo(image.width) && isPowerOfTwo(image.height);
      const wrapMode = forceClampToEdge
        ? gl.CLAMP_TO_EDGE
        : canRepeat
          ? gl.REPEAT
          : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapMode);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapMode);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      resolve();
    };
    image.onerror = () => reject(new Error(`Failed to load texture: ${src}`));
    image.src = src;
  });
}

function createGL(canvas: HTMLCanvasElement): GLHandles | null {
  const gl = canvas.getContext("webgl");
  if (!gl) return null;

  const vertexShaderSource = `
    attribute vec2 aPosition;
    varying vec2 vTexCoord;

    void main() {
      // Flip Y because WebGL texture coordinates start at bottom-left.
      vTexCoord = vec2(
        (aPosition.x + 1.0) * 0.5,
        1.0 - ((aPosition.y + 1.0) * 0.5)
      );
      gl_Position = vec4(aPosition, 0.0, 1.0);
    }
  `;

  const fragmentShaderSource = `
    precision mediump float;

    uniform sampler2D uVideo;
    uniform sampler2D uRipple;
    uniform sampler2D uScratches;
    uniform sampler2D uDust;
    uniform sampler2D uShine;
    uniform sampler2D uSparkle;
    uniform sampler2D uHeart;
    uniform vec2 uResolution;
    uniform float uShaderMode;
    uniform float uTime;
    uniform float uShock;
    uniform vec2 uShockOrigin;
    uniform float uGlassShine;
    uniform float uGlassShineDir;
    uniform float uGlassShineAngle;
    uniform float uBeautyBurst;
    uniform float uBeautySeed;
    uniform float uBeautyConfettiProgress;
    uniform vec2 uBeautyConfettiOrigin;

    varying vec2 vTexCoord;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    vec3 blendScreen(vec3 base, vec3 blend) {
      return 1.0 - (1.0 - base) * (1.0 - blend);
    }

    vec3 blendOverlay(vec3 base, vec3 blend) {
      return mix(
        2.0 * base * blend,
        1.0 - 2.0 * (1.0 - base) * (1.0 - blend),
        step(0.5, base)
      );
    }

    vec3 blendColorDodge(vec3 base, vec3 blend) {
      return clamp(base / max(vec3(1.0) - blend, vec3(0.001)), 0.0, 1.0);
    }

    float colorWeight(vec3 a, vec3 b, float sigma) {
      vec3 diff = a - b;
      return exp(-dot(diff, diff) / (2.0 * sigma * sigma));
    }

    vec3 bilateralBlur(vec2 uv, vec3 centerColor) {
      vec2 texel = 1.0 / uResolution;
      float sigmaSpatial = 1.8;
      float sigmaColor = 0.18;
      vec3 accum = vec3(0.0);
      float weight = 0.0;

      for (int x = -2; x <= 2; x++) {
        for (int y = -2; y <= 2; y++) {
          vec2 offset = vec2(float(x), float(y)) * texel;
          vec3 sample = texture2D(uVideo, uv + offset).rgb;
          float spatialW = exp(-float(x * x + y * y) / (2.0 * sigmaSpatial * sigmaSpatial));
          float colorW = colorWeight(centerColor, sample, sigmaColor);
          float w = spatialW * colorW;
          accum += sample * w;
          weight += w;
        }
      }

      return accum / max(weight, 0.00001);
    }

    vec3 rgb2hsl(vec3 c) {
      float maxC = max(c.r, max(c.g, c.b));
      float minC = min(c.r, min(c.g, c.b));
      float l = (maxC + minC) * 0.5;
      if (maxC == minC) return vec3(0.0, 0.0, l);
      float d = maxC - minC;
      float s = l > 0.5 ? d / (2.0 - maxC - minC) : d / (maxC + minC);
      float h;
      if (maxC == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
      else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
      else h = (c.r - c.g) / d + 4.0;
      return vec3(h / 6.0, s, l);
    }

    float hue2rgb(float p, float q, float t) {
      if (t < 0.0) t += 1.0;
      if (t > 1.0) t -= 1.0;
      if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
      if (t < 1.0 / 2.0) return q;
      if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
      return p;
    }

    vec3 hsl2rgb(vec3 hsl) {
      if (hsl.y == 0.0) return vec3(hsl.z);
      float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
      float p = 2.0 * hsl.z - q;
      return vec3(
        hue2rgb(p, q, hsl.x + 1.0 / 3.0),
        hue2rgb(p, q, hsl.x),
        hue2rgb(p, q, hsl.x - 1.0 / 3.0)
      );
    }

    float skinMask(vec3 rgb) {
      vec3 hsl = rgb2hsl(rgb);
      float hueMatch = 1.0 - smoothstep(0.0, 0.12, abs(hsl.x - 0.055));
      float satMatch = smoothstep(0.10, 0.25, hsl.y) * (1.0 - smoothstep(0.55, 0.75, hsl.y));
      float lumMatch = smoothstep(0.25, 0.45, hsl.z) * (1.0 - smoothstep(0.80, 0.95, hsl.z));
      return hueMatch * satMatch * lumMatch;
    }

    vec2 rotateAroundCenter(vec2 uv, float angle) {
      float c = cos(angle);
      float s = sin(angle);
      vec2 centered = uv - vec2(0.5, 0.5);
      vec2 rotated = vec2(
        centered.x * c - centered.y * s,
        centered.x * s + centered.y * c
      );
      return rotated + vec2(0.5, 0.5);
    }

    void main() {
      vec2 displaced = vTexCoord;
      if (uShaderMode < 0.5) {
        vec4 videoColor = texture2D(uVideo, displaced);
        gl_FragColor = videoColor;
        return;
      }

      if (uShaderMode < 1.5) {
        vec2 texel = vec2(1.0 / uResolution.x, 1.0 / uResolution.y);

        // Sample ripple height map for surface normals
        float left  = texture2D(uRipple, vTexCoord - vec2(texel.x, 0.0)).r;
        float right = texture2D(uRipple, vTexCoord + vec2(texel.x, 0.0)).r;
        float up    = texture2D(uRipple, vTexCoord - vec2(0.0, texel.y)).r;
        float down  = texture2D(uRipple, vTexCoord + vec2(0.0, texel.y)).r;

        // Keep a visible refractive warp while simulation remains slow/large.
        float left2  = texture2D(uRipple, vTexCoord - vec2(texel.x * 2.0, 0.0)).r;
        float right2 = texture2D(uRipple, vTexCoord + vec2(texel.x * 2.0, 0.0)).r;
        float up2    = texture2D(uRipple, vTexCoord - vec2(0.0, texel.y * 2.0)).r;
        float down2  = texture2D(uRipple, vTexCoord + vec2(0.0, texel.y * 2.0)).r;

        vec2 normal = vec2(
          (left + left2) - (right + right2),
          (up + up2) - (down + down2)
        ) * 7.5;
        displaced = vTexCoord + normal * 0.065;
        displaced = clamp(displaced, 0.0, 1.0);
        vec4 videoColor = texture2D(uVideo, displaced);
        gl_FragColor = videoColor;
        return;
      }

      if (uShaderMode > 3.5) {
        vec2 uv = vTexCoord;
        vec2 texel = 1.0 / uResolution;
        vec3 original = texture2D(uVideo, uv).rgb;
        vec3 smoothed = bilateralBlur(uv, original);
        float skin = skinMask(original);
        vec3 color = mix(original, smoothed, skin * 0.9);

        color.r = min(color.r * 1.09, 1.0);
        color.b = color.b * 0.92;
        vec3 hsl = rgb2hsl(color);
        hsl.y = min(hsl.y * 1.28, 1.0);
        color = hsl2rgb(hsl);

        vec3 bloom = vec3(0.0);
        float bloomWeight = 0.0;
        for (int i = -3; i <= 3; i++) {
          for (int j = -3; j <= 3; j++) {
            vec2 offset = vec2(float(i), float(j)) * texel * 4.0;
            bloom += texture2D(uVideo, uv + offset).rgb;
            bloomWeight += 1.0;
          }
        }
        bloom /= max(bloomWeight, 0.00001);
        color = mix(color, blendScreen(color, bloom * 0.45), 0.1);

        float skinBrightMask = skinMask(color);
        color = mix(color, min(color * 1.1, vec3(1.0)), skinBrightMask * 0.35);

        // Soft focus: subtle low-radius blur blend for a gentle beauty-filter haze.
        vec3 softFocus = vec3(0.0);
        float softFocusWeight = 0.0;
        for (int i = -1; i <= 1; i++) {
          for (int j = -1; j <= 1; j++) {
            vec2 offset = vec2(float(i), float(j)) * texel * 1.6;
            softFocus += texture2D(uVideo, uv + offset).rgb;
            softFocusWeight += 1.0;
          }
        }
        softFocus /= max(softFocusWeight, 0.00001);
        color = mix(color, softFocus, 0.07);

        vec2 sparkleUV0 = fract(uv * 0.9 + vec2(0.07, 0.11));
        vec2 sparkleOffsetA = vec2(
          sin(uTime * 0.84) * 0.028,
          cos(uTime * 0.68) * 0.024
        );
        vec2 sparkleOffsetB = vec2(
          cos(uTime * 0.76 + 1.8) * 0.022,
          sin(uTime * 0.92 + 0.6) * 0.03
        );
        float scaleA =
          1.0 +
          sin(uTime * 0.88 + 0.9) * 0.06 +
          uBeautyBurst * (0.08 + 0.06 * hash(vec2(uBeautySeed, 7.1)));
        float scaleB =
          1.0 +
          sin(uTime * 1.03 + 2.1) * 0.055 +
          uBeautyBurst * (0.08 + 0.06 * hash(vec2(uBeautySeed, 8.3)));
        vec2 sparkleUVA = fract(
          rotateAroundCenter((uv - 0.5) / scaleA + 0.5 + sparkleOffsetA, 0.31) * 1.03 +
          vec2(0.23, 0.37)
        );
        vec2 sparkleUVB = fract(
          rotateAroundCenter((uv - 0.5) / scaleB + 0.5 + sparkleOffsetB, -0.47) * 1.17 +
          vec2(0.41, 0.19)
        );
        if (uBeautyBurst > 0.001) {
          float burst = uBeautyBurst * uBeautyBurst;
          float spin0 = mix(-2.2, 2.2, hash(vec2(uBeautySeed, 0.11)));
          float spinA = mix(-2.4, 2.4, hash(vec2(uBeautySeed, 0.27)));
          float spinB = mix(-2.0, 2.0, hash(vec2(uBeautySeed, 0.53)));

          float dir0 = 6.2831853 * hash(vec2(uBeautySeed, 1.1));
          float dirA = 6.2831853 * hash(vec2(uBeautySeed, 2.3));
          float dirB = 6.2831853 * hash(vec2(uBeautySeed, 3.7));

          float dist0 = mix(0.05, 0.14, hash(vec2(uBeautySeed, 4.1))) * burst;
          float distA = mix(0.05, 0.16, hash(vec2(uBeautySeed, 5.2))) * burst;
          float distB = mix(0.04, 0.12, hash(vec2(uBeautySeed, 6.4))) * burst;

          sparkleUV0 += vec2(cos(dir0), sin(dir0)) * dist0;
          sparkleUVA += vec2(cos(dirA), sin(dirA)) * distA;
          sparkleUVB += vec2(cos(dirB), sin(dirB)) * distB;

          sparkleUV0 = rotateAroundCenter(sparkleUV0, spin0 * burst);
          sparkleUVA = rotateAroundCenter(sparkleUVA, spinA * burst);
          sparkleUVB = rotateAroundCenter(sparkleUVB, spinB * burst);
        }
        sparkleUV0 = fract(sparkleUV0);
        sparkleUVA = fract(sparkleUVA);
        sparkleUVB = fract(sparkleUVB);
        vec3 sparkle = texture2D(uSparkle, sparkleUV0).rgb;
        vec3 sparkleA = texture2D(
          uSparkle,
          sparkleUVA
        ).rgb;
        vec3 sparkleB = texture2D(
          uSparkle,
          sparkleUVB
        ).rgb;
        float sparkleOpacity0 = 0.7 + 0.35 * hash(sparkleUV0 * vec2(23.1, 17.7) + vec2(13.1, 5.7));
        float sparkleOpacityA = 0.7 + 0.35 * hash(sparkleUVA * vec2(19.3, 29.5) + vec2(29.4, 11.2));
        float sparkleOpacityB = 0.7 + 0.35 * hash(sparkleUVB * vec2(31.7, 21.9) + vec2(41.8, 23.6));
        float twinkleA = 0.75 + 0.25 * sin(uTime * 1.1 + 0.7);
        float twinkleB = 0.75 + 0.25 * sin(uTime * 0.95 + 2.2);
        color = mix(
          color,
          blendColorDodge(color, sparkle * (0.28 * sparkleOpacity0)),
          0.62
        );
        color = mix(
          color,
          blendColorDodge(color, sparkleA * (0.2 * twinkleA * sparkleOpacityA)),
          0.52
        );
        color = mix(
          color,
          blendColorDodge(color, sparkleB * (0.2 * twinkleB * sparkleOpacityB)),
          0.52
        );

        // Heart confetti burst from click point with gravity-driven falloff.
        if (uBeautyConfettiProgress >= 0.0 && uBeautyConfettiProgress <= 1.0) {
          float t = uBeautyConfettiProgress;
          float fade = 1.0 - smoothstep(0.35, 1.0, t);
          for (int i = 0; i < 18; i++) {
            float fi = float(i);
            float seed = uBeautySeed + fi * 13.73;
            float angle = hash(vec2(seed, 1.2)) * 6.2831853;
            float speed = mix(0.33, 1.02, hash(vec2(seed, 2.1)));
            float vx = cos(angle) * speed * 0.675;
            float vy = -abs(sin(angle)) * speed * 1.23 - mix(0.06, 0.27, hash(vec2(seed, 2.9)));
            float gravity = 1.35;
            vec2 pos = uBeautyConfettiOrigin + vec2(vx * t, vy * t + 0.5 * gravity * t * t);

            float size = mix(0.012, 0.03, hash(vec2(seed, 3.7)));
            float rot = hash(vec2(seed, 4.6)) * 6.2831853 + mix(-8.0, 8.0, hash(vec2(seed, 5.1))) * t;
            vec2 heartUV = rotateAroundCenter((uv - pos) / size + 0.5, rot);
            vec2 in0 = step(vec2(0.0), heartUV);
            vec2 in1 = step(heartUV, vec2(1.0));
            float inBounds = in0.x * in0.y * in1.x * in1.y;
            if (inBounds < 0.5) {
              continue;
            }

            vec4 heartSample = texture2D(uHeart, heartUV);
            float luma = dot(heartSample.rgb, vec3(0.299, 0.587, 0.114));
            float chroma = max(heartSample.r, max(heartSample.g, heartSample.b)) -
              min(heartSample.r, min(heartSample.g, heartSample.b));
            float redMask = smoothstep(
              0.46,
              0.72,
              heartSample.r - heartSample.g * 0.42 - heartSample.b * 0.25
            );
            float chromaMask = smoothstep(0.06, 0.24, chroma);
            float whiteCut = 1.0 - smoothstep(0.9, 0.995, luma);
            float keyedAlpha = redMask * chromaMask * whiteCut;
            float heartAlpha = keyedAlpha * heartSample.a * inBounds;
            heartAlpha *= fade;
            if (heartAlpha < 0.001) {
              continue;
            }

            vec3 heartColor = mix(heartSample.rgb, vec3(1.0, 0.42, 0.62), 0.28);
            color = mix(color, heartColor, heartAlpha * 0.9);
          }
        }

        gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
        return;
      }

      bool isGlass = uShaderMode > 2.5;
      vec2 uv = vTexCoord;
      if (!isGlass && uShock > 0.001) {
        vec2 centered = uv * 2.0 - 1.0;
        float originPhase = dot(uShockOrigin, vec2(1.7, 2.3));
        float wobbleX = sin((uv.y * 13.0) + (uTime * 21.0) + originPhase) * (uShock * 0.0032);
        float wobbleY = sin((uv.x * 11.0) + (uTime * 19.0) + 1.4 + originPhase) * (uShock * 0.0032);
        float pulse = sin(uTime * 29.0) * (uShock * 0.0013);
        uv += vec2(
          wobbleX + centered.x * pulse,
          wobbleY + centered.y * pulse
        );
        uv = clamp(uv, 0.0, 1.0);
      }

      vec4 video = texture2D(uVideo, uv);
      vec3 scratches = texture2D(uScratches, uv).rgb;
      vec3 dust = texture2D(uDust, uv).rgb;

      float luma = dot(video.rgb, vec3(0.299, 0.587, 0.114));

      vec3 bronzeHighlight = vec3(0.72, 0.52, 0.24);
      vec3 bronzeShadow = vec3(0.18, 0.13, 0.06);
      vec3 bronzeBase = mix(bronzeShadow, bronzeHighlight, luma);
      vec3 color = isGlass
        ? video.rgb
        : mix(bronzeBase, video.rgb * bronzeHighlight * 1.4, 0.28);

      float overlayStrength = isGlass ? 0.14 : 0.28;
      float scratchStrength = isGlass ? 0.1 : 0.2;
      float dustStrength = isGlass ? 0.08 : 0.16;
      color = mix(color, blendOverlay(color, scratches), overlayStrength);
      color = blendScreen(color, scratches * scratchStrength);
      color = blendScreen(color, dust * dustStrength);

      float grain = hash(uv * uResolution + vec2(floor(uTime * 24.0), 0.0));
      color += (grain - 0.5) * 0.025;

      // Bronze-only tap ring: expands quickly at first, then slows as it grows.
      if (!isGlass && uShock > 0.001) {
        vec2 ringDelta = uv - uShockOrigin;
        float ringDist = length(ringDelta * vec2(uResolution.x / uResolution.y, 1.0));
        float ringProgress = 1.0 - uShock;
        float easedProgress = 1.0 - pow(1.0 - ringProgress, 2.4);
        float ringRadius = easedProgress * 0.9;
        float ringWidth = mix(0.05, 0.015, easedProgress);
        float ring = smoothstep(ringWidth, 0.0, abs(ringDist - ringRadius));
        float ringFade = pow(uShock, 0.7);
        vec3 ringColor = isGlass ? vec3(0.94) : bronzeHighlight * 1.25;
        color = mix(color, ringColor, ring * ringFade * 0.45);
      }

      if (isGlass && uGlassShine >= 0.0) {
        float startX = uGlassShineDir > 0.0 ? -0.6 : 1.6;
        float endX = uGlassShineDir > 0.0 ? 1.6 : -0.6;
        float shineCenterX = mix(startX, endX, uGlassShine);

        float signedAngle = uGlassShineDir > 0.0 ? uGlassShineAngle : -uGlassShineAngle;
        float c = cos(signedAngle);
        float s = sin(signedAngle);
        vec2 centered = uv - vec2(shineCenterX, 0.5);
        vec2 rotated = vec2(
          centered.x * c - centered.y * s,
          centered.x * s + centered.y * c
        );

        vec2 shineUV = vec2(rotated.x * 2.4 + 0.5, rotated.y + 0.5);
        vec3 shine = texture2D(uShine, shineUV).rgb;
        float shineLuma = dot(shine, vec3(0.299, 0.587, 0.114));
        float textureMask = smoothstep(0.62, 0.98, shineLuma);
        float bandMask = smoothstep(0.32, 0.0, abs(rotated.x));
        float shineEnvelope =
          smoothstep(0.0, 0.12, uGlassShine) *
          (1.0 - smoothstep(0.72, 1.0, uGlassShine));
        float shineStrength = textureMask * bandMask * shineEnvelope;
        color = blendScreen(color, vec3(shineStrength * 0.32));
      }

      vec2 vigUV = uv * 2.0 - 1.0;
      float vignette = 1.0 - dot(vigUV, vigUV) * 0.45;
      color *= vignette;
      color *= isGlass ? 1.0 : 0.82;

      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }
  `;

  const program = createProgram(gl, vertexShaderSource, fragmentShaderSource);
  if (!program) return null;

  const positionBuffer = gl.createBuffer();
  if (!positionBuffer) return null;

  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([
      -1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1,
    ]),
    gl.STATIC_DRAW,
  );

  const aPosition = gl.getAttribLocation(program, "aPosition");
  const uVideo = gl.getUniformLocation(program, "uVideo");
  const uRipple = gl.getUniformLocation(program, "uRipple");
  const uScratches = gl.getUniformLocation(program, "uScratches");
  const uDust = gl.getUniformLocation(program, "uDust");
  const uShine = gl.getUniformLocation(program, "uShine");
  const uSparkle = gl.getUniformLocation(program, "uSparkle");
  const uHeart = gl.getUniformLocation(program, "uHeart");
  const uResolution = gl.getUniformLocation(program, "uResolution");
  const uShaderMode = gl.getUniformLocation(program, "uShaderMode");
  const uTime = gl.getUniformLocation(program, "uTime");
  const uShock = gl.getUniformLocation(program, "uShock");
  const uShockOrigin = gl.getUniformLocation(program, "uShockOrigin");
  const uGlassShine = gl.getUniformLocation(program, "uGlassShine");
  const uGlassShineDir = gl.getUniformLocation(program, "uGlassShineDir");
  const uGlassShineAngle = gl.getUniformLocation(program, "uGlassShineAngle");
  const uBeautyBurst = gl.getUniformLocation(program, "uBeautyBurst");
  const uBeautySeed = gl.getUniformLocation(program, "uBeautySeed");
  const uBeautyConfettiProgress = gl.getUniformLocation(
    program,
    "uBeautyConfettiProgress",
  );
  const uBeautyConfettiOrigin = gl.getUniformLocation(
    program,
    "uBeautyConfettiOrigin",
  );

  if (
    aPosition < 0 ||
    !uVideo ||
    !uRipple ||
    !uScratches ||
    !uDust ||
    !uShine ||
    !uSparkle ||
    !uHeart ||
    !uResolution ||
    !uShaderMode ||
    !uTime ||
    !uShock ||
    !uShockOrigin ||
    !uGlassShine ||
    !uGlassShineDir ||
    !uGlassShineAngle ||
    !uBeautyBurst ||
    !uBeautySeed ||
    !uBeautyConfettiProgress ||
    !uBeautyConfettiOrigin
  ) {
    return null;
  }

  const rippleTexture = gl.createTexture();
  const videoTexture = gl.createTexture();
  const scratchesTexture = gl.createTexture();
  const dustTexture = gl.createTexture();
  const shineTexture = gl.createTexture();
  const sparkleTexture = gl.createTexture();
  const heartTexture = gl.createTexture();
  if (
    !rippleTexture ||
    !videoTexture ||
    !scratchesTexture ||
    !dustTexture ||
    !shineTexture ||
    !sparkleTexture ||
    !heartTexture
  ) {
    return null;
  }

  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

  gl.bindTexture(gl.TEXTURE_2D, rippleTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  gl.bindTexture(gl.TEXTURE_2D, videoTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  gl.bindTexture(gl.TEXTURE_2D, scratchesTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 255]),
  );

  gl.bindTexture(gl.TEXTURE_2D, dustTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 255]),
  );

  gl.bindTexture(gl.TEXTURE_2D, shineTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 255]),
  );

  gl.bindTexture(gl.TEXTURE_2D, sparkleTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 255]),
  );

  gl.bindTexture(gl.TEXTURE_2D, heartTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 255]),
  );

  return {
    gl,
    program,
    positionBuffer,
    aPosition,
    uVideo,
    uRipple,
    uScratches,
    uDust,
    uShine,
    uSparkle,
    uHeart,
    uResolution,
    uShaderMode,
    uTime,
    uShock,
    uShockOrigin,
    uGlassShine,
    uGlassShineDir,
    uGlassShineAngle,
    uBeautyBurst,
    uBeautySeed,
    uBeautyConfettiProgress,
    uBeautyConfettiOrigin,
    rippleTexture,
    videoTexture,
    scratchesTexture,
    dustTexture,
    shineTexture,
    sparkleTexture,
    heartTexture,
  };
}

export function useRipple(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  videoRef: RefObject<HTMLVideoElement | null>,
  mode: ShaderMode = "ripple",
): UseRippleResult {
  const modeRef = useRef<ShaderMode>(mode);
  const shockRef = useRef(0);
  const shockOriginRef = useRef({ x: 0.5, y: 0.5 });
  const glassShineProgressRef = useRef(-1);
  const glassShineDurationRef = useRef(0.6);
  const glassShineDirectionRef = useRef(1);
  const glassShineAngleRef = useRef(Math.PI / 3);
  const beautyBurstRef = useRef(0);
  const beautyBurstElapsedRef = useRef(0);
  const beautySeedRef = useRef(Math.random() * 1000);
  const beautyConfettiProgressRef = useRef(-1);
  const beautyConfettiOriginRef = useRef({ x: 0.5, y: 0.5 });
  const startTimeRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const simWidthRef = useRef(0);
  const simHeightRef = useRef(0);
  const currentRef = useRef<Float32Array>(new Float32Array(0));
  const previousRef = useRef<Float32Array>(new Float32Array(0));
  const bytesRef = useRef<Uint8Array>(new Uint8Array(0));
  const frameRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const glRef = useRef<GLHandles | null>(null);

  const ensureSimulationSize = useCallback((canvas: HTMLCanvasElement) => {
    const nextWidth = Math.max(2, Math.floor(canvas.width / SIMULATION_DIVISOR));
    const nextHeight = Math.max(2, Math.floor(canvas.height / SIMULATION_DIVISOR));
    const sizeChanged =
      simWidthRef.current !== nextWidth || simHeightRef.current !== nextHeight;

    if (!sizeChanged) return;

    simWidthRef.current = nextWidth;
    simHeightRef.current = nextHeight;

    const size = nextWidth * nextHeight;
    currentRef.current = new Float32Array(size);
    previousRef.current = new Float32Array(size);
    bytesRef.current = new Uint8Array(size);
  }, []);

  const addRipple = useCallback(
    (x: number, y: number) => {
      if (modeRef.current !== "ripple") return;
      const canvas = canvasRef.current;
      if (!canvas) return;

      ensureSimulationSize(canvas);

      const simWidth = simWidthRef.current;
      const simHeight = simHeightRef.current;
      const current = currentRef.current;
      if (!simWidth || !simHeight || current.length === 0) return;

      const cx = Math.floor((x / canvas.width) * simWidth);
      const cy = Math.floor((y / canvas.height) * simHeight);
      const radiusSquared = RIPPLE_RADIUS * RIPPLE_RADIUS;

      for (let dy = -RIPPLE_RADIUS; dy <= RIPPLE_RADIUS; dy += 1) {
        for (let dx = -RIPPLE_RADIUS; dx <= RIPPLE_RADIUS; dx += 1) {
          if (dx * dx + dy * dy > radiusSquared) continue;

          const nx = cx + dx;
          const ny = cy + dy;
          if (nx <= 0 || nx >= simWidth - 1 || ny <= 0 || ny >= simHeight - 1) {
            continue;
          }

          current[ny * simWidth + nx] = RIPPLE_VALUE;
        }
      }
    },
    [canvasRef, ensureSimulationSize],
  );

  useEffect(() => {
    modeRef.current = mode;
    if (mode !== "ripple") {
      currentRef.current.fill(0);
      previousRef.current.fill(0);
      bytesRef.current.fill(128);
      frameRef.current = 0;
    }
    if (mode !== "bronze") {
      shockRef.current = 0;
      shockOriginRef.current = { x: 0.5, y: 0.5 };
    }
    if (mode !== "glass") {
      glassShineProgressRef.current = -1;
      glassShineDurationRef.current = 0.6;
      glassShineDirectionRef.current = 1;
      glassShineAngleRef.current = Math.PI / 3;
    }
    if (mode !== "beauty") {
      beautyBurstRef.current = 0;
      beautyBurstElapsedRef.current = 0;
      beautyConfettiProgressRef.current = -1;
      beautyConfettiOriginRef.current = { x: 0.5, y: 0.5 };
    }
  }, [mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    ensureSimulationSize(canvas);
    const glHandles = createGL(canvas);
    if (!glHandles) return;
    glRef.current = glHandles;
    let isCancelled = false;

    const addAmbientDisturbance = () => {
      const simWidth = simWidthRef.current;
      const simHeight = simHeightRef.current;
      const current = currentRef.current;
      if (!simWidth || !simHeight || current.length === 0) return;

      const clusterSize = 12 + Math.floor(Math.random() * 7);
      const x = 1 + Math.floor(Math.random() * Math.max(1, simWidth - 2));
      const y = 1 + Math.floor(Math.random() * Math.max(1, simHeight - 2));

      for (let i = 0; i < clusterSize; i += 1) {
        const nx = x + Math.floor(Math.random() * 3) - 1;
        const ny = y + Math.floor(Math.random() * 3) - 1;
        if (nx <= 0 || nx >= simWidth - 1 || ny <= 0 || ny >= simHeight - 1) {
          continue;
        }
        current[ny * simWidth + nx] = DISTURBANCE_VALUE;
      }
    };

    const stepSimulation = () => {
      const simWidth = simWidthRef.current;
      const simHeight = simHeightRef.current;
      if (!simWidth || !simHeight) return;

      const current = currentRef.current;
      const previous = previousRef.current;

      for (let y = 1; y < simHeight - 1; y += 1) {
        for (let x = 1; x < simWidth - 1; x += 1) {
          const idx = y * simWidth + x;
          const next =
            ((current[idx - 1] +
              current[idx + 1] +
              current[idx - simWidth] +
              current[idx + simWidth]) /
              2 -
              previous[idx]) *
            DAMPING;
          previous[idx] = next;
        }
      }

      const temp = currentRef.current;
      currentRef.current = previousRef.current;
      previousRef.current = temp;
    };

    const render = () => {
      const handles = glRef.current;
      if (!handles) return;
      const currentMode = modeRef.current;
      const isRippleMode = currentMode === "ripple";
      const isBronzeMode = currentMode === "bronze";
      const isGlassMode = currentMode === "glass";
      const isBeautyMode = currentMode === "beauty";
      const now = performance.now();
      if (startTimeRef.current === null) {
        startTimeRef.current = now;
      }
      const lastFrameTime = lastFrameTimeRef.current ?? now;
      const dt = Math.max(0, (now - lastFrameTime) / 1000);
      lastFrameTimeRef.current = now;

      ensureSimulationSize(canvas);
      if (isRippleMode) {
        stepSimulation();
        frameRef.current += 1;
        if (frameRef.current % AMBIENT_INTERVAL === 0) {
          addAmbientDisturbance();
        }
      }
      if (isBronzeMode && shockRef.current > 0.001) {
        shockRef.current *= 0.92;
      } else if (!isBronzeMode) {
        shockRef.current = 0;
      }
      if (isGlassMode && glassShineProgressRef.current >= 0) {
        glassShineProgressRef.current += dt / glassShineDurationRef.current;
        if (glassShineProgressRef.current > 1) {
          glassShineProgressRef.current = -1;
        }
      } else if (!isGlassMode && !isBeautyMode) {
        glassShineProgressRef.current = -1;
      }
      if (isBeautyMode && beautyBurstRef.current > 0.0) {
        beautyBurstElapsedRef.current += dt;
        const progress = Math.min(
          1,
          beautyBurstElapsedRef.current / BEAUTY_BURST_DURATION_S,
        );
        // Fast initial burst, then a longer subtle tail.
        beautyBurstRef.current = Math.exp(-3.0 * progress);
        if (progress >= 1) {
          beautyBurstRef.current = 0;
          beautyBurstElapsedRef.current = BEAUTY_BURST_DURATION_S;
        }
      } else if (!isBeautyMode) {
        beautyBurstRef.current = 0;
        beautyBurstElapsedRef.current = 0;
      }
      if (isBeautyMode && beautyConfettiProgressRef.current >= 0) {
        beautyConfettiProgressRef.current += dt / BEAUTY_CONFETTI_DURATION_S;
        if (beautyConfettiProgressRef.current > 1) {
          beautyConfettiProgressRef.current = -1;
        }
      } else if (!isBeautyMode) {
        beautyConfettiProgressRef.current = -1;
      }

      const simWidth = simWidthRef.current;
      const simHeight = simHeightRef.current;
      const current = currentRef.current;
      const bytes = bytesRef.current;
      let maxRipple = 0;
      if (isRippleMode) {
        for (let i = 0; i < current.length; i += 1) {
          if (current[i] > maxRipple) {
            maxRipple = current[i];
          }
          const value = Math.max(0, Math.min(255, current[i] + 128));
          bytes[i] = value;
        }
      } else {
        bytes.fill(128);
      }

      if (DEBUG_RIPPLE) {
        // Confirms the simulation buffer contains non-zero peaks after interaction.
        console.debug("[useRipple] max ripple height:", maxRipple);
      }

      const { gl } = handles;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(handles.program);

      gl.bindBuffer(gl.ARRAY_BUFFER, handles.positionBuffer);
      gl.enableVertexAttribArray(handles.aPosition);
      gl.vertexAttribPointer(handles.aPosition, 2, gl.FLOAT, false, 0, 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, handles.videoTexture);
      if (video.readyState >= 2) {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          video,
        );
      }

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, handles.rippleTexture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.LUMINANCE,
        simWidth,
        simHeight,
        0,
        gl.LUMINANCE,
        gl.UNSIGNED_BYTE,
        bytes,
      );

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, handles.scratchesTexture);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, handles.dustTexture);

      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, handles.shineTexture);

      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, handles.sparkleTexture);

      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, handles.heartTexture);

      gl.uniform1i(handles.uVideo, 0);
      gl.uniform1i(handles.uScratches, 1);
      gl.uniform1i(handles.uDust, 2);
      gl.uniform1i(handles.uRipple, 3);
      gl.uniform1i(handles.uShine, 4);
      gl.uniform1i(handles.uSparkle, 5);
      gl.uniform1i(handles.uHeart, 7);
      gl.uniform2f(
        handles.uResolution,
        isRippleMode ? simWidth : canvas.width,
        isRippleMode ? simHeight : canvas.height,
      );
      gl.uniform1f(
        handles.uShaderMode,
        currentMode === "none"
          ? 0
          : currentMode === "ripple"
            ? 1
            : currentMode === "bronze"
              ? 2
              : currentMode === "glass"
                ? 3
                : 4,
      );
      gl.uniform1f(
        handles.uTime,
        (now - (startTimeRef.current ?? now)) / 1000,
      );
      gl.uniform1f(handles.uShock, isBronzeMode ? shockRef.current : 0);
      gl.uniform2f(
        handles.uShockOrigin,
        shockOriginRef.current.x,
        shockOriginRef.current.y,
      );
      gl.uniform1f(handles.uGlassShine, glassShineProgressRef.current);
      gl.uniform1f(handles.uGlassShineDir, glassShineDirectionRef.current);
      gl.uniform1f(handles.uGlassShineAngle, glassShineAngleRef.current);
      gl.uniform1f(handles.uBeautyBurst, beautyBurstRef.current);
      gl.uniform1f(handles.uBeautySeed, beautySeedRef.current);
      gl.uniform1f(
        handles.uBeautyConfettiProgress,
        beautyConfettiProgressRef.current,
      );
      gl.uniform2f(
        handles.uBeautyConfettiOrigin,
        beautyConfettiOriginRef.current.x,
        beautyConfettiOriginRef.current.y,
      );

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafRef.current = window.requestAnimationFrame(render);
    };

    const pointerToCanvas = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const normalizedX = (clientX - rect.left) / rect.width;
      const normalizedY = (clientY - rect.top) / rect.height;

      // Canvas is mirrored in CSS, so only X needs correction.
      const correctedX = 1 - normalizedX;
      if (modeRef.current === "bronze") {
        shockRef.current = 1.0;
        shockOriginRef.current = { x: correctedX, y: normalizedY };
        return;
      }
      if (modeRef.current === "glass") {
        glassShineProgressRef.current = 0;
        glassShineDurationRef.current = 0.05 + Math.random() * 0.45;
        glassShineDirectionRef.current = Math.random() < 0.5 ? -1 : 1;
        glassShineAngleRef.current = Math.random() * (Math.PI / 4);
        return;
      }
      if (modeRef.current === "beauty") {
        beautySeedRef.current = Math.random() * 10000;
        beautyBurstRef.current = 1;
        beautyBurstElapsedRef.current = 0;
        beautyConfettiProgressRef.current = 0;
        beautyConfettiOriginRef.current = { x: correctedX, y: normalizedY };
        return;
      }
      if (modeRef.current === "ripple") {
        const x = correctedX * canvas.width;
        const y = normalizedY * canvas.height;
        addRipple(x, y);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      pointerToCanvas(event.clientX, event.clientY);
    };

    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) return;
      pointerToCanvas(touch.clientX, touch.clientY);
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("touchstart", onTouchStart, { passive: true });
    Promise.all([
      loadImageTexture(glHandles.gl, glHandles.scratchesTexture, "/textures/texture-scratches.png"),
      loadImageTexture(glHandles.gl, glHandles.dustTexture, "/textures/texture-dust.jpg"),
      loadImageTexture(glHandles.gl, glHandles.shineTexture, "/textures/shine.png"),
      loadImageTexture(
        glHandles.gl,
        glHandles.sparkleTexture,
        `/textures/bokeh.png?v=${Date.now()}`,
        false,
      ),
      loadImageTexture(glHandles.gl, glHandles.heartTexture, "/textures/heart.png", true),
    ])
      .catch((error) => {
        // Keep rendering with fallback textures if loading fails.
        console.warn(error);
      })
      .finally(() => {
        if (isCancelled) return;
        rafRef.current = window.requestAnimationFrame(render);
      });

    return () => {
      isCancelled = true;
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
      }
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("touchstart", onTouchStart);

      if (!glRef.current) return;
      const {
        gl,
        positionBuffer,
        rippleTexture,
        videoTexture,
        scratchesTexture,
        dustTexture,
        shineTexture,
        sparkleTexture,
        heartTexture,
        program,
      } =
        glRef.current;
      gl.deleteBuffer(positionBuffer);
      gl.deleteTexture(rippleTexture);
      gl.deleteTexture(videoTexture);
      gl.deleteTexture(scratchesTexture);
      gl.deleteTexture(dustTexture);
      gl.deleteTexture(shineTexture);
      gl.deleteTexture(sparkleTexture);
      gl.deleteTexture(heartTexture);
      gl.deleteProgram(program);
      glRef.current = null;
    };
  }, [addRipple, canvasRef, ensureSimulationSize, videoRef]);

  return { canvasRef, addRipple };
}

