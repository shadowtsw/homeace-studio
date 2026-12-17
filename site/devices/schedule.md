# Plan a week with a schedule

<Clip name="schedule-light" label="A block is drawn across three days of a schedule and then moved by dragging" />

Click *New* above the list, choose *Helper* and then *Schedule*. Drag on a free spot of the week to
add a block, across several rows for several days; a click adds one hour. Drag a block to move it,
also to another day, and drag its ends to make it longer or shorter. Dragging the right end into
the next row runs the block past midnight.

Click a block to type its times in. Home Assistant switches the schedule on during a block, so
automations can react to it, and *Extra values* tell them more, for example a mode for that time.

## Give one day its own times

<Clip name="schedule-edit-light" label="In an existing schedule, only Wednesday's morning block gets longer, then Friday gets a block of its own" />

Blocks with the same time on several days change together. To change one day alone, click its block
and set *Change* to *Only* that day; the other days keep their time. A click on a free spot adds an
hour on that day alone.

**Related:** [Put a group together](./groups) ·
[Your first automation](../get-started/first-automation)
