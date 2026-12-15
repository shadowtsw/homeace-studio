# Teach HomeAce your remote's buttons

<Clip name="remote-buttons-light" label="A remote is dragged onto When; a button press shows up in the menu as just came in" />

Drag your remote's entity from the list onto *When*. A menu lists the kinds of press the remote
knows; pick one.

Some remotes send a value with each press, like which button it was. Then a second menu lists the
values Home Assistant has seen so far. A button missing? Press it on the remote now: it shows up in
the menu as *Just came in*. Your existing automations react to the press as usual.

HomeAce puts the trigger into *When*. When you pick a value, it adds an *If / then* under *Then*
that checks it; your steps go into its *Then*. With “For every …” you get the trigger only.

**Related:** [Your first automation](../get-started/first-automation) ·
[Move a step to another branch](./move-step)
