# Change an entity's name, area and ID

<Clip name="entity-details-light" label="An entity ID is changed; the dialog lists the automations that are rewritten with it" />

Open an entity or an entry and its *Properties* tab. Name, icon and labels are under *Identity*,
folder and area under *Location*. The cards under *Properties* have their own *Save*. To rename
quickly, double-click the name in the list or press F2.

To change the entity ID, click *Change …* next to it. The dialog lists every automation, script and
group that uses the ID, and HomeAce Studio rewrites them right away. Home Assistant moves history
and statistics to the new ID.

::: tip
HomeAce Studio does not check dashboards and voice commands. Cards with the old ID will show
“unavailable”.
:::

**Related:** [Check what uses what before deleting](../keep-an-eye/what-uses-what) ·
[Put a group together](./groups)
