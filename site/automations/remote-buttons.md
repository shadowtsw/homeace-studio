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

Want the next button to do something else? Drag the remote onto *When* again and pick that button.
HomeAce finds the trigger that is already there and only adds a new *If / then* for the new button.

<!-- Second way, new with 0.17.0-preview.2 (Fund 29 B): the line under the trigger offers a link
"Weitere Taste prüfen …" that opens the same menu. Fund 29 A: the value window of such a condition
lists the known values to click, with "Fehlt eine Taste? Drück sie jetzt …". Write both after
preview.2 with the exact English words from en.ts (internals: Übergaben/0.17-session68-tasten-werte-
ergebnis.md), and check the clip against the app. Owner's order via the Leitstand, 2026-12-15. -->

**Related:** [Your first automation](../get-started/first-automation) ·
[Move a step to another branch](./move-step)
