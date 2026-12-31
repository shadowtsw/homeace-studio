# See what needs a look

<Clip name="check-up-light" label="The check-up shows an automation that uses a removed device; Open leads to it" />

Open *Check-up* in the navigation. It needs no setup and checks again after every change. Each kind
of finding has a card, for example *Uses what no longer exists*, *Devices currently unreachable*,
*Stopped on the last run* or *Helpers no flow uses*. *Open* takes you to the entry. If a finding
doesn't matter to you, *Hide* it; *Show again* brings it back.

The card *Batteries* shows which devices need new batteries soon and which have gone silent.
*Notify* sets up a notification about low batteries in one go. It is a normal Home Assistant
automation, so you can change it like any other, and it also runs without HomeAce. Phones with the
Home Assistant app are not watched, and *Don't watch* leaves out any other device.

::: tip
HomeAce Studio does not check dashboards and templates from YAML files. A helper you only use there
may show up as unused.
:::

**Related:** [Check what uses what before deleting](./what-uses-what) ·
[See what a run did](./run-history)
