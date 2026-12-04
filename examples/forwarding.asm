# Forwarding and stalls
# Pipeline mode. Run it with
# Forwarding on, then off:
# - on:  1 stall,  CPI 1.56
# - off: 8 stalls, CPI 2.33
#   (Statistics panel).
# Result: $t2 = 8, $t4 = 16,
#   $t7 = 9.

       .text
# 1. add gets $t1 from EX/MEM
#    and $t0 from MEM/WB.
main:  addi $t0, $zero, 5
       addi $t1, $zero, 3
       add  $t2, $t0, $t1
# 2. sw gets $t2 from EX/MEM.
       sw   $t2, 0($gp)
# 3. Load-use: add needs $t3
#    right after lw: 1 stall.
       lw   $t3, 0($gp)
       add  $t4, $t3, $t3
# 4. One instruction between
#    them hides the load.
       lw   $t5, 0($gp)
       addi $t6, $zero, 1
       add  $t7, $t5, $t6
