# Bring back an earlier version

<Clip name="versions-light" label="An earlier version of an automation side by side with now, then brought back" />

Every save of an automation, script or scene is a version; saves within 10 minutes go into the same
one. Changes made directly in Home Assistant show up too. Open the entry's *Versions* tab and click
*view* on one: the older version stands on the left, now on the right, *Side by side* or *Changes
only*.

Bring it back from the same window and *Confirm bringing back*. The current state stays as a
version of its own, so bringing back can always be undone. The last 20 versions stay. With *Keep*
and a name you hold on to a version for good, up to 10 of them.

Deleted automations, scripts and scenes stay in the check-up under *Recently deleted* for 30 days,
with their versions. *Restore* creates them in Home Assistant again.

::: tip
After *Restore*, Home Assistant may give the entry a new entity ID. HomeAce tells you when it does.
:::

**Related:** [Check what uses what before deleting](../keep-an-eye/what-uses-what) ·
[Move automations to a new blueprint version](../blueprints/versions)
