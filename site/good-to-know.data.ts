import en from "../frontend/src/locales/en";
import { GOOD_TO_KNOW_TOPICS, type GoodToKnowTopic } from "../frontend/src/constants/settings";

/**
 * The topics of the app's "Good to know" tab, read from the app's own English texts while the site
 * is built: one source for the app and the site, so a changed text changes here too.
 */

export interface GoodToKnowEntry {
  topic: GoodToKnowTopic;
  title: string;
  paragraphs: string[];
}

/** Topics the site leaves out: beta features stay out of public texts until they are approved. */
const LEFT_OUT: readonly GoodToKnowTopic[] = ["sortingEntities"];

/** The app fills {key} with the modifier key of the device; the site names both. */
const MODIFIER_KEY = "Ctrl (⌘ on a Mac)";

function fill(text: string, topic: string): string {
  const filled = text.replaceAll("{key}", MODIFIER_KEY);
  if (/\{\w+\}/.test(filled)) throw new Error(`good-to-know: unfilled placeholder in "${topic}"`);
  return filled;
}

export declare const data: GoodToKnowEntry[];

export default {
  load(): GoodToKnowEntry[] {
    const texts = en.settings.goodToKnow as Record<string, Record<string, unknown>>;
    return GOOD_TO_KNOW_TOPICS.filter(({ topic }) => !LEFT_OUT.includes(topic)).map(({ topic }) => {
      const entry = texts[topic];
      const paragraphs = [entry.text, entry.together, entry.more]
        .filter((part): part is string => typeof part === "string")
        .map((part) => fill(part, topic));
      return { topic, title: fill(String(entry.title), topic), paragraphs };
    });
  },
};
