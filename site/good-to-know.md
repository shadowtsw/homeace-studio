# Good to know

How HomeAce Studio behaves in a few places, the same as the *Good to know* tab in the settings window.

<script setup lang="ts">
import { data as topics } from "./good-to-know.data";
</script>

<section v-for="entry in topics" :key="entry.topic">
  <h2 :id="entry.topic">{{ entry.title }}</h2>
  <p v-for="(paragraph, index) in entry.paragraphs" :key="index">{{ paragraph }}</p>
</section>
