// The `.cmd` a new character starts with, written for this app. The common
// states of the game (walk, jump, crouch...) ask for the commands `holdfwd`,
// `holdback`, `holdup` and `holddown` by name, and they are blank in the
// game's own list: a character that does not define them stands still.
export const COMMAND_TEXT = `; The commands of this character: names the states and the game ask for.
; Each [Command] has a name and the keys that make it: / holds a key, ~ is a
; release, $ takes a direction as 4-way, a comma follows one key with the next.

[Remap]
x = x
y = y
z = z
a = a
b = b
c = c
s = s

[Defaults]
command.time = 15
command.buffer.time = 1

; Required by the common states: holding a direction.
[Command]
name = "holdfwd"
command = /$F
time = 1

[Command]
name = "holdback"
command = /$B
time = 1

[Command]
name = "holdup"
command = /$U
time = 1

[Command]
name = "holddown"
command = /$D
time = 1

; A press of each button.
[Command]
name = "x"
command = x

[Command]
name = "y"
command = y

[Command]
name = "z"
command = z

[Command]
name = "a"
command = a

[Command]
name = "b"
command = b

[Command]
name = "c"
command = c

[Command]
name = "start"
command = s

; Two taps of a direction: a run forward and a hop back (states 100 and 105 of
; the common states), started in the state -1 below.
[Command]
name = "FF"
command = F, F
time = 10

[Command]
name = "BB"
command = B, B
time = 10

; The state -1 is read every tick, before the state the character is in. To make
; a move: add a state with its animation (States and Animations), then a
; [State -1] here, in the Commands screen, "Leads to": for example
;   [State -1, punch]
;   type = ChangeState
;   value = 200
;   trigger1 = command = "x" && ctrl
[Statedef -1]

; A run and a hop back: the game has the states, a character starts them.
[State -1, run forward]
type = ChangeState
value = 100
trigger1 = command = "FF" && statetype = S && ctrl

[State -1, hop back]
type = ChangeState
value = 105
trigger1 = command = "BB" && statetype = S && ctrl
`;
