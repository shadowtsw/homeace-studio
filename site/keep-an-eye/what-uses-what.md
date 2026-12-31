# Check what uses what before deleting

<Clip name="what-uses-what-light" label="The Dependencies tab of a lamp lists the automations that control it" />

Open an entry and its *Dependencies* tab. *Uses* lists what the entry needs and *Used by* what needs
the entry, each with its role, such as *Triggers*, *Checked* or *Controlled*. Something that is gone
says *no longer exists* and where to fix it.

When you delete something that is still in use, HomeAce shows who uses it before you choose *Delete
anyway*. Flows that then point into the void show up in the check-up. Deleted automations, scripts
and scenes stay in the check-up under *Recently deleted* for 30 days; a deleted helper is gone for
good.

::: tip
HomeAce Studio does not check dashboards and templates from YAML files.
:::

**Related:** [See what needs a look](./check-up) · [Bring back an earlier version](../undo/versions)
