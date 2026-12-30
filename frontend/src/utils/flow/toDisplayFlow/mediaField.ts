import type { BlockChip, CatalogEntry, ChipEdit, ConfigPath, ValueEditor } from "@/types/editor";
import { isRecord } from "@/utils/record";

import { isTemplate } from "../valueEditors";
import type { Raw } from "./context";
import { fieldChips, missingFields, type FieldChipsOptions } from "./fieldChips";

/**
 * What "Medien abspielen" plays (0.18, Fund 181). HA describes one field `media` for it and takes only
 * an object there: the ID of the medium and its type, with what HA's own editor notes about it in
 * `metadata`. Shown are two fields, each writing that object.
 */
const PLAY_MEDIA = "media_player.play_media";
const MEDIA = "media";
const PARTS = ["media_content_id", "media_content_type"] as const;
const [CONTENT_ID, CONTENT_TYPE] = PARTS;

/** The types HA's own editor names; a player may take others ("audio/mp3"), so they can be typed. */
const CONTENT_TYPES = ["music", "playlist", "video", "tvshow", "episode", "channel", "image"];

/** What `metadata` says about the medium chosen before; HA's editor lets go of it with a new one. */
const OLD_MEDIUM: ReadonlySet<string> = new Set([
  "title",
  "thumbnail",
  "media_class",
  "children_media_class",
]);

const isEmpty = (value: unknown): boolean => value === undefined || value === null || value === "";

/** The set fields of a block and those it still needs, the media of "Medien abspielen" as two. */
export function setAndMissingFields({
  key,
  ...fields
}: FieldChipsOptions & { key: string }): BlockChip[] {
  const { values, entry } = fields;
  const chipsOf = (options: FieldChipsOptions): BlockChip[] => [
    ...fieldChips(options),
    ...missingFields(options),
  ];
  if (key !== PLAY_MEDIA || !entry || !isOneMedium(entry)) return chipsOf(fields);

  const { [MEDIA]: _field, ...otherFields } = entry.fields;
  const { [MEDIA]: media, ...otherValues } = values;
  const others = { ...fields, values: otherValues, entry: { ...entry, fields: otherFields } };

  // The older form has both beside each other in `data`; HA refuses it together with `media`
  const isOlderForm = !(MEDIA in values) && PARTS.some((part) => part in values);
  if (isOlderForm) return chipsOf(others);

  if (isWhole({ media, fields })) return chipsOf(fields).map(withoutFixedText);

  return [...mediumChips({ media, fields, entry }), ...chipsOf(others)];
}

/** HA describes `media` as one medium; a list of them has no fields here. */
function isOneMedium(entry: CatalogEntry): boolean {
  const options = entry.fields[MEDIA]?.selector?.[MEDIA];
  const isMultiple = isRecord(options) && options.multiple === true;

  return entry.fields[MEDIA]?.selector?.[MEDIA] !== undefined && !isMultiple;
}

type MediaOptions = { media: unknown; fields: FieldChipsOptions };

/** One formula, an ingredient of a blueprint, or a list: it has no parts to edit. */
function isWhole({ media, fields }: MediaOptions): boolean {
  return isTemplate(media) || Array.isArray(media) || fields.context.isPlace(media);
}

/** Without the way to a fixed text, which HA refuses for the whole of `media`. */
function withoutFixedText(chip: BlockChip): BlockChip {
  if (chip.edit?.path.at(-1) !== MEDIA) return chip;

  const { variants: _variants, variant: _variant, ...edit } = chip.edit;
  return { ...chip, edit };
}

/** The object of the medium; a text saved for the whole of it, which HA refuses, is its ID. */
function itemOf(media: unknown): Raw {
  if (isRecord(media)) return media;

  return isEmpty(media) ? {} : { [CONTENT_ID]: media };
}

/** The two fields of a medium: set ones, and those HA cannot do without. */
function mediumChips({
  media,
  fields,
  entry,
}: MediaOptions & { entry: CatalogEntry }): BlockChip[] {
  const { context } = fields;
  const path = [...fields.valuesPath, MEDIA];
  const item = itemOf(media);
  const isAwaited = (part: string): boolean =>
    part in item && context.missingPaths.has([...path, part].join("."));
  const set = PARTS.filter((part) => !isEmpty(item[part]) || isAwaited(part));

  const field = (part: string) => ({
    name: context.texts.labels[part] ?? part,
    description: null,
    required: true,
    selector: { text: {} },
  });
  const inner: FieldChipsOptions = {
    ...fields,
    values: Object.fromEntries(set.map((part) => [part, item[part]])),
    valuesPath: path,
    entry: { ...entry, fields: Object.fromEntries(PARTS.map((part) => [part, field(part)])) },
  };

  return [...fieldChips(inner), ...missingFields(inner)].map((chip) =>
    chip.edit ? { ...chip, edit: partEdit({ edit: chip.edit, media, item, path, fields }) } : chip,
  );
}

type PartEditOptions = MediaOptions & { edit: ChipEdit; item: Raw; path: ConfigPath };

/** What clicking one of the two edits, and what it writes. */
function partEdit({ edit, media, item, path, fields }: PartEditOptions): ChipEdit {
  const part = String(edit.path.at(-1));
  const own = part === CONTENT_TYPE ? withSuggestions(edit) : edit;
  const write = (value: unknown): Raw => withPart({ item, part, value });

  if (isRecord(media)) return isRecord(media.metadata) ? { ...own, whole: { path, write } } : own;
  if (part === CONTENT_TYPE) return { ...own, whole: { path, write } };

  // A text has no place of its own for the ID yet, so nothing is an ingredient's place there
  if (!isEmpty(media)) return { ...own, ...atWhole({ own, path }), wrap: write };

  // An own blueprint waits for the whole of it ("Fest" without a value): this field asks for it
  const isAwaited = fields.context.missingPaths.has(path.join("."));
  const asked = isAwaited ? { ...atWhole({ own, path }), value: null, isAsked: true } : {};
  return { ...own, ...asked, whole: { path, write } };
}

/** The edit's place, and the one of each way to give the value, moved to the whole of `media`. */
const atWhole = ({ own, path }: { own: ChipEdit; path: ConfigPath }): Partial<ChipEdit> => ({
  path,
  ...(own.variants && { variants: own.variants.map((variant) => ({ ...variant, path })) }),
});

/** The medium with one part changed; what `metadata` said about the one before goes. */
function withPart({ item, part, value }: { item: Raw; part: string; value: unknown }): Raw {
  const changed: Raw = { ...item, [part]: value };
  if (!isRecord(item.metadata)) return changed;

  const kept = Object.entries(item.metadata).filter(([name]) => !OLD_MEDIUM.has(name));
  if (kept.length > 0) return { ...changed, metadata: Object.fromEntries(kept) };

  const { metadata: _metadata, ...rest } = changed;
  return rest;
}

/** The field with the usual types beside it; the formula stays the formula window. */
function withSuggestions(edit: ChipEdit): ChipEdit {
  const suggested = (editor: ValueEditor): ValueEditor =>
    editor.type === "text"
      ? { type: "values", suggestions: CONTENT_TYPES, isSingle: true }
      : editor;

  return {
    ...edit,
    editor: suggested(edit.editor),
    ...(edit.variants && {
      variants: edit.variants.map((variant) => ({
        ...variant,
        editor: suggested(variant.editor),
      })),
    }),
  };
}
