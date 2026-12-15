#version 300 es
precision highp float;
precision highp int;

uniform highp isampler3D volumes[TEXTURE_COUNT];
uniform ivec3 volumeSize;
uniform vec3 origin;
uniform vec3 columnStep;
uniform vec3 rowStep;
uniform bool linear;
uniform vec2 windowWidthLevel;
out vec4 color;

float voxel(ivec3 p) {
  int depth = textureSize(volumes[0], 0).z;
  // FETCH_PRECEDING_TEXTURES
  return float(texelFetch(volumes[TEXTURE_COUNT - 1], p, 0).r);
}

float interpolate(vec3 p, ivec3 size) {
  vec3 q = clamp(p - 0.5, vec3(0.0), vec3(size - 1));
  ivec3 a = ivec3(q);
  ivec3 b = min(a + 1, size - 1);
  vec3 f = fract(q);
  float low = mix(
    mix(voxel(a), voxel(ivec3(b.x, a.yz)), f.x),
    mix(voxel(ivec3(a.x, b.y, a.z)), voxel(ivec3(b.xy, a.z)), f.x),
    f.y
  );
  if (f.z == 0.0) return low;
  float high = mix(
    mix(voxel(ivec3(a.xy, b.z)), voxel(ivec3(b.x, a.y, b.z)), f.x),
    mix(voxel(ivec3(a.x, b.yz)), voxel(b), f.x),
    f.y
  );
  return mix(low, high, f.z);
}

void main() {
  // readPixels returns the bottom row first. It corresponds to image row zero.
  vec3 p = origin + gl_FragCoord.y * rowStep + gl_FragCoord.x * columnStep;
  ivec3 size = volumeSize;
  if (any(lessThan(p, vec3(0.0))) ||
      (linear ? any(greaterThan(p, vec3(size))) : any(greaterThanEqual(p, vec3(size))))) {
    color = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float value = linear ? interpolate(p, size) : voxel(ivec3(p));
  float width = windowWidthLevel.x;
  float level = windowWidthLevel.y;
  float gray = floor((value - level + width * 0.5) * (255.0 / width) + 0.5);
  color = vec4(vec3(gray / 255.0), 1.0);
}
