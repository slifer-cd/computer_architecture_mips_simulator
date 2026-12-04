# Array sum
# Adds the words of array and
# stores the sum in sum.
# Result: $t2 = 15 and
#   sum (0x2014) = 15.
#
# Look at:
# - ble is a pseudo-
#   instruction: slt + beq.
# - Pipeline: lw $t3 then
#   add $t3 is a load-use
#   stall (1 cycle each time).

       .data
array: .word 3, 4, -2, 10
count: .word 4
sum:   .word 0

       .text
# $t0 = address of array
main:  ori  $t0, $zero, 0x2000
# $t1 = count, $t2 = sum
       lw   $t1, 16($t0)
       add  $t2, $zero, $zero
loop:  ble  $t1, $zero, done
       lw   $t3, 0($t0)
       add  $t2, $t2, $t3
       addi $t0, $t0, 4
       addi $t1, $t1, -1
       j    loop
# $t0 now points at count
done:  sw   $t2, 4($t0)
