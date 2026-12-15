# Move automations to a new blueprint version

<Clip name="blueprint-versions-light" label="Saving a blueprint asks which automations the new version applies to" />

Every save of your own blueprint becomes a new version. When automations use it, HomeAce asks which
of them the new version should apply to, and shows what changes for each. The others keep running
unchanged on their version, which stays in Home Assistant as a blueprint file of its own and runs
without HomeAce too.

Later, an automation on an older version offers “Move to version …” in its header. To move several
at once, open the blueprint's *Used by* tab. Before moving, HomeAce keeps a version of each
automation, so its *Versions* tab brings the old state back.

::: tip
Versions an automation runs on are always kept. Of the others, the last 30 stay.
:::

**Related:** [Turn your automation into a blueprint](./make-blueprint) ·
[Share your blueprint](./share-blueprint)
