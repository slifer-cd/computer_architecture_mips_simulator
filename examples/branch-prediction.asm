# Branch prediction
# A loop in a loop: inner runs
# 4 times, outer 3 times.
# Result: $t0 = 12.
#
# Pipeline mode. Wrong
# predictions of the 15
# branches (Statistics):
# - not taken: 11
# - taken:      6
# - 1-bit:      8
# - 2-bit:      6
# The first time a branch is
# seen it has no BTB entry, so
# PC + 4 is fetched.
# BTB panel: the history bits.

       .text
main:  addi $s0, $zero, 3
outer: addi $s1, $zero, 4
inner: addi $t0, $t0, 1
       addi $s1, $s1, -1
       bne  $s1, $zero, inner
       addi $s0, $s0, -1
       bne  $s0, $zero, outer
