# Teach HomeAce your remote's buttons

<Clip name="remote-buttons-light" label="A remote is dragged onto When; the menu lists the button values seen so far" />

Drag your remote's entity from the list onto *When*. A menu lists the kinds of press the remote
knows; pick one.

Some remotes send a value with each press, like which button it was. Then a second menu lists the
values Home Assistant has seen so far. A button missing? Press it on the remote now: it shows up in
the menu as *Just came in*. Your existing automations react to the press as usual.

HomeAce puts the trigger into *When*. When you pick a value, it adds an *If / then* under *Then*
that checks it; your steps go into its *Then*. With “For every …” you get the trigger only.

## Check another button

Want the next button to do something else? There are two ways, and both only add a new *If / then*
for that button; the trigger stays as it is.

- Drag the remote onto *When* again and pick that button. HomeAce finds the trigger that is already
  there.
- Or click *Check another button …* at the end of the line under the trigger (*Check a button …*
  while none is checked yet). The same menu opens, and the buttons you already check are marked
  *Already checked in “Then”*.

To change which button an *If / then* checks, click the value in its condition. Under *Suggestions*
the window lists the values the remote has sent so far; a button you press while it
is open shows up there as *Just came in*.

**Related:** [Your first automation](../get-started/first-automation) ·
[Move a step to another branch](./move-step)
