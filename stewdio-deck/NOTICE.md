# Stewdio Deck

Stewdio Deck is a changed version of [iRaceDeck](https://github.com/iracedeck/iracedeck) by Niklas Lampén. It is not affiliated with iRaceDeck or endorsed by its author. Please don't ask iRaceDeck for help with it.

It is under the [iRaceDeck Non-Commercial License](https://github.com/iracedeck/iracedeck/blob/master/LICENSE), which ships with it as `LICENSE`. The changed source is at <https://github.com/sluciow/stewdio-deck>.

Black box reader, in `stewdio-deck/black-box-reader` there, is not part of iRaceDeck and holds none of its code. It has its own license, the MIT license, which ships beside it.

What is different:

- Every button has an **Open black box** choice. It reads the screen with [Black box reader](https://github.com/sluciow/stewdio-deck/tree/master/stewdio-deck/black-box-reader) to see which box is open, and only presses a key when it has to.
- **Switch afterwards**, under Open black box, shows another black box or the one from before after the seconds you set.
- **Pit lane**, in the plugin's settings, opens a black box you choose when you drive into pit lane, and another when you drive out.
- **Black Box Selector** has **Keep open** in Direct mode.
- **Tire Service** asks for tires with iRacing's pit commands instead of typing in chat, so it is quicker and leaves the Windows clipboard alone.
- **Show black box** on Fuel Service and Setup Chassis is gone, because Open black box replaces it.
- Its windows and keys are orange, cream and dark gray.
- It has its own plugin ID, name, pictures and settings folder, so it runs beside iRaceDeck.
- It sends no usage counts to iRaceDeck. Its update notice is about new versions of Stewdio Deck, not theirs.
