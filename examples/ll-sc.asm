# ll / sc: atomic update
# sc stores only if nothing
# wrote the word since ll; it
# writes 1 (stored) or 0.
# Result: value (0x2000) = 42,
#   $s1 = 1, $s2 = 0.

       .data
value: .word 41

       .text
main:  ori  $s0, $zero, 0x2000
# 1. ll, add, sc: sc stores 42
#    and writes 1 (0: retry).
try:   ll   $t0, 0($s0)
       addi $t0, $t0, 1
       sc   $t0, 0($s0)
       beq  $t0, $zero, try
       add  $s1, $zero, $t0
# 2. A store to the word
#    between ll and sc clears
#    the link: sc stores
#    nothing and writes 0.
       ll   $t0, 0($s0)
       sw   $t0, 0($s0)
       addi $t0, $t0, 1
       sc   $t0, 0($s0)
       add  $s2, $zero, $t0
