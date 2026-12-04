# Function call and the stack
# main calls max(a, b) twice.
# max uses $s0, so it saves it
# on the stack, then restores.
# Result: $s1 = 12 + (-5) = 7,
#   $s0 = 100 (kept).
#
# Look at:
# - jal writes $ra = PC + 8.
#   The assembler puts a nop
#   after every jal.
# - $sp goes down by 4, then
#   back (Memory: Stack).

       .text
main:  addi $s0, $zero, 100
       addi $a0, $zero, 7
       addi $a1, $zero, 12
       jal  max
       add  $s1, $zero, $v0
       addi $a0, $zero, -5
       addi $a1, $zero, -9
       jal  max
       add  $s1, $s1, $v0
       j    end

# max: $v0 = max($a0, $a1)
max:   addi $sp, $sp, -4
       sw   $s0, 0($sp)
       add  $s0, $zero, $a0
       bge  $s0, $a1, keep
       add  $s0, $zero, $a1
keep:  add  $v0, $zero, $s0
       lw   $s0, 0($sp)
       addi $sp, $sp, 4
       jr   $ra
end:
