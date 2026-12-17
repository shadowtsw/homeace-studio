<template>
  <figure class="clip">
    <div class="clip__frame">
      <video
        v-if="!missing"
        ref="video"
        class="clip__video"
        :src="src"
        :poster="poster"
        :aria-label="label"
        muted
        loop
        playsinline
        preload="none"
        @click="toggle"
        @play="playing = true"
        @pause="playing = false"
      />
      <!-- Only while writing locally: the clips are recorded when the site is published -->
      <div v-else class="clip__missing">
        Clip “{{ name }}” is recorded when the site is published.
      </div>
      <button
        v-if="!missing && !playing"
        class="clip__play"
        type="button"
        :aria-label="`Play: ${label}`"
        @click="toggle"
      >
        <!-- Drawn, not "▶": Windows shows that character as a coloured emoji -->
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
          <path d="M8 5v14l11-7z" fill="currentColor" />
        </svg>
      </button>
    </div>
    <figcaption v-if="$slots.default" class="clip__caption"><slot /></figcaption>
  </figure>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from "vue";
import { withBase } from "vitepress";

/**
 * A short clip that loops like a GIF, but as a small, sharp video.
 * - Loads nothing before it is on screen (preload none, a still picture first).
 * - Plays only while it is on screen and stops when scrolled away.
 * - With "reduce motion" set on the device it never starts by itself: still picture and a play button.
 */
const props = defineProps<{
  /** File name in public/clips without the extension, the same as the script in recordings.mjs. */
  name: string;
  /** What the clip shows, for screen readers. */
  label: string;
}>();

const src = computed(() => withBase(`/clips/${props.name}.mp4`));
const poster = computed(() => withBase(`/clips/${props.name}.jpg`));

const video = useTemplateRef<HTMLVideoElement>("video");
const playing = ref(false);
const missing = ref(false);

let observer: IntersectionObserver | undefined;
let reducedMotion = false;

/** Starts the clip; a browser that refuses (no source, autoplay rules) just leaves the still picture. */
function play(element: HTMLVideoElement): void {
  element.play().catch(() => {});
}

function toggle(): void {
  const element = video.value;
  if (!element) return;
  if (element.paused) play(element);
  else element.pause();
}

onMounted(async () => {
  if (import.meta.env.DEV) {
    const answer = await fetch(poster.value, { method: "HEAD" });
    missing.value = !answer.ok;
    if (missing.value) return;
  }

  reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) return;

  observer = new IntersectionObserver(
    ([entry]) => {
      const element = video.value;
      if (!element) return;
      if (entry.isIntersecting) play(element);
      else element.pause();
    },
    { threshold: 0.5 },
  );
  if (video.value) observer.observe(video.value);
});

onBeforeUnmount(() => observer?.disconnect());
</script>

<style scoped>
.clip {
  margin: 20px 0;
}

.clip__frame {
  position: relative;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  overflow: hidden;
  background: var(--vp-c-bg-alt);
  /* The clips are filmed at 1280 × 800; the room stays reserved while nothing is loaded yet */
  aspect-ratio: 1280 / 800;
}

.clip__video {
  display: block;
  width: 100%;
  height: 100%;
  cursor: pointer;
}

.clip__missing {
  display: grid;
  place-items: center;
  height: 100%;
  padding: 16px;
  color: var(--vp-c-text-2);
  text-align: center;
}

.clip__play {
  position: absolute;
  inset: 50% auto auto 50%;
  transform: translate(-50%, -50%);
  width: 64px;
  height: 64px;
  border-radius: 50%;
  border: 0;
  background: var(--vp-c-brand-1);
  color: var(--vp-c-white);
  display: grid;
  place-items: center;
  cursor: pointer;
}

.clip__play:focus-visible {
  outline: 2px solid var(--vp-c-brand-2);
  outline-offset: 3px;
}

.clip__caption {
  margin-top: 8px;
  color: var(--vp-c-text-2);
  font-size: 14px;
}
</style>
