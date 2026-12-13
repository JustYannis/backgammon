# Backgammon Lodge: short first-start tutorial

## Intent
New players land straight in a game against Pip today and may never notice that there is an
online mode, friend tables or a ladder. The owner wants a big, skippable "Tutorial" that welcomes
the player, explains the game once in about a minute, and then lets them choose: keep playing
against the bot or go online / invite a friend / open the menu. Starting in the menu was rejected
because players might leave right away.

## Goals
- First start: a 1-minute guided lesson, then a choice window.
- Always skippable; Skip goes straight to the choice window.
- The choice window makes online play the obvious big option.
- Funnel events so the stats page shows how many start, skip, finish and what they pick.

## Non-goals / anti-goals
- No long text slides. The player does every step on the real board.
- Invite links and CrazyGames instant multiplayer never show the tutorial (unchanged).
- Players who already played (games > 0 or tutorial done) never see it automatically.

## Approaches considered
1. **Guided lesson on the real board (chosen):** five short scripted steps with fixed dice; one
   glowing checker and one glowing spot per guided move, free play for the rest of the turn.
   Teaches by doing, reuses the board, dice, coach bubble and confirm flow.
2. Text/picture slides before the first game: cheaper, but people skip reading; rejected.
3. Keep the current "first game with tips": does not show online or friends; rejected.

## Design (approved: "kurze Version")
- Banner at the top: "Tutorial · Step x of 5" with the step title and a Skip button.
- Steps (Pip sits opposite, does not move):
  1. Roll: "Welcome to the lodge! Tap Roll to throw the dice." (fixed 3-1)
  2. Move: guided first move 8-point → 5-point with the 3, then the 1 freely.
  3. Hit: a lone Pip checker on your 5-point; guided hit with the 3, then the 5 freely.
  4. Bar: your checker sits on the bar; roll 6-4, the 6 is blocked, guided entry with the 4,
     then the 6 freely.
  5. Bear off: three checkers left at home, roll 6-6, take them all off.
- Then the choice window "You're ready!": Play online (big, primary), Keep playing vs Pip,
  Invite a friend, Menu. Finishing pays 50 coins (shown in the window).
- "How to play" in the menu keeps the rules and adds "Play the tutorial".
- Events: tuts (start), tutx (skip), tutd (done), c_on / c_ai / c_fr / c_menu (choice);
  the lesson start also counts as "play".
- Save: `lessonDone` flag; finishing also marks the basic coach tips as seen.

## Left to the builder
Exact positions for the opponent checkers, transitions between steps, styling of banner and
choice window in the existing lodge look, portrait/landscape placement.
