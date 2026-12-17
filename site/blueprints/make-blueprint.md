# Turn your automation into a blueprint

<Clip name="make-blueprint-light" label="An automation becomes a blueprint: the brightness is dragged from Set for all to You need" />

Open an automation that works well and choose *Make a blueprint from it*: in the header or with a
right click on the entry. Your automation stays as it is. This works for scripts too, but not for an
automation that already comes from a blueprint.

The recipe card sorts every value of the flow into groups. Devices, zones and scenes start under
*You need*, everything else under *Set for all*. The sun and the home zone stay as they are, because
every home has them. Optional devices and places for your own steps go under *You
can connect*, other values under *Settings*. Drag a value into another group, or click it and
choose *Set*, *Optional* or *Required* in its window.

Drag an ingredient within its group to change the order, or right-click its tile: *Move forward*,
*Move back*.

Give the blueprint a name and click *Save to HA*. Then *Switch the automation to the blueprint …*
lets the automation you started from run from it too, exactly as before.

::: tip
A block that names a device instead of an entity stays fixed on that device. For a swappable lamp,
use a block with the lamp's entity.
:::

**Related:** [Leave room for your own steps](./own-steps) · [Use a blueprint](./use-blueprint)
