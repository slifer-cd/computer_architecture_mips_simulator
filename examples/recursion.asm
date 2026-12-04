# Recursion: Fibonacci
# fib(n) = fib(n-1)+fib(n-2),
# fib(0) = 0, fib(1) = 1.
# Result: $v0 = fib(7) = 13.
#
# Look at:
# - A call that recurses saves
#   $ra, n and fib(n-1) in a
#   12-byte stack frame.
# - Deepest point: 6 frames,
#   $sp = 0x3fb4 (was 0x3ffc).
# - 407 instructions run.

       .text
main:  addi $a0, $zero, 7
       jal  fib
       j    end

# fib: $v0 = fib($a0)
fib:   slti $t0, $a0, 2
       beq  $t0, $zero, rec
       add  $v0, $zero, $a0
       jr   $ra
rec:   addi $sp, $sp, -12
       sw   $ra, 8($sp)
       sw   $a0, 4($sp)
       addi $a0, $a0, -1
       jal  fib
       sw   $v0, 0($sp)
       lw   $a0, 4($sp)
       addi $a0, $a0, -2
       jal  fib
       lw   $t1, 0($sp)
       add  $v0, $v0, $t1
       lw   $ra, 8($sp)
       addi $sp, $sp, 12
       jr   $ra
end:
