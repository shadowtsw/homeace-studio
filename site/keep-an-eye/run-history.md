# See what a run did

<Clip name="run-history-light" label="A run in the History tab: the trigger, a condition that was met, the branch it took" />

Open an automation or script and its *History* tab, then pick a run. The first line says what
started it, each condition what it found, like "Met: was “on”", and each branch which way it went.
*Show on the flow* puts the run on the flow, block by block.

Home Assistant keeps only the last few runs of each automation, 5 unless you change it. While it
keeps fewer than 20, the *History* tab offers to keep the last 20; that changes just this one
setting of the automation. *Keep runs* in the settings sets it for new automations and scripts.

**Related:** [See what needs a look](./check-up) ·
[Fold big blocks and give them a note](../automations/fold-blocks)
